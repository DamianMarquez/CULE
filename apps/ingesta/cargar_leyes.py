"""Carga en Supabase las leyes sancionadas por el Congreso y cuántos artículos tiene cada una.

Fuente (oficial): InfoLEG, Ministerio de Justicia.
  - Lista de leyes: "Base Infoleg de Normativa Nacional" en datos.jus.gob.ar (CSV dentro de un ZIP, se actualiza seguido).
    Trae número, fechas de sanción y de Boletín Oficial, título y el id de cada norma.
  - Artículos: texto original de cada ley en servicios.infoleg.gob.ar (el link que trae la misma base) y, si esa página
    no está, en argentina.gob.ar/normativa (el mismo InfoLEG con el mismo id, que a veces responde error 500).

Criterio de conteo: artículos del texto sancionado, sin el último de forma ("Comuníquese al Poder Ejecutivo")
ni los anexos (tratados, códigos o planillas que la ley aprueba). La ley se numera 1, 2, 3...; el número del artículo
"Comuníquese" menos uno es el total. Así no se cuentan los artículos citados entre comillas cuando una ley modifica otra.
Si no aparece el "Comuníquese", se cuenta la numeración seguida desde el 1 y se marca.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.
Los textos se guardan en apps/ingesta/.cache/leyes para no volver a bajarlos.

Uso:
  python apps/ingesta/cargar_leyes.py --desde 2010 --sin-guardar   # solo muestra el resumen por año y los casos dudosos
  python apps/ingesta/cargar_leyes.py --desde 2010                 # carga (requiere DATABASE_URL)
"""

import argparse
import csv
import io
import os
import re
import time
import zipfile
from dataclasses import dataclass
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

import psycopg
import requests

from resumenes import refrescar_resumenes

URL_DATASET = "https://datos.jus.gob.ar/api/3/action/package_show?id=base-de-datos-legislativos-infoleg"
NOMBRE_RECURSO = "Base Infoleg Normativa Nacional"
URL_TEXTO = "https://www.argentina.gob.ar/normativa/nacional/norma-{id}/texto"
CACHE = Path(__file__).parent / ".cache" / "leyes"
USER_AGENT = {"User-Agent": "cule-ar-cargador"}
PAUSA_SEGUNDOS = 0.5
# argentina.gob.ar a veces responde 500 y a la segunda anda.
INTENTOS = 3

FUENTE_INFOLEG = (
    "infoleg_leyes",
    "InfoLEG · Leyes nacionales y su texto original",
    "Ministerio de Justicia",
    "https://datos.jus.gob.ar/dataset/base-de-datos-legislativos-infoleg",
    True,
)

# "ARTICULO 5°.-", "Artículo 12 -", "ART. 3º —", "Art. 4°:"
ENCABEZADO = r"(?:ART[IÍ]CULO|Art[ií]culo|ART\.|Art\.)\s*(\d+)\s*[°º˚o]?\s*"
ARTICULO = re.compile(ENCABEZADO + r"(bis|ter|quater)?\s*\.?\s*[-—–.:]")
COMUNIQUESE = re.compile(ENCABEZADO + r"\.?\s*[-—–.:]*\s*Comun[ií]quese[^.]{0,30}Poder Ejecutivo", re.IGNORECASE)


@dataclass
class Ley:
    numero: int
    infoleg_id: int
    fecha_sancion: date
    fecha_boletin: date | None
    titulo: str
    resumen: str | None
    url_infoleg: str | None  # texto original en servicios.infoleg.gob.ar
    articulos: int | None = None
    termina_en_comuniquese: bool | None = None
    url_texto: str = ""  # página de la que salió el conteo, para que cualquiera lo revise


class TextoDeNorma(HTMLParser):
    """Texto de la página de una norma. En argentina.gob.ar, solo el <div class="infoleg-norma-body">;
    en servicios.infoleg.gob.ar la página es la norma entera."""

    def __init__(self) -> None:
        super().__init__()
        self.profundidad = 0
        self.en_script = False
        self.cuerpo: list[str] = []
        self.todo: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.en_script = tag in ("script", "style")
        if tag in ("br", "p", "div"):
            self.todo.append(" ")
        if self.profundidad:
            if tag == "div":
                self.profundidad += 1
            if tag in ("br", "p", "div"):
                self.cuerpo.append(" ")
        elif tag == "div" and "infoleg-norma-body" in (dict(attrs).get("class") or ""):
            self.profundidad = 1

    def handle_endtag(self, tag: str) -> None:
        self.en_script = False
        if self.profundidad and tag == "div":
            self.profundidad -= 1

    def handle_data(self, data: str) -> None:
        if self.en_script:
            return
        self.todo.append(data)
        if self.profundidad:
            self.cuerpo.append(data)


