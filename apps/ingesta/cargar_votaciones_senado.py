"""Carga las votaciones nominales del Senado de la Nación en Supabase, con el bloque de cada senador al votar.

Fuente (oficial): sitio del Senado, www.senado.gob.ar. No hay CSV ni API: se leen las páginas.
  - Actas de un año: /votaciones/actas (formulario con el año). Trae fecha, número de acta y el id de cada una.
    Hay votaciones nominales desde 2005.
  - Cada acta: /votaciones/detalleActa/{id}. Trae título, fecha y hora, mayoría, resultado, totales y, por senador,
    bloque, provincia y voto. No trae presidente ni número de reunión.
  - Sesiones de un año: /parlamentario/sesiones/busquedaTac (formulario con el año). Trae fecha, tipo y número de
    reunión. Cada acta se une a su sesión por la fecha. Si ese día hubo más de una sesión (por ejemplo, la preparatoria
    y una especial), todas las votaciones del día van a la sesión principal (ver elegir_sesion).
El período parlamentario usa la numeración de Diputados (144 = marzo 2026 a febrero 2027) y lo da la fecha;
la sesión preparatoria de fines de febrero ya es del período que empieza.

El sitio del Senado corta el acceso por seguridad si recibe muchos pedidos seguidos: este script pide de a uno,
con pausa; si igual lo cortan, espera 15 minutos y reintenta (hasta 4 veces) y después se detiene. Lo bajado queda en apps/ingesta/.cache/senado (años cerrados): esperá un rato
y volvé a correrlo, sigue desde donde quedó. Los sitios .gob.ar suelen bloquear la nube: correlo desde tu computadora.

Uso:
  python apps/ingesta/cargar_votaciones_senado.py                    # año en curso
  python apps/ingesta/cargar_votaciones_senado.py --anios 2024 2025  # esos años
  python apps/ingesta/cargar_votaciones_senado.py --desde 2005       # todo, de 2005 a hoy
  python apps/ingesta/cargar_votaciones_senado.py --desde 2005 --sin-guardar  # solo baja y muestra el resumen
  python apps/ingesta/cargar_votaciones_senado.py --desde 2005 --rehacer      # vuelve a cargar años ya terminados

Guarda año por año, cada uno en su propia transacción, y anota los terminados en
apps/ingesta/.cache/votaciones_senado_progreso.json. El año en curso se vuelve a cargar siempre.

Requiere la variable DATABASE_URL (cadena de conexión de Postgres de Supabase, usuario postgres).
"""

import html
import re
import sys
import time
from dataclasses import dataclass
from datetime import date, datetime
from html.parser import HTMLParser
from pathlib import Path

import requests

from votaciones_comun import (
    CACHE,
    USER_AGENT,
    ZONA_AR,
    Fuente,
    Progreso,
    Votacion,
    cargar_anios,
    clave,
    es_anio_cerrado,
    es_banca_vacante,
    leer_argumentos,
    revisar_repetidos,
    traducir_voto,
)

SITIO = "https://www.senado.gob.ar"
CACHE_SENADO = CACHE / "senado"
PROGRESO = CACHE / "votaciones_senado_progreso.json"
# De a un pedido y con pausa: el sitio corta el acceso si recibe muchos seguidos.
PAUSA_SEGUNDOS = 2
# Si igual lo corta, espera y reintenta unas veces antes de rendirse.
ESPERA_TRAS_CORTE_MINUTOS = 15
REINTENTOS_TRAS_CORTE = 4
AVISO_DE_CORTE = "No pudimos procesar su solicitud"

FUENTE = Fuente(
    "senado_votaciones", "Senado de la Nación · Votaciones (actas nominales)", "Senado", f"{SITIO}/votaciones/actas"
)

RESULTADOS = {"afirmativo": "afirmativo", "negativo": "negativo"}
# Sesiones que no son la principal del día: si comparten fecha con otra, las votaciones van a la otra.
SESIONES_SECUNDARIAS = ("preparatoria", "asamblea", "falta de quorum", "tribunal", "informativa")


@dataclass
class Sesion:
    fecha: date
    tipo: str
    reunion: int


class CorteDelSitio(Exception):
    pass


class Filas(HTMLParser):
    """Texto de cada celda de las filas de una tabla (por id) y los links de cada fila."""

    def __init__(self, id_tabla: str) -> None:
        super().__init__()
        self.id_tabla = id_tabla
        self.filas: list[tuple[list[str], list[str]]] = []  # (celdas, hrefs)
        self._profundidad = 0  # tablas abiertas desde la buscada (0 = fuera de ella)
        self._fila: tuple[list[str], list[str]] | None = None
        self._texto: list[str] | None = None
        self._oculto = 0  # dentro de <span style="display:none">: fechas repetidas para ordenar

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        atributos = dict(attrs)
        if tag == "table" and (self._profundidad or atributos.get("id") == self.id_tabla):
            self._profundidad += 1
        elif not self._profundidad:
            return
        elif tag == "tr":
            self._fila = ([], [])
        elif self._fila is not None and tag in ("td", "th"):
            self._texto = []
        elif self._fila is not None and tag == "a" and atributos.get("href"):
            self._fila[1].append(atributos["href"])
        elif tag == "span" and "display:none" in (atributos.get("style") or "").replace(" ", ""):
            self._oculto += 1
        elif self._oculto and tag == "span":
            self._oculto += 1

    def handle_endtag(self, tag: str) -> None:
        if not self._profundidad:
            return
        if tag == "table":
            self._profundidad -= 1
        elif tag == "span" and self._oculto:
            self._oculto -= 1
        elif tag in ("td", "th") and self._fila is not None and self._texto is not None:
            self._fila[0].append(" ".join("".join(self._texto).split()))
            self._texto = None
        elif tag == "tr" and self._fila is not None:
            self.filas.append(self._fila)
            self._fila = None

    def handle_data(self, data: str) -> None:
        if self._texto is not None and not self._oculto:
            self._texto.append(data)


