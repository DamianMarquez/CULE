"""Guarda en el Postgres local el historial de las comisiones de Diputados: qué vio y qué dictaminó cada una, reunión
por reunión, desde 2006 (partes de reunión), y sus citaciones publicadas.

Fuente (oficial): www.hcdn.gob.ar/comisiones/, la página de cada comisión vigente (permanentes y especiales).
  - Partes: reuniones/listado-partes-anio.html -> un listado por año -> un parte por reunión, con los proyectos que
    empezó a estudiar, siguió estudiando, analizó o dictaminó (giros, firmantes y resultado), "Varios" (invitados,
    quiénes hablaron) y las Órdenes del Día que salieron de esos dictámenes.
  - Citaciones: reuniones/, la lista de reuniones convocadas con su temario y el PDF de la citación (va a
    tramite.reunion_comision, la misma tabla que la agenda; el sitio guarda solo los últimos años).
Las comisiones que ya no existen no tienen página, así que su historial no está.

Son muchas páginas (decenas de miles la primera vez): va de a una, con pausa, y deja en .cache/comisiones_diputados
las de años cerrados, que no cambian. Si se corta, volvé a correrlo: retoma sin bajar de nuevo lo que ya tiene. Las
siguientes corridas solo bajan el año en curso (y el anterior hasta marzo, por los partes que se publican tarde).

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_comisiones_diputados.py
  python apps/ingesta/cargar_comisiones_diputados.py --comisiones cpyhacienda clgeneral --desde 2020
  python apps/ingesta/cargar_comisiones_diputados.py --sin-citaciones

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import html
import re
import sys
import time
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from urllib.parse import urljoin, urlparse

import psycopg
import requests

from cargar_agenda_comisiones import Reunion, guardar_reuniones, leer_reuniones_diputados
from cargar_mandatos import bajar
from tramite_comun import CELDA, FILA, anotar_carga, conectar, fecha_dia_mes_anio, texto_plano
from votaciones_comun import CACHE

SITIO_HCDN = "https://www.hcdn.gob.ar"
LISTADOS = {"permanente": f"{SITIO_HCDN}/comisiones/permanentes/", "especial": f"{SITIO_HCDN}/comisiones/especiales/"}
CACHE_COMISIONES = CACHE / "comisiones_diputados"
PAUSA_SEGUNDOS = 0.5
PRIMER_ANIO = 2006
SECCIONES = {"I": "iniciacion", "II": "continuacion", "III": "competencia_mixta", "IV": "dictamen", "V": "varios"}
SIN_NOVEDAD = "Sin Novedad"

LINK_COMISION = re.compile(r'<td>\s*<a href="([a-z0-9]+)">(.*?)</a>', re.S)
LINK_ANIO = re.compile(r'<a href="([^"]+)"[^>]*title="Listado partes"[^>]*>\s*A[ñn]o (\d{4})', re.S)
LINK_PARTE = re.compile(r'<a href="([^"]+)"[^>]*title="parte"', re.S)
BLOQUE = re.compile(r'<div class="parte">\s*<h2>(.*?)</h2>(.*?)</div>\s*(?=<div class="parte">|</div>|$)', re.S)
LISTA = re.compile(r"<ul>(.*?)</ul>", re.S)
ITEM = re.compile(r"<li[^>]*>(.*?)</li>", re.S)


@dataclass
class Comision:
    slug: str
    nombre: str
    tipo: str

    @property
    def pagina(self) -> str:
        return f"{LISTADOS[self.tipo]}{self.slug}/"


@dataclass
class ProyectoEnParte:
    seccion: str
    expediente: str
    tramite_parlamentario: str | None
    titulo: str | None
    giros: list[str]
    firmantes: list[str]
    resultado: str | None


@dataclass
class DictamenEnParte:
    expediente: str
    movimiento: str | None
    movimiento_url: str | None
    texto: str | None
    fecha: date | None


@dataclass
class Parte:
    id_fuente: str
    fecha: date
    conjunta: bool
    comisiones: list[str]
    varios: str | None
    proyectos: list[ProyectoEnParte] = field(default_factory=list)
    dictamenes: list[DictamenEnParte] = field(default_factory=list)


def en_cache(url: str) -> Path:
    return CACHE_COMISIONES / (urlparse(url).path.strip("/").replace("/", "_") or "inicio")


def pagina(url: str, guardar_en_cache: bool) -> str:
    """Baja una página del sitio, o la lee de la caché si ya está (solo se guardan las que no van a cambiar)."""
    archivo = en_cache(url)
    if archivo.exists():
        return archivo.read_text(encoding="utf-8")
    time.sleep(PAUSA_SEGUNDOS)
    texto = bajar(url).text
    if guardar_en_cache:
        archivo.parent.mkdir(parents=True, exist_ok=True)
        archivo.write_text(texto, encoding="utf-8")
    return texto


def leer_comisiones(pagina_listado: str, tipo: str) -> list[Comision]:
    """La tabla de comisiones vigentes: cada una es un link a su página (el slug es la última parte de la dirección)."""
    return [Comision(slug, texto_plano(nombre), tipo) for slug, nombre in LINK_COMISION.findall(pagina_listado)]


def leer_anios(pagina_partes: str, url: str) -> dict[int, str]:
    """'Partes de Comisión por año': un link por año, de 2006 en adelante si la comisión ya existía."""
    return {int(anio): urljoin(url, html.unescape(link)) for link, anio in LINK_ANIO.findall(pagina_partes)}


def leer_listado_del_anio(pagina_anio: str, url: str) -> list[str]:
    return [urljoin(url, html.unescape(link)) for link in LINK_PARTE.findall(pagina_anio)]


def items(fragmento: str) -> list[str]:
    return [texto for texto in (texto_plano(li) for li in ITEM.findall(fragmento)) if texto]


def lista_con_cabecera(fragmento: str, cabecera: str) -> list[str]:
    """Los ítems de la lista que empieza con <li class='li-cabecera'>{cabecera}</li> (sin la cabecera)."""
    for lista in LISTA.findall(fragmento):
        valores = items(lista)
        if valores and valores[0] == cabecera:
            return [v.rstrip(" -") for v in valores[1:]]
    return []


def leer_proyectos(seccion: str, bloque: str) -> list[ProyectoEnParte]:
    """Cada proyecto es un <li class='listin'>: link al expediente, '(TP N° 30) - TÍTULO', las listas de giros y
    firmantes, y en los dictámenes el resultado en negrita."""
    proyectos = []
    for item in re.split(r"<li class='listin'>", bloque)[1:]:
        expediente = re.search(r"exp=([\w-]+)", item)
        if not expediente:
            raise ValueError(f"proyecto sin expediente: {texto_plano(item)[:80]}")
        encabezado = texto_plano(re.sub(r"<a [^>]*>.*?</a>", "", item.split("<ul>")[0], flags=re.S))
        tp_y_titulo = re.match(r"\(([^)]*)\)\s*-?\s*(.*)", encabezado, re.S)
        resultado = re.search(r"<strong class='parte2'>(.*?)</strong>", item, re.S)
        proyectos.append(ProyectoEnParte(
            seccion, expediente[1],
            tp_y_titulo[1].strip() if tp_y_titulo else None,
            (tp_y_titulo[2] if tp_y_titulo else encabezado).strip() or None,
            lista_con_cabecera(item, "GIROS A COMISIONES"),
            lista_con_cabecera(item, "FIRMANTES"),
            texto_plano(resultado[1]) or None if resultado else None,
        ))
    return proyectos


def leer_dictamenes(tabla: str) -> list[DictamenEnParte]:
    """Tabla DICTAMEN: expediente | Orden del Día (link al PDF) | texto | fecha. Las filas no se cierran."""
    dictamenes = []
    for fila in FILA.split(tabla.split("</thead>")[-1])[1:]:
        celdas = CELDA.findall(fila)
        if len(celdas) != 4:
            continue
        expediente, movimiento, texto, fecha = celdas
        link = re.search(r"href='([^']+)'|href=\"([^\"]+)\"", movimiento)
        dictamenes.append(DictamenEnParte(
            texto_plano(expediente), texto_plano(movimiento) or None,
            html.unescape(link[1] or link[2]) if link else None,
            texto_plano(texto) or None, fecha_dia_mes_anio(texto_plano(fecha)),
        ))
    return dictamenes


def leer_parte(pagina_parte: str, id_fuente: str) -> Parte:
    """Un parte: 'Partes de Reunión de Comisión del dd/mm/aaaa', las comisiones de la reunión, las secciones I a V y
    la tabla DICTAMEN."""
    titulo = re.search(r"<h1>(Partes de Reuni.*?)</h1>", pagina_parte, re.S)
    inicio = pagina_parte.find('<div class="wrapper-parte">')
    fecha = fecha_dia_mes_anio(texto_plano(titulo[1])) if titulo else None
    if fecha is None or inicio < 0:
        raise ValueError("el parte no tiene el formato esperado (falta la fecha o las secciones)")
    fin_partes = pagina_parte.find("<table", inicio)
    fin_seccion = pagina_parte.find("</section>", inicio)
    tiene_tabla = 0 <= fin_partes < fin_seccion and "tablaParte" in pagina_parte[fin_partes:fin_partes + 200]
    cuerpo = pagina_parte[inicio:fin_partes if tiene_tabla else fin_seccion]

    parte = Parte(id_fuente, fecha, False, [], None)
    for encabezado, bloque in BLOQUE.findall(cuerpo):
        nombre = texto_plano(encabezado)
        if nombre.startswith("Reunión"):
            parte.conjunta = "Conjunta" in nombre
            parte.comisiones = items(bloque)
            continue
        seccion = SECCIONES.get(nombre.split(" - ")[0].strip())
        if seccion == "varios":
            texto = texto_plano(bloque)
            parte.varios = None if texto == SIN_NOVEDAD else texto
        elif seccion:
            parte.proyectos += leer_proyectos(seccion, bloque)
    if not parte.comisiones:
        raise ValueError("el parte no dice qué comisiones se reunieron")
    if tiene_tabla:
        parte.dictamenes = leer_dictamenes(pagina_parte[fin_partes:pagina_parte.find("</table>", fin_partes)])
    return parte


def leer_citaciones(pagina_reuniones: str, url: str) -> list[Reunion]:
    """La lista de reuniones citadas de la comisión: la misma forma que la agenda, con 'REUNIONES DEL DIA dd/mm/aaaa'
    como encabezado de cada día. Sin reuniones publicadas, no hay tabla."""
    dia = pagina_reuniones.find("REUNIONES DEL DIA")
    if dia < 0:
        return []
    inicio = pagina_reuniones.rfind("<table", 0, dia)
    return leer_reuniones_diputados(pagina_reuniones[inicio:pagina_reuniones.find("</table>", dia)], url)


def anio_cerrado(anio: int, hoy: date) -> bool:
    """Un año ya no suma partes cuando terminó y pasó el verano (los de diciembre a veces se publican en marzo)."""
    return anio < hoy.year - 1 or (anio == hoy.year - 1 and hoy.month > 3)


def guardar_comisiones(cur: psycopg.Cursor, comisiones: list[Comision]) -> None:
    cur.executemany(
        """
        insert into tramite.comision_diputados (slug, nombre, tipo) values (%s, %s, %s)
        on conflict (slug) do update set nombre = excluded.nombre, tipo = excluded.tipo
        """,
        [(c.slug, c.nombre, c.tipo) for c in comisiones],
    )


def guardar_partes(cur: psycopg.Cursor, comision: str, partes: list[Parte]) -> None:
    """Cada parte se reemplaza entero (con sus proyectos y dictámenes)."""
    cur.execute("delete from tramite.parte_comision where comision = %s and id_fuente = any(%s)",
                (comision, [p.id_fuente for p in partes]))
    cur.executemany(
        "insert into tramite.parte_comision (comision, id_fuente, fecha, conjunta, comisiones, varios)"
        " values (%s, %s, %s, %s, %s, %s)",
        [(comision, p.id_fuente, p.fecha, p.conjunta, p.comisiones, p.varios) for p in partes],
    )
    cur.executemany(
        """
        insert into tramite.parte_comision_proyecto (comision, id_fuente, seccion, posicion, expediente,
                                                     tramite_parlamentario, titulo, giros, firmantes, resultado)
        values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        [(comision, p.id_fuente, pr.seccion, i, pr.expediente, pr.tramite_parlamentario, pr.titulo, pr.giros,
          pr.firmantes, pr.resultado) for p in partes for i, pr in enumerate(p.proyectos, 1)],
    )
    cur.executemany(
        """
        insert into tramite.parte_comision_dictamen (comision, id_fuente, posicion, expediente, movimiento,
                                                     movimiento_url, texto, fecha)
        values (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        [(comision, p.id_fuente, i, d.expediente, d.movimiento, d.movimiento_url, d.texto, d.fecha)
         for p in partes for i, d in enumerate(p.dictamenes, 1)],
    )


def cargar_comision(conexion: psycopg.Connection, comision: Comision, desde: int, citaciones: bool) -> list[str]:
    """Baja y guarda una comisión año por año (cada año queda guardado aunque después se corte). Devuelve los partes
    que no pudo leer."""
    hoy, fallas = date.today(), []
    with conexion.cursor() as cur:
        if citaciones:
            url = f"{comision.pagina}reuniones/"
            reuniones = leer_citaciones(pagina(url, False), url)
            guardar_reuniones(cur, reuniones)
            conexion.commit()
            print(f"  citaciones: {len(reuniones)}")
        url = f"{comision.pagina}reuniones/listado-partes-anio.html"
        for anio, url_anio in sorted(leer_anios(pagina(url, False), url).items()):
            if anio < desde:
                continue
            cerrado = anio_cerrado(anio, hoy)
            listado = leer_listado_del_anio(pagina(url_anio, cerrado), url_anio)
            if not listado:  # un año con link y sin partes puede ser una página de error: no se guarda
                en_cache(url_anio).unlink(missing_ok=True)
            partes = []
            for url_parte in listado:
                id_fuente = Path(urlparse(url_parte).path).stem
                try:
                    partes.append(leer_parte(pagina(url_parte, cerrado), id_fuente))
                except ValueError as error:
                    en_cache(url_parte).unlink(missing_ok=True)  # para volver a bajarla en la próxima corrida
                    fallas.append(f"{comision.slug} {anio} {url_parte}: {error}")
            guardar_partes(cur, comision.slug, partes)
            conexion.commit()
            print(f"  {anio}: {len(partes)} partes, {sum(len(p.proyectos) for p in partes)} proyectos")
    return fallas


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--comisiones", nargs="+", metavar="SLUG",
                        help="solo esas comisiones, por el nombre de su dirección (ej. cpyhacienda)")
    parser.add_argument("--desde", type=int, default=PRIMER_ANIO,
                        help=f"partes desde ese año (por defecto {PRIMER_ANIO})")
    parser.add_argument("--sin-citaciones", action="store_true", help="no bajar las citaciones, solo los partes")
    args = parser.parse_args()

    comisiones = [c for tipo, url in LISTADOS.items() for c in leer_comisiones(pagina(url, False), tipo)]
    if not comisiones:
        sys.exit("Diputados: la lista de comisiones no tiene el formato esperado (no encontré ninguna)")
    if args.comisiones:
        desconocidas = set(args.comisiones) - {c.slug for c in comisiones}
        if desconocidas:
            sys.exit(f"No encontré estas comisiones: {', '.join(sorted(desconocidas))}")
        comisiones = [c for c in comisiones if c.slug in args.comisiones]

    fallas = []
    with conectar() as conexion:
        with conexion.cursor() as cur:
            guardar_comisiones(cur, comisiones)
        for numero, comision in enumerate(comisiones, 1):
            print(f"[{numero}/{len(comisiones)}] {comision.nombre} ({comision.slug})")
            try:
                fallas += cargar_comision(conexion, comision, args.desde, not args.sin_citaciones)
            except requests.RequestException as error:
                conexion.rollback()
                fallas.append(f"{comision.slug}: no pude bajar una página ({error})")
        with conexion.cursor() as cur:
            cur.execute("select count(*) from tramite.parte_comision")
            anotar_carga(cur, "diputados_partes_comision", "HCDN · Partes de reunión de comisiones",
                         f"{SITIO_HCDN}/comisiones/", cur.fetchone()[0])
    print("Guardado en tramite.parte_comision (con sus proyectos y dictámenes) y tramite.reunion_comision.")
    if fallas:
        sys.exit("No pude leer:\n  " + "\n  ".join(fallas) + "\nVolvé a correrlo para reintentar.")


if __name__ == "__main__":
    main()