def extraer_texto(html: str, pagina_entera: bool) -> str:
    pagina = TextoDeNorma()
    pagina.feed(html)
    return re.sub(r"\s+", " ", "".join(pagina.todo if pagina_entera else pagina.cuerpo)).strip()


def contar_articulos(texto: str) -> tuple[int | None, bool | None]:
    """(artículos sin el de forma, si se encontró el "Comuníquese"). (None, None) si no hay texto."""
    if not texto:
        return None, None
    de_forma = [int(m.group(1)) for m in COMUNIQUESE.finditer(texto)]
    if de_forma:
        return de_forma[-1] - 1, True
    # Sin "Comuníquese": la numeración propia de la ley, 1, 2, 3... (los artículos citados de otras leyes la cortan).
    esperado = 1
    for m in ARTICULO.finditer(texto):
        if int(m.group(1)) == esperado and not m.group(2):
            esperado += 1
    return (esperado - 1 or None), False


def url_del_zip() -> str:
    respuesta = requests.get(URL_DATASET, timeout=60, headers=USER_AGENT)
    respuesta.raise_for_status()
    recursos = respuesta.json()["result"]["resources"]
    return next(r["url"] for r in recursos if r["name"].strip() == NOMBRE_RECURSO)


def leer_fecha(valor: str) -> date | None:
    return date.fromisoformat(valor) if valor else None


def bajar_leyes(desde: int) -> list[Ley]:
    url = url_del_zip()
    print(f"Bajando {url}")
    respuesta = requests.get(url, timeout=600, headers=USER_AGENT)
    respuesta.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(respuesta.content)) as archivo:
        nombre = next(n for n in archivo.namelist() if n.endswith(".csv"))
        with archivo.open(nombre) as crudo:
            filas = csv.DictReader(io.TextIOWrapper(crudo, encoding="utf-8"))
            leyes = [
                Ley(
                    numero=int(fila["numero_norma"]),
                    infoleg_id=int(fila["id_norma"]),
                    fecha_sancion=date.fromisoformat(fila["fecha_sancion"]),
                    fecha_boletin=leer_fecha(fila["fecha_boletin"]),
                    titulo=(fila["titulo_sumario"] or fila["titulo_resumido"]).strip(),
                    resumen=fila["texto_resumido"].strip() or None,
                    url_infoleg=fila["texto_original"].replace("http://", "https://") or None,
                )
                for fila in filas
                if fila["tipo_norma"] == "Ley" and fila["fecha_sancion"] and int(fila["fecha_sancion"][:4]) >= desde
            ]
    return sorted(leyes, key=lambda ley: ley.numero)


def bajar(url: str, cache: Path, codificacion: str) -> str | None:
    """HTML de la página (desde la cache si ya se bajó), o None si el sitio respondió con error."""
    if cache.exists():
        return cache.read_text(encoding="utf-8")
    for intento in range(1, INTENTOS + 1):
        try:
            respuesta = requests.get(url, timeout=60, headers=USER_AGENT)
        except requests.RequestException as error:
            print(f"  {url}: {error}")
            respuesta = None
        time.sleep(PAUSA_SEGUNDOS * intento)
        if respuesta is not None and respuesta.status_code < 500:
            break
    if respuesta is None or not respuesta.ok:
        return None
    # InfoLEG no declara la codificación: es windows-1252 (con "—" como separador de artículos).
    html = respuesta.content.decode(codificacion, errors="replace")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(html, encoding="utf-8")
    return html