def leer_filas(pagina: str, id_tabla: str | None) -> list[tuple[list[str], list[str]]]:
    if id_tabla is None:  # la tabla de sesiones no tiene id: es la única de la página
        pagina = pagina.replace("<table", '<table id="unica"', 1)
        id_tabla = "unica"
    filas = Filas(id_tabla)
    filas.feed(pagina)
    return [(celdas, links) for celdas, links in filas.filas if celdas and any(celdas)]


def pedir(sesion: requests.Session, ruta: str, archivo: Path, guardar_en_cache: bool, datos: dict | None = None) -> str:
    """Baja una página (POST si hay datos de formulario) o la lee de la caché."""
    if archivo.exists():
        return archivo.read_text(encoding="utf-8")
    for intento in range(REINTENTOS_TRAS_CORTE + 1):
        time.sleep(PAUSA_SEGUNDOS)
        if datos is None:
            respuesta = sesion.get(f"{SITIO}{ruta}", timeout=60, headers=USER_AGENT)
        else:
            respuesta = sesion.post(f"{SITIO}{ruta}", data=datos, timeout=120, headers=USER_AGENT)
        respuesta.raise_for_status()
        # El corte por seguridad llega con estado 200 y una página propia.
        if AVISO_DE_CORTE not in respuesta.text:
            break
        if intento == REINTENTOS_TRAS_CORTE:
            raise CorteDelSitio(ruta)
        print(f"  el Senado cortó el acceso; espero {ESPERA_TRAS_CORTE_MINUTOS} minutos y reintento...", flush=True)
        time.sleep(ESPERA_TRAS_CORTE_MINUTOS * 60)
    if guardar_en_cache:
        archivo.parent.mkdir(parents=True, exist_ok=True)
        archivo.write_text(respuesta.text, encoding="utf-8")
    return respuesta.text


def leer_fecha(texto: str) -> date | None:
    """La fecha 'dd/mm/aaaa' o 'dd-mm-aaaa' de una celda (que a veces trae antes 'aaaammdd' para ordenar)."""
    encontrada = re.search(r"(\d{2})[/-](\d{2})[/-](\d{4})", texto)
    return date(int(encontrada[3]), int(encontrada[2]), int(encontrada[1])) if encontrada else None


def leer_actas(sesion: requests.Session, anio: int) -> list[tuple[int, int, date]]:
    """(id, número de acta, fecha) de cada acta del año que tiene detalle por senador."""
    pagina = pedir(
        sesion, "/votaciones/actas", CACHE_SENADO / f"actas_{anio}.html", anio < date.today().year,
        {"busqueda_actas[anio]": str(anio), "busqueda_actas[titulo]": ""},
    )
    actas = []
    for celdas, links in leer_filas(pagina, "actasTable"):
        detalle = next((link for link in links if "/votaciones/detalleActa/" in link), None)
        fecha = leer_fecha(celdas[0])
        if detalle is None or fecha is None or len(celdas) < 2 or not celdas[1].isdigit():
            continue
        actas.append((int(detalle.rstrip("/").rsplit("/", 1)[1]), int(celdas[1]), fecha))
    return actas


def leer_sesiones(sesion: requests.Session, anio: int) -> list[Sesion]:
    pagina = pedir(
        sesion, "/parlamentario/sesiones/busquedaTac", CACHE_SENADO / f"sesiones_{anio}.html", anio < date.today().year,
        {"busqueda_proyectos[ordenDelDiaPeriodoTac]": str(anio), "busqueda_proyectos[palabra]": "",
         "busqueda_proyectos[opcion]": "", "busqueda_proyectos[palabra2]": ""},
    )
    sesiones = []
    for celdas, _ in leer_filas(pagina, None):
        # Fecha, tipo, número de sesión, número de reunión, versión taquigráfica, diario de sesiones.
        fecha = leer_fecha(celdas[0]) if celdas else None
        if fecha is not None and len(celdas) >= 4 and celdas[3].isdigit():
            sesiones.append(Sesion(fecha, celdas[1], int(celdas[3])))
    return sesiones


def elegir_sesion(sesiones: list[Sesion]) -> Sesion:
    """La sesión principal de un día: la que no es preparatoria, asamblea, tribunal de juicio político, etc.;
    entre varias, la de menor número de reunión. El sitio no dice a qué sesión pertenece cada acta."""
    return min(sesiones, key=lambda s: (any(t in clave(s.tipo) for t in SESIONES_SECUNDARIAS), s.reunion))


