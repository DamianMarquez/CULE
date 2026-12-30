"""Carga en el Postgres local qué proyectos nombra el PDF oficial de cada acta de Diputados.

Cuando la Cámara vota varios proyectos juntos, el título del acta no dice cuáles: están en la nota al pie del PDF.
Este script no baja nada: los PDF los guardás vos con el navegador y él los lee. Con --abrir te va abriendo los que faltan:
  1. Se abren unos pocos PDF en tu navegador.
  2. Guardá cada uno con Cmd+S en docs/sites/actas, sin cambiarle el nombre: ahí dice de qué acta es.
  3. Volvé a la Terminal y apretá Enter para los siguientes. Se puede cortar y seguir otro día.

Los que faltan son los de las votaciones que la hoja 05 de la validación muestra sin proyecto. El link a cada PDF sale de
las actas que ya bajó cargar_votaciones_diputados.py (.cache/hcdn_actas).

Va a la tabla tramite.acta_pdf_diputados (migración 0019_actas_pdf_diputados.sql). Se puede correr las veces que haga falta.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_actas_pdf_diputados.py --abrir         # abre los PDF que faltan
  python apps/ingesta/cargar_actas_pdf_diputados.py --sin-guardar   # solo lee los PDF y muestra qué encontró
  python apps/ingesta/cargar_actas_pdf_diputados.py                 # los lee y los carga

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import re
import webbrowser
from pathlib import Path

import psycopg
from psycopg.rows import dict_row
from pypdf import PdfReader

from cargar_votaciones_diputados import CACHE_ACTAS, SITIO
from tramite_comun import anotar_carga, conectar
from validar_datos import CONSULTAS, leer_consulta

CARPETA = Path(__file__).parents[2] / "docs" / "sites" / "actas"
LINK_PDF = re.compile(r'href="(/assets/actas-historicas/[^"]+\.pdf)"')
# 132OT08_05_R13.pdf = período 132, acta 5, reunión 13.
NOMBRE = re.compile(r"(\d{3})[A-Z]+\d*_(\d+)_R(\d+)", re.I)
EXPEDIENTE = re.compile(r"\b(\d{1,5})\s*-\s*([A-Z]{1,4})\s*-\s*(\d{4}|\d{2})\b")
ORDEN_DEL_DIA = re.compile(r"(?:\bO\.?\s?D\.?|\b[OÓ]rden(?:es)? del D[ií]a)\s*(?:N[°º.]*\s*)?(\d{1,5}(?:\s*(?:,|y)\s*\d{1,5}\b(?!\s*-))*)", re.I)


def leer_pdf(archivo: Path) -> tuple[list[str], list[int]]:
    """Expedientes y Órdenes del Día que nombra el PDF, en orden y sin repetir."""
    texto = " ".join(" ".join(pagina.extract_text() for pagina in PdfReader(archivo).pages).split())
    expedientes = [
        f"{int(numero)}-{origen}-{anio if len(anio) == 4 else '20' + anio}"
        for numero, origen, anio in EXPEDIENTE.findall(texto)
    ]
    ordenes = [int(numero) for lista in ORDEN_DEL_DIA.findall(texto) for numero in re.findall(r"\d+", lista)]
    return list(dict.fromkeys(expedientes)), list(dict.fromkeys(ordenes))


def pdfs_por_acta(conexion: psycopg.Connection, carpeta: Path) -> dict[int, Path]:
    actas = {
        (periodo, numero, reunion): acta_id
        for periodo, numero, reunion, acta_id in conexion.execute(
            "select s.periodo, v.numero, s.reunion, v.acta_id from votacion v join sesion s on s.id = v.sesion_id"
            " where v.camara = 'diputados'"
        )
    }
    encontrados = {}
    for archivo in sorted(carpeta.glob("*.pdf")):
        nombre = NOMBRE.match(archivo.name)
        acta_id = actas.get(tuple(map(int, nombre.groups()))) if nombre else None
        if acta_id is None:
            print(f"Revisar: no sé de qué acta es {archivo.name}. Guardalo con el nombre que trae.")
        else:
            encontrados[acta_id] = archivo
    return encontrados


def link(acta_id: int) -> str:
    """El PDF del acta o, si no está el link guardado, la página del acta, que lo tiene."""
    guardada = CACHE_ACTAS / f"{acta_id}.html"
    encontrado = LINK_PDF.search(guardada.read_text(encoding="utf-8")) if guardada.exists() else None
    return SITIO + (encontrado[1] if encontrado else f"/votacion/{acta_id}")


def abrir_los_que_faltan(conexion: psycopg.Connection, carpeta: Path, desde: int, hasta: int, tanda: int) -> None:
    carpeta.mkdir(parents=True, exist_ok=True)
    votaciones = conexion.cursor(row_factory=dict_row).execute(leer_consulta(CONSULTAS / "05_votaciones.sql").sql)
    sin_proyecto = [
        v["acta_id"] for v in votaciones if v["camara"] == "diputados" and v["revisar"] and desde <= v["anio"] <= hasta
    ]
    print(f"Guardá cada PDF con Cmd+S, sin cambiarle el nombre, en:\n  {carpeta}")
    while faltan := [acta for acta in sin_proyecto if acta not in pdfs_por_acta(conexion, carpeta)]:
        for acta_id in faltan[:tanda]:
            webbrowser.open(link(acta_id))
        respuesta = input(f"Abrí {len(faltan[:tanda])} de {len(faltan)} que faltan. Enter cuando los guardaste, o S para salir: ")
        if respuesta.strip().lower() == "s":
            return
    print("No falta ninguno.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--carpeta", type=Path, default=CARPETA, help="dónde están los PDF (por defecto, docs/sites/actas)")
    parser.add_argument("--desde", type=int, default=2010, help="primer año a abrir, con --abrir")
    parser.add_argument("--hasta", type=int, default=2015, help="último año a abrir, con --abrir")
    parser.add_argument("--tanda", type=int, default=5, help="cuántos PDF abrir por vez, con --abrir")
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--abrir", action="store_true", help="abrir en el navegador los PDF que faltan guardar")
    modo.add_argument("--sin-guardar", action="store_true", help="solo leer los PDF y mostrar qué nombran")
    args = parser.parse_args()

    with conectar() as conexion:
        if args.abrir:
            abrir_los_que_faltan(conexion, args.carpeta, args.desde, args.hasta, args.tanda)
            return
        filas = []
        for acta_id, archivo in pdfs_por_acta(conexion, args.carpeta).items():
            expedientes, ordenes = leer_pdf(archivo)
            filas.append((acta_id, expedientes, ordenes, archivo.name))
            print(f"{acta_id} ({archivo.name}): {', '.join(expedientes) or 'sin expedientes'}"
                  f" | O.D. {', '.join(map(str, ordenes)) or 'ninguna'}")
        print(f"{len(filas)} PDF, {sum(1 for f in filas if f[1] or f[2])} nombran proyectos")
        if args.sin_guardar or not filas:
            return
        with conexion.cursor() as cur:
            cur.executemany(
                "insert into tramite.acta_pdf_diputados (acta_id, expedientes, ordenes_del_dia, archivo)"
                " values (%s, %s, %s, %s) on conflict (acta_id) do update set expedientes = excluded.expedientes,"
                " ordenes_del_dia = excluded.ordenes_del_dia, archivo = excluded.archivo",
                filas,
            )
            anotar_carga(cur, "diputados_actas_pdf", "Diputados · PDF de las actas de votación", SITIO, len(filas))
    print("Guardado en tramite.acta_pdf_diputados.")


if __name__ == "__main__":
    main()