def contar(leyes: list[Ley]) -> None:
    """Cuenta en servicios.infoleg.gob.ar y, si no hay texto ahí, en argentina.gob.ar."""
    for i, ley in enumerate(leyes, 1):
        paginas = [
            (ley.url_infoleg, CACHE / f"{ley.infoleg_id}-infoleg.html", "cp1252", True),
            (URL_TEXTO.format(id=ley.infoleg_id), CACHE / f"{ley.infoleg_id}.html", "utf-8", False),
        ]
        for url, cache, codificacion, pagina_entera in paginas:
            html = bajar(url, cache, codificacion) if url else None
            articulos, termina = contar_articulos(extraer_texto(html, pagina_entera)) if html else (None, None)
            if articulos is not None:
                ley.articulos, ley.termina_en_comuniquese, ley.url_texto = articulos, termina, url
                break
        else:
            ley.url_texto = ley.url_infoleg or URL_TEXTO.format(id=ley.infoleg_id)
        if i % 50 == 0:
            print(f"{i}/{len(leyes)} textos leídos")


def mostrar(leyes: list[Ley]) -> None:
    print("\nAño  Leyes  Artículos  Sin texto  Sin 'Comuníquese'")
    for anio in sorted({ley.fecha_sancion.year for ley in leyes}):
        del_anio = [ley for ley in leyes if ley.fecha_sancion.year == anio]
        articulos = sum(ley.articulos or 0 for ley in del_anio)
        sin_texto = sum(ley.articulos is None for ley in del_anio)
        sin_forma = sum(ley.termina_en_comuniquese is False for ley in del_anio)
        print(f"{anio} {len(del_anio):>6} {articulos:>10} {sin_texto:>10} {sin_forma:>18}")

    dudosas = [ley for ley in leyes if ley.articulos is None or ley.termina_en_comuniquese is False]
    if dudosas:
        print("\nRevisar a mano (sin texto o sin 'Comuníquese'):")
        for ley in dudosas:
            print(f"  Ley {ley.numero}: {ley.articulos} artículos · {ley.url_texto}")

    numeros = {ley.numero for ley in leyes}
    faltantes = [n for n in range(min(numeros), max(numeros)) if n not in numeros]
    print(f"\nNúmeros de ley sin publicar en el rango (suele ser veto total): {faltantes}")
    mas_largas = sorted(leyes, key=lambda ley: -(ley.articulos or 0))[:5]
    print("Las de más artículos: " + ", ".join(f"Ley {ley.numero} ({ley.articulos})" for ley in mas_largas))


def guardar_fuente(cur: psycopg.Cursor, fuente: tuple) -> int:
    return cur.execute(
        """
        insert into fuente (codigo, nombre, organismo, url, es_oficial) values (%s, %s, %s, %s, %s)
        on conflict (codigo) do update set descargado_en = now()
        returning id
        """,
        fuente,
    ).fetchone()[0]


def guardar(conexion: psycopg.Connection, leyes: list[Ley]) -> None:
    with conexion.cursor() as cur:
        fuente_id = guardar_fuente(cur, FUENTE_INFOLEG)
        cur.executemany(
            """
            insert into ley (numero, infoleg_id, fecha_sancion, fecha_boletin, titulo, resumen, articulos,
                             termina_en_comuniquese, url_texto, fuente_id)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (numero) do update
              set infoleg_id = excluded.infoleg_id, fecha_sancion = excluded.fecha_sancion,
                  fecha_boletin = excluded.fecha_boletin, titulo = excluded.titulo, resumen = excluded.resumen,
                  articulos = excluded.articulos, termina_en_comuniquese = excluded.termina_en_comuniquese,
                  url_texto = excluded.url_texto, fuente_id = excluded.fuente_id
            """,
            [
                (ley.numero, ley.infoleg_id, ley.fecha_sancion, ley.fecha_boletin, ley.titulo, ley.resumen,
                 ley.articulos, ley.termina_en_comuniquese, ley.url_texto, fuente_id)
                for ley in leyes
            ],
        )
    conexion.commit()
    print(f"\n{len(leyes)} leyes guardadas")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--desde", type=int, default=2010, help="primer año de sanción a cargar")
    parser.add_argument("--sin-guardar", action="store_true", help="solo mostrar el resumen, sin tocar la base")
    args = parser.parse_args()

    leyes = bajar_leyes(args.desde)
    print(f"{len(leyes)} leyes sancionadas desde {args.desde}; leyendo sus textos (la primera vez tarda)")
    contar(leyes)
    mostrar(leyes)
    if not args.sin_guardar:
        with psycopg.connect("postgresql://postgres.clilycloqclrnmpkoknc:ZxcvAsdf-12345678901@aws-0-us-west-2.pooler.supabase.com:5432/postgres") as conexion:
            guardar(conexion, leyes)
            refrescar_resumenes(conexion)


if __name__ == "__main__":
    main()