def periodo_parlamentario(fecha: date, tipo_sesion: str) -> int:
    """El período empieza el 1 de marzo (129 = 2011-12, igual que en Diputados). La preparatoria de fines de
    febrero ya es del período que empieza."""
    periodo = fecha.year - 1882 if fecha.month >= 3 else fecha.year - 1883
    return periodo + 1 if "preparatoria" in clave(tipo_sesion) and fecha.month < 3 else periodo


def leer_detalle(sesion: requests.Session, acta_id: int, numero: int, fecha: date, sesion_del_dia: Sesion) -> Votacion:
    pagina = pedir(sesion, f"/votaciones/detalleActa/{acta_id}", CACHE_SENADO / "actas" / f"{acta_id}.html",
                   es_anio_cerrado(fecha))
    cabecera = pagina[pagina.find("Acta Nro"):pagina.find('id="tabla"')]
    if not cabecera:
        raise ValueError(f"acta {acta_id}: la página no tiene el formato esperado")

    def texto(patron: str) -> str | None:
        encontrado = re.search(patron, cabecera, re.S | re.I)
        return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", encontrado.group(1))).split()) if encontrado else None

    titulo = texto(r"Acta Nro:\s*\d+\s*</p>\s*<p[^>]*>(.*?)</p>") or ""
    hora = re.search(r"<span[^>]*>\s*\d{2}/\d{2}/\d{4}\s*-\s*(\d{1,2}):(\d{2})", cabecera, re.I)
    mayoria = texto(r"<span[^>]*>\s*\d{2}/\d{2}/\d{4}[^<]*</span>.*?<span[^>]*>(.*?)</span>")
    resultado = texto(r"2\.7em[^>]*>(.*?)</p>")
    totales = {
        clave(nombre): int(cantidad)
        for cantidad, nombre in re.findall(r"<h3[^>]*>\s*(\d+)\s*</h3>\s*<h4[^>]*>\s*([^<]+?)\s*</h4>", cabecera)
    }

    votos = []
    for celdas, _ in leer_filas(pagina, "tabla"):
        if len(celdas) != 5 or clave(celdas[1]) == "senador" or es_banca_vacante(celdas[1]):
            continue
        _, nombre, bloque, provincia, voto = celdas
        votos.append((nombre, traducir_voto(acta_id, voto), bloque or None, provincia or None))
    revisar_repetidos(acta_id, [nombre for nombre, *_ in votos])

    return Votacion(
        acta_id=acta_id,
        periodo=periodo_parlamentario(fecha, sesion_del_dia.tipo),
        reunion=sesion_del_dia.reunion,
        tipo_sesion=sesion_del_dia.tipo,
        numero=numero,
        fecha_hora=datetime(fecha.year, fecha.month, fecha.day, *(map(int, hora.groups()) if hora else (0, 0)),
                            tzinfo=ZONA_AR),
        titulo=titulo,
        resultado=RESULTADOS.get(clave(resultado or "")),
        tipo_mayoria=mayoria,
        base_mayoria=None,  # el Senado lo publica en un solo texto: 'DOS TERCIOS DE MIEMBROS PRESENTES'
        presidente=None,  # el Senado no lo publica en el acta
        afirmativos=totales.get("afirmativos", 0),
        negativos=totales.get("negativos", 0),
        abstenciones=totales.get("abstenciones", 0),
        ausentes=totales.get("ausentes", 0),
        votos=votos,
    )


def votaciones_del_anio(sesion: requests.Session, anio: int) -> list[Votacion]:
    actas = leer_actas(sesion, anio)
    por_fecha: dict[date, list[Sesion]] = {}
    for s in leer_sesiones(sesion, anio):
        por_fecha.setdefault(s.fecha, []).append(s)
    sin_sesion = sorted({fecha for _, _, fecha in actas} - por_fecha.keys())
    if sin_sesion:
        raise ValueError(f"{anio}: actas de días sin sesión en la lista oficial: {sin_sesion}")

    print(f"{anio}: bajando {len(actas)} actas...", flush=True)
    votaciones = []
    for i, (acta_id, numero, fecha) in enumerate(actas, 1):
        votaciones.append(leer_detalle(sesion, acta_id, numero, fecha, elegir_sesion(por_fecha[fecha])))
        if i % 50 == 0:
            print(f"  {i}/{len(actas)}", flush=True)
    return votaciones


def main() -> None:
    args = leer_argumentos(__doc__)
    with requests.Session() as sesion:
        try:
            cargar_anios(args, Progreso(PROGRESO), "senado", FUENTE, lambda anio: votaciones_del_anio(sesion, anio))
        except CorteDelSitio as corte:
            sys.exit(
                f"El Senado cortó el acceso por seguridad (en {corte}). Lo bajado quedó en la caché y los años"
                " terminados, guardados: esperá un rato (o probá más tarde) y volvé a correr el mismo comando."
            )


if __name__ == "__main__":
    main()
