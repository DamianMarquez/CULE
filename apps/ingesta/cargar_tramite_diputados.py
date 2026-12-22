"""Carga en el Postgres local el recorrido de los proyectos en Diputados (esquema tramite, migración 0011_tramite.sql).

Fuente (oficial): datos abiertos HCDN (datos.hcdn.gob.ar), desde 2008. Cinco datasets que se unen por PROYECTO_ID:
  - proyectos-parlamentarios: título, tipo, autor, expediente, fecha de publicación;
  - giro-a-comisiones: a qué comisiones fue cada uno, en orden (sin fecha);
  - dictamenes: Órdenes del Día y otros dictámenes, con número y fecha;
  - movimientos-de-proyectos: trámites en texto libre (cofirmantes, retiro, mociones, sanción);
  - resultado-proyectos: aprobado, media sanción, sancionado, rechazado, retirado.
Además periodos_p (fechas de cada período parlamentario), para calcular la caducidad.

Cada corrida baja todo de nuevo (son unos 60 MB) y reemplaza las tablas de Diputados en una sola transacción: si se
corta, queda la carga anterior. Las filas repetidas exactas de la fuente se cargan una vez; los giros, dictámenes,
movimientos y resultados de proyectos que no están en el dataset de proyectos (anteriores a 2008) se descartan.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_tramite_diputados.py
  python apps/ingesta/cargar_tramite_diputados.py --sin-guardar   # solo baja y muestra el resumen

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import csv
import io
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass

from cargar_mandatos import bajar
from tramite_comun import anotar_carga, conectar, fecha_iso, numero

CKAN = "https://datos.hcdn.gob.ar/api/3/action/package_show?id="


@dataclass(frozen=True)
class Conjunto:
    dataset: str
    tabla: str
    columnas: tuple[str, ...]
    fila: Callable[[dict[str, str]], tuple | None]  # fila del CSV -> valores de las columnas (None = no se carga)


def proyecto(f: dict[str, str]) -> tuple:
    return (f["PROYECTO_ID"], f["EXP_DIPUTADOS"] or None, f["EXP_SENADO"] or None, f["TIPO"], f["TITULO"],
            f["CAMARA_ORIGEN"] or None, f["AUTOR"] or None, fecha_iso(f["PUBLICACION_FECHA"]),
            f["PUBLICACION_ID"] or None)


def giro(f: dict[str, str]) -> tuple | None:
    return (f["PROYECTO_ID"], int(f["ORDEN"]), f["COMISION"]) if f["COMISION"] else None


def dictamen(f: dict[str, str]) -> tuple:
    return (f["EXPEDIENTE"], f["GIRO"] or None, numero(f["ORDEN"]), f["TIPO"] or None, f["OBSERVACIONES"] or None,
            numero(f["NUMERO"]), fecha_iso(f["FECHA"]), numero(f["EXPEDIENTES"]))


def movimiento(f: dict[str, str]) -> tuple | None:
    # El dataset trae una fila vacía por cada proyecto sin movimientos.
    return (f["PROYECTO_ID"], numero(f["ORDEN"]), fecha_iso(f["FECHA"]), f["MOVIMIENTO"]) if f["MOVIMIENTO"] else None


def resultado(f: dict[str, str]) -> tuple | None:
    valores = (f["CABECERA"], f["DICTAMEN_TIPO"], f["OD_NUMERO"], f["OD_PUBLICACION"], f["FECHA"], f["RESULTADO"])
    if not any(valores):  # proyecto sin resultado
        return None
    cabecera = f["CABECERA"] if f["CABECERA"] not in ("", "cabecera") else None
    return (f["EXPEDIENTE_ID"], cabecera, f["DICTAMEN_TIPO"] or None, numero(f["OD_NUMERO"]),
            fecha_iso(f["OD_PUBLICACION"]), fecha_iso(f["FECHA"]), f["RESULTADO"] or None)


def periodo(f: dict[str, str]) -> tuple:
    return (f["ID"], int(f["PERIODO"]), f["ID"][-1], fecha_iso(f["SESIONES"]), fecha_iso(f["INICIO"]),
            fecha_iso(f["FIN"]))


# Proyectos primero: los demás se filtran contra sus ids.
CONJUNTOS = (
    Conjunto("proyectos-parlamentarios", "proyecto_diputados",
             ("proyecto_id", "expediente", "expediente_senado", "tipo", "titulo", "camara_origen", "autor",
              "publicacion_fecha", "publicacion_id"), proyecto),
    Conjunto("giro-a-comisiones", "giro_diputados", ("proyecto_id", "orden", "comision"), giro),
    Conjunto("dictamenes", "dictamen_diputados",
             ("proyecto_id", "comision", "orden", "tipo", "observaciones", "numero", "fecha", "expedientes"), dictamen),
    Conjunto("movimientos-de-proyectos", "movimiento_diputados", ("proyecto_id", "orden", "fecha", "movimiento"),
             movimiento),
    Conjunto("resultado-proyectos", "resultado_diputados",
             ("proyecto_id", "cabecera", "dictamen_tipo", "od_numero", "od_publicacion", "fecha", "resultado"),
             resultado),
    Conjunto("periodos_p", "periodo_parlamentario", ("id", "periodo", "tipo", "sesiones", "inicio", "fin"), periodo),
)


def csv_del_dataset(dataset: str) -> tuple[str, str]:
    """(título, URL) del CSV del dataset. El nombre del archivo cambia con cada versión: se toma del catálogo."""
    paquete = bajar(CKAN + dataset).json()["result"]
    recursos = [r for r in paquete["resources"] if r["format"].upper() == "CSV"]
    if len(recursos) != 1:
        raise ValueError(f"{dataset}: esperaba un CSV y hay {len(recursos)}")
    return paquete["title"], recursos[0]["url"]


@dataclass
class Descarga:
    conjunto: Conjunto
    titulo: str
    url: str
    filas: list[tuple]
    descartes: Counter


def leer(conjunto: Conjunto, proyectos: set[str] | None) -> Descarga:
    """Filas listas para cargar (sin repetidas) y cuántas se descartaron por qué."""
    titulo, url = csv_del_dataset(conjunto.dataset)
    texto = bajar(url).content.decode("utf-8-sig")
    filas, vistas, descartes = [], set(), Counter()
    for f in csv.DictReader(io.StringIO(texto)):
        valores = conjunto.fila({k.strip(): (v or "").strip() for k, v in f.items() if k})
        if valores is None:
            descartes["vacías"] += 1
        elif proyectos is not None and valores[0] not in proyectos:
            descartes["de proyectos anteriores a 2008"] += 1
        elif valores in vistas:
            descartes["repetidas"] += 1
        else:
            vistas.add(valores)
            filas.append(valores)
    return Descarga(conjunto, titulo, url, filas, descartes)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sin-guardar", action="store_true", help="solo bajar y mostrar el resumen")
    args = parser.parse_args()

    descargas: list[Descarga] = []
    proyectos: set[str] | None = None
    for conjunto in CONJUNTOS:
        print(f"Bajando {conjunto.dataset}...", flush=True)
        es_de_proyecto = conjunto.columnas[0] == "proyecto_id" and proyectos is not None
        descarga = leer(conjunto, proyectos if es_de_proyecto else None)
        if conjunto.tabla == "proyecto_diputados":
            proyectos = {f[0] for f in descarga.filas}
        detalle = ", ".join(f"{cant} {motivo}" for motivo, cant in descarga.descartes.items())
        print(f"  {len(descarga.filas)} filas" + (f" (descartadas: {detalle})" if detalle else ""), flush=True)
        descargas.append(descarga)

    if args.sin_guardar:
        return
    with conectar() as conexion, conexion.cursor() as cur:
        cur.execute(f"truncate {', '.join(f'tramite.{d.conjunto.tabla}' for d in descargas)} restart identity")
        for d in descargas:
            with cur.copy(f"copy tramite.{d.conjunto.tabla} ({', '.join(d.conjunto.columnas)}) from stdin") as copia:
                for fila in d.filas:
                    copia.write_row(fila)
            anotar_carga(cur, f"diputados_{d.conjunto.tabla}", f"Datos abiertos HCDN · {d.titulo}", d.url,
                         len(d.filas))
    print("Guardado en el esquema tramite.")


if __name__ == "__main__":
    main()
