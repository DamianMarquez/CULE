"""Guarda en el Postgres local los integrantes y las autoridades de las comisiones permanentes de Diputados (tablas
tramite.comision_integrante y tramite.comision_autoridad, migración 0013_integrantes_comision.sql).

Fuente (oficial): datos abiertos de la HCDN, dataset "comisiones" (datos.hcdn.gob.ar/dataset/comisiones):
  - Comisiones: id (HCDN00045) y nombre, para unirlas con las comisiones del sitio (tramite.comision_diputados).
  - Comisiones Permanentes Autoridades: cargo, diputado, bloque y distrito.
  - Comisiones Permanentes - integrantes (con distrito) y por Bloque (con bloque), que se unen por nombre.
Es la composición actual: la Cámara no publica quién integró cada comisión antes. Cada corrida la reemplaza entera.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_integrantes_comisiones.py
  python apps/ingesta/cargar_integrantes_comisiones.py --sin-guardar     # solo muestra lo que encontró

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import csv
import io
import sys
from dataclasses import dataclass

from cargar_comisiones_diputados import LISTADOS, guardar_comisiones, leer_comisiones, pagina
from cargar_mandatos import bajar
from cargar_tramite_diputados import CKAN
from tramite_comun import anotar_carga, conectar
from votaciones_comun import clave

DATASET = "comisiones"
RECURSOS = {
    "comisiones": "Comisiones",
    "autoridades": "Comisiones Permanentes Autoridades",
    "integrantes": "Comisiones Permanentes - integrantes",
    "bloques": "Comisiones Permanentes integrantes por Bloque",
}


Filas = list[dict[str, str]]


@dataclass
class Integrante:
    nombre: str
    bloque: str | None
    distrito: str | None


def cargo(texto: str) -> str:
    """'Vice Presidente 1' y 'Vicepresidente 1' son el mismo cargo."""
    return " ".join(texto.replace("Vice Presidente", "Vicepresidente").split())


def leer_csv(texto: str) -> Filas:
    return [{k.strip(): (v or "").strip() for k, v in fila.items()} for fila in csv.DictReader(io.StringIO(texto))]


def recursos_del_dataset() -> tuple[str, dict[str, Filas]]:
    """La página del dataset y cada CSV leído. Los nombres de archivo cambian de versión: se toman del catálogo."""
    paquete = bajar(CKAN + DATASET).json()["result"]
    csvs = {r["name"].strip(): r["url"] for r in paquete["resources"] if r["format"].upper() == "CSV"}
    faltan = [nombre for nombre in RECURSOS.values() if nombre not in csvs]
    if faltan:
        raise SystemExit(f"Datos abiertos HCDN: el dataset {DATASET} ya no tiene {', '.join(faltan)}")
    url = f"https://datos.hcdn.gob.ar/dataset/{DATASET}"
    return url, {clave_recurso: leer_csv(bajar(csvs[nombre]).content.decode("utf-8-sig"))
                 for clave_recurso, nombre in RECURSOS.items()}


def mismo_nombre(uno: str, otro: str) -> bool:
    """Los archivos abrevian o recortan nombres: 'FÉRNANDEZ MOLERO, D.' es 'FERNÁNDEZ MOLERO, Daiana' y 'CASTAGNETO,
    Carlos' es 'CASTAGNETO, Carlos Daniel'. Palabra por palabra, una tiene que ser el comienzo de la otra (las que
    sobran del nombre más largo no cuentan)."""
    palabras_uno, palabras_otro = clave(uno).split(), clave(otro).split()
    return min(len(palabras_uno), len(palabras_otro)) >= 2 and all(
        a.startswith(b) or b.startswith(a) for a, b in zip(palabras_uno, palabras_otro))


def integrantes(filas_distrito: Filas, filas_bloque: Filas) -> dict[str, list[Integrante]]:
    """Por comisión: los del archivo con distrito, completados con el bloque del otro archivo (ver mismo_nombre). Un
    integrante que esté en uno solo queda con el dato que tenga."""
    por_comision: dict[str, list[Integrante]] = {}
    for f in filas_distrito:
        lista = por_comision.setdefault(f["COMISION_ID"], [])
        if not any(mismo_nombre(i.nombre, f["DIPUTADO_NOMBRE"]) for i in lista):
            lista.append(Integrante(f["DIPUTADO_NOMBRE"], None, f["DISTRITO"] or None))
    for f in filas_bloque:
        lista = por_comision.setdefault(f["COMISION_ID"], [])
        integrante = next((i for i in lista if mismo_nombre(i.nombre, f["DIPUTADO_NOMBRE"])), None)
        if integrante is None:
            lista.append(Integrante(f["DIPUTADO_NOMBRE"], f["BLOQUE"] or None, None))
        elif integrante.bloque is None:
            integrante.bloque = f["BLOQUE"] or None
    return por_comision


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sin-guardar", action="store_true", help="solo mostrar lo que encontró")
    args = parser.parse_args()

    url, datos = recursos_del_dataset()
    # Las comisiones del sitio (con la dirección de su página) se unen con las del dataset por nombre.
    del_sitio = [c for tipo, listado in LISTADOS.items() for c in leer_comisiones(pagina(listado, False), tipo)]
    por_nombre = {clave(c.nombre): c for c in del_sitio}
    con_integrantes = {f["COMISION_ID"] for f in datos["integrantes"] + datos["bloques"] + datos["autoridades"]}
    slug_de = {}
    for f in datos["comisiones"]:
        comision = por_nombre.get(clave(f["NOMBRE"]))
        if comision and f["ID"] in con_integrantes:
            slug_de[f["ID"]] = comision.slug
    sin_unir = sorted(con_integrantes - set(slug_de))

    autoridades = [(slug_de[f["COMISION_ID"]], cargo(f["CARGO"]), f["DIPUTADO_NOMBRE"], f["BLOQUE"] or None,
                    f["DISTRITO"] or None) for f in datos["autoridades"] if f["COMISION_ID"] in slug_de]
    miembros = [(slug_de[comision_id], i.nombre, i.bloque, i.distrito)
                for comision_id, lista in integrantes(datos["integrantes"], datos["bloques"]).items()
                if comision_id in slug_de for i in lista]
    print(f"Comisiones unidas con el sitio: {len(slug_de)}; integrantes: {len(miembros)}; autoridades: "
          f"{len(autoridades)}")
    if sin_unir:
        print(f"Sin unir con el sitio (no se guardan): {', '.join(sin_unir)}")
    if args.sin_guardar:
        return

    with conectar() as conexion, conexion.cursor() as cur:
        guardar_comisiones(cur, del_sitio)
        cur.execute("update tramite.comision_diputados set hcdn_id = null")
        cur.executemany("update tramite.comision_diputados set hcdn_id = %s where slug = %s",
                        [(hcdn_id, slug) for hcdn_id, slug in slug_de.items()])
        cur.execute("delete from tramite.comision_autoridad")
        cur.execute("delete from tramite.comision_integrante")
        cur.executemany("insert into tramite.comision_autoridad values (%s, %s, %s, %s, %s) on conflict do nothing",
                        autoridades)
        cur.executemany("insert into tramite.comision_integrante values (%s, %s, %s, %s) on conflict do nothing",
                        miembros)
        anotar_carga(cur, "diputados_integrantes_comision", "HCDN · Comisiones: integrantes y autoridades", url,
                     len(miembros))
    print("Guardado en tramite.comision_integrante y tramite.comision_autoridad.")
    if sin_unir:
        sys.exit(1)


if __name__ == "__main__":
    main()
