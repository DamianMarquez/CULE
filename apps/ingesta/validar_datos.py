"""Arma un Excel para revisar qué datos hay, cuáles no se relacionan y cuáles están incompletos.

Corre cada consulta de apps/ingesta/validacion/*.sql y pone su resultado en una hoja, más una primera hoja "Guía" que
explica cada una. Para sumar un control alcanza con agregar un archivo .sql a esa carpeta: su comentario inicial es la
explicación y su nombre, el de la hoja. Cada archivo es una sola consulta y también se puede correr suelto en pgAdmin.

Solo lee: abre la base en modo de solo lectura. Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local
(postgresql://cule:cule@localhost:5432/cule), no a Supabase.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/validar_datos.py                      # todas las hojas
  python apps/ingesta/validar_datos.py --hojas 03 05        # solo las que empiezan con esos números
  python apps/ingesta/validar_datos.py --salida revision.xlsx
"""

import argparse
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import psycopg
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter

from tramite_comun import conectar

CONSULTAS = Path(__file__).parent / "validacion"
FILAS_POR_TANDA = 5000
ANCHO_MINIMO, ANCHO_MAXIMO = 10, 60
FILAS_PARA_EL_ANCHO = 200
NEGRITA = Font(bold=True)


@dataclass
class Consulta:
    hoja: str
    explicacion: str
    sql: str


@dataclass
class Resultado:
    consulta: Consulta
    filas: int
    a_revisar: int | None  # filas con algo en la columna "revisar"; None si la consulta no la tiene
    error: str | None = None


def leer_consulta(archivo: Path) -> Consulta:
    sql = archivo.read_text(encoding="utf-8")
    comentario = []
    for linea in sql.splitlines():
        if not linea.startswith("--"):
            break
        comentario.append(linea.removeprefix("--").strip())
    # Excel corta los nombres de hoja en 31 caracteres.
    return Consulta(archivo.stem[:31], " ".join(comentario), sql)


def celda(hoja, valor, fuente: Font | None = None) -> WriteOnlyCell:
    """Todo texto va como texto: uno que empieza con '=' no se convierte en fórmula."""
    if isinstance(valor, str):
        nueva = WriteOnlyCell(hoja, ILLEGAL_CHARACTERS_RE.sub("", valor))
        nueva.data_type = "s"
    else:
        nueva = WriteOnlyCell(hoja, valor)
    if fuente:
        nueva.font = fuente
    return nueva


def anchos(columnas: list[str], filas: list[tuple]) -> list[int]:
    """Ancho de cada columna según el título y las primeras filas."""
    return [
        min(max([ANCHO_MINIMO, len(columna), *(len(str(f[i])) for f in filas[:FILAS_PARA_EL_ANCHO] if f[i] is not None)])
            + 2, ANCHO_MAXIMO)
        for i, columna in enumerate(columnas)
    ]


def escribir_hoja(libro: Workbook, conexion: psycopg.Connection, consulta: Consulta) -> Resultado:
    # Cursor con nombre: las filas llegan de a tandas y no todas juntas a la memoria.
    with conexion.transaction(), conexion.cursor(name="validacion") as cur:
        cur.itersize = FILAS_POR_TANDA
        cur.execute(consulta.sql)
        tanda = cur.fetchmany(FILAS_POR_TANDA)
        columnas = [c.name for c in cur.description]
        revisar = columnas.index("revisar") if "revisar" in columnas else None

        hoja = libro.create_sheet(consulta.hoja)
        hoja.freeze_panes = "A2"
        for i, ancho in enumerate(anchos(columnas, tanda), 1):
            hoja.column_dimensions[get_column_letter(i)].width = ancho
        hoja.append([celda(hoja, c, NEGRITA) for c in columnas])
        filas = a_revisar = 0
        while tanda:
            for fila in tanda:
                hoja.append([celda(hoja, valor) for valor in fila])
                a_revisar += revisar is not None and bool(fila[revisar])
            filas += len(tanda)
            tanda = cur.fetchmany(FILAS_POR_TANDA)
        hoja.auto_filter.ref = f"A1:{get_column_letter(len(columnas))}{filas + 1}"
    return Resultado(consulta, filas, a_revisar if revisar is not None else None)


def escribir_guia(libro: Workbook, resultados: list[Resultado]) -> None:
    hoja = libro.create_sheet("Guía", 0)
    for columna, ancho in zip("ABCD", (34, 12, 14, 120)):
        hoja.column_dimensions[columna].width = ancho
    hoja.append([celda(hoja, f"Validación de datos de Cule.ar · {datetime.now():%d/%m/%Y %H:%M}", NEGRITA)])
    hoja.append([])
    hoja.append([celda(hoja, t, NEGRITA) for t in ("Hoja", "Filas", "Para revisar", "Qué muestra")])
    for r in resultados:
        explicacion = celda(hoja, f"NO SE PUDO ARMAR: {r.error}" if r.error else r.consulta.explicacion)
        explicacion.alignment = Alignment(wrap_text=True, vertical="top")
        hoja.append([celda(hoja, r.consulta.hoja), r.filas, r.a_revisar, explicacion])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--hojas", nargs="+", help="solo las consultas que empiezan así (ej. 03 05)")
    parser.add_argument("--salida", type=Path, default=Path(f"validacion-{datetime.now():%Y-%m-%d}.xlsx"),
                        help="archivo a escribir (por defecto, validacion-AAAA-MM-DD.xlsx en la carpeta actual)")
    args = parser.parse_args()

    archivos = [a for a in sorted(CONSULTAS.glob("*.sql")) if not args.hojas or a.name.startswith(tuple(args.hojas))]
    if not archivos:
        parser.error(f"ninguna consulta de {CONSULTAS} empieza con {', '.join(args.hojas or [])}")

    libro = Workbook(write_only=True)
    resultados = []
    with conectar() as conexion:
        conexion.read_only = True
        # Se piden todas las filas: sin esto, Postgres elige planes pensados para leer solo las primeras y tardan muchísimo.
        conexion.execute("set cursor_tuple_fraction = 1")
        conexion.execute("set jit = off")
        conexion.commit()
        for archivo in archivos:
            consulta = leer_consulta(archivo)
            try:
                resultado = escribir_hoja(libro, conexion, consulta)
            except psycopg.errors.UndefinedTable as error:  # falta aplicar una migración: el resto sirve igual
                resultado = Resultado(consulta, 0, None, error.diag.message_primary)
            resultados.append(resultado)
            detalle = resultado.error or f"{resultado.filas} filas"
            if resultado.a_revisar is not None:
                detalle += f", {resultado.a_revisar} para revisar"
            print(f"{consulta.hoja}: {detalle}", flush=True)
    escribir_guia(libro, resultados)
    libro.save(args.salida)
    print(f"Listo: {args.salida.resolve()}")


if __name__ == "__main__":
    main()
