"""Carga en el Postgres local qué proyectos se votaron en cada acta de Diputados, según la página oficial del acta.

La página de cada votación trae al final una lista "Expedientes", también cuando el título solo dice "Votación en General y
Particular". No baja nada: lee las páginas que ya guardó cargar_votaciones_diputados.py en .cache/hcdn_actas.

Va a la tabla tramite.acta_diputados_expediente (migración 0018_expedientes_de_actas.sql), que se reemplaza entera.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_expedientes_de_actas.py --sin-guardar   # solo lee y muestra el resumen
  python apps/ingesta/cargar_expedientes_de_actas.py
Con --carpeta se le dice dónde están las páginas, si se guardaron desde otra copia del repo.

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import re
from pathlib import Path

from cargar_votaciones_diputados import CACHE_ACTAS, SITIO
from tramite_comun import anotar_carga, conectar, texto_plano

SECCION = re.compile(r'<h2 id="expedientes-t">.*?</section>', re.S)
RENGLON = re.compile(r"<li>(.*?)</li>", re.S)
# Entre 2019 y 2020 muchas actas traen el año con dos cifras.
EXPEDIENTE = re.compile(r"(\d+)-([A-Z]+)-(\d{4}|\d{2})(?:\s*—\s*(.+))?", re.S)

Fila = tuple[int, int, str, str | None]  # acta, orden, expediente y título


def leer_acta(archivo: Path) -> tuple[list[Fila], list[str]]:
    """Los expedientes de la lista y los renglones que no se entienden."""
    filas, raros = [], []
    seccion = SECCION.search(archivo.read_text(encoding="utf-8"))
    for orden, renglon in enumerate(RENGLON.findall(seccion[0]) if seccion else [], 1):
        texto = " ".join(texto_plano(renglon).split())
        if leido := EXPEDIENTE.fullmatch(texto):
            numero, origen, anio, titulo = leido.groups()
            filas.append((int(archivo.stem), orden, f"{int(numero)}-{origen}-{anio if len(anio) == 4 else '20' + anio}", titulo))
        else:
            raros.append(f"{archivo.stem}: {texto[:150]}")
    return filas, raros


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--carpeta", type=Path, default=CACHE_ACTAS, help="dónde están las páginas de las actas")
    parser.add_argument("--sin-guardar", action="store_true", help="solo leer las páginas y mostrar el resumen")
    args = parser.parse_args()

    archivos = sorted(args.carpeta.glob("*.html"))
    if not archivos:
        raise SystemExit(f"No encontré páginas de actas en {args.carpeta}")
    filas = []
    for archivo in archivos:
        leidas, raros = leer_acta(archivo)
        filas += leidas
        for raro in raros:
            print(f"Revisar: no entiendo un expediente del acta {raro}")
    print(f"{len(archivos)} actas: {len({fila[0] for fila in filas})} traen la lista, con {len(filas)} expedientes")
    if args.sin_guardar:
        return

    with conectar() as conexion, conexion.cursor() as cur:
        cur.execute("truncate tramite.acta_diputados_expediente")
        cur.executemany(
            "insert into tramite.acta_diputados_expediente (acta_id, orden, expediente, titulo) values (%s, %s, %s, %s)", filas
        )
        anotar_carga(cur, "diputados_expedientes_de_actas", "Diputados · Consulta de Votaciones (expedientes de cada acta)",
                     SITIO, len(filas))
    print("Guardado en tramite.acta_diputados_expediente.")


if __name__ == "__main__":
    main()
