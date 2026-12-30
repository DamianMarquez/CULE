"""Lo que comparten las cargas del recorrido de los proyectos (esquema tramite, migración 0011_tramite.sql).

Estas cargas van al Postgres local de docker-compose.yml, no a Supabase: por eso no leen DATABASE_URL (que en tu
máquina apunta a Supabase) sino TRAMITE_DATABASE_URL, que por defecto es el Postgres local.
"""

import html
import os
import re
from datetime import date, datetime

import psycopg

BASE_LOCAL = "postgresql://cule:cule@localhost:5432/cule"
MESES = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
    "julio": 7, "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}
# Celdas de tabla hasta la próxima celda o fin de fila: los sitios de las cámaras dejan celdas y filas sin cerrar.
CELDA = re.compile(r"<td[^>]*>(.*?)(?=<td|</tr|<tr|</tbody|$)", re.S | re.I)
FILA = re.compile(r"<tr[^>]*>", re.I)
EXPEDIENTE = re.compile(r"\b(\d{1,4})-([A-Z]{1,4})-(\d{2}(?:\d{2})?)\b")


def conectar() -> psycopg.Connection:
    url = os.environ.get("TRAMITE_DATABASE_URL", BASE_LOCAL)
    try:
        return psycopg.connect(url)
    except psycopg.OperationalError as error:
        raise SystemExit(
            f"No pude conectarme al Postgres del recorrido ({url}).\n"
            "¿Está andando? Desde la raíz del repo: docker compose up -d (ver docs/copia-local.md).\n"
            f"Detalle: {error}"
        ) from error


def anotar_carga(cur: psycopg.Cursor, fuente: str, nombre: str, url: str, filas: int) -> None:
    cur.execute(
        """
        insert into tramite.carga (fuente, nombre, url, filas) values (%s, %s, %s, %s)
        on conflict (fuente) do update set nombre = excluded.nombre, url = excluded.url, filas = excluded.filas,
                                           actualizado_en = now()
        """,
        (fuente, nombre, url, filas),
    )


def texto_plano(fragmento: str) -> str:
    """El texto de un pedazo de HTML: sin etiquetas ni comentarios, con los <br> como saltos de línea y los espacios
    de cada línea juntados."""
    sin_comentarios = re.sub(r"<!--.*?-->", "", fragmento, flags=re.S)
    con_saltos = re.sub(r"<br\s*/?>", "\n", sin_comentarios, flags=re.I)
    lineas = (" ".join(linea.split()) for linea in html.unescape(re.sub(r"<[^>]+>", " ", con_saltos)).split("\n"))
    return "\n".join(linea for linea in lineas if linea)


def fecha_iso(texto: str | None) -> date | None:
    """'2026-10-06T00:00:00' o '2026-03-01 00:00:00.000' -> fecha."""
    return datetime.fromisoformat(texto[:10]).date() if texto else None


def fecha_dia_mes_anio(texto: str) -> date | None:
    """La primera fecha 'dd-mm-aaaa' o 'dd/mm/aaaa' del texto."""
    encontrada = re.search(r"(\d{2})[/-](\d{2})[/-](\d{4})", texto)
    return date(int(encontrada[3]), int(encontrada[2]), int(encontrada[1])) if encontrada else None


def fecha_en_palabras(texto: str, anio: int | None = None) -> date | None:
    """'martes 22 de diciembre del 2026' o 'Martes 22 de diciembre' (con el año aparte) -> fecha."""
    encontrada = re.search(r"(\d{1,2}) de ([a-záéíóú]+)(?: del? (\d{4}))?", texto.lower())
    if not encontrada or encontrada[2] not in MESES:
        return None
    anio = int(encontrada[3]) if encontrada[3] else anio
    return date(anio, MESES[encontrada[2]], int(encontrada[1])) if anio else None


def numero(texto: str | None) -> int | None:
    texto = (texto or "").strip()
    return int(texto) if texto.isdigit() else None


def expedientes_nombrados(texto: str) -> list[str]:
    """Expedientes nombrados en un texto, con el número en 4 cifras y el año en 4: '13-JGM-26' -> '0013-JGM-2026'."""
    vistos = []
    for num, origen, anio in EXPEDIENTE.findall(texto):
        expediente = f"{int(num):04d}-{origen}-{anio if len(anio) == 4 else '20' + anio}"
        if expediente not in vistos:
            vistos.append(expediente)
    return vistos


def ordenes_del_dia_nombradas(texto: str) -> list[int]:
    vistas = []
    for od in re.findall(r"[Oo]rden(?:es)? del [Dd]ía (?:N[°º.]?\s*)?(\d+)", texto):
        if int(od) not in vistas:
            vistas.append(int(od))
    return vistas
