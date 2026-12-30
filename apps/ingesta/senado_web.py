"""Pedidos al sitio del Senado (www.senado.gob.ar), que no tiene API: lo comparten las cargas que leen sus páginas.

El sitio corta el acceso por seguridad si recibe muchos pedidos seguidos: responde 200 con una página propia que dice
"No pudimos procesar su solicitud", o directamente corta la conexión o responde 403/429/5xx. Por eso se pide de a uno,
con pausa, y si igual lo corta se espera y se reintenta como un cliente nuevo (sin cookies ni conexiones viejas).
Cada carga puede cambiar la pausa, la espera y los reintentos (None = sin límite) asignando estas variables antes de
pedir.
"""

import re
import time
from datetime import date, datetime
from html.parser import HTMLParser
from pathlib import Path

import requests

from votaciones_comun import USER_AGENT

SITIO = "https://www.senado.gob.ar"
# De a un pedido y con pausa: el sitio corta el acceso si recibe muchos seguidos.
PAUSA_SEGUNDOS = 2
# Si igual lo corta, espera y reintenta unas veces antes de rendirse.
ESPERA_TRAS_CORTE_MINUTOS = 60
REINTENTOS_TRAS_CORTE: int | None = 4
ESTADOS_DE_CORTE = {403, 429, 500, 502, 503, 504}
# Cuántas veces se arrancó con un cliente limpio después de un corte. Lo que depende de algo guardado en la sesión del
# sitio (como la búsqueda de proyectos, que recuerda los filtros) lo mira para saber que tiene que rehacerlo.
reinicios = 0
AVISO_DE_CORTE = "No pudimos procesar su solicitud"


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


def leer_filas(pagina: str, id_tabla: str) -> list[tuple[list[str], list[str]]]:
    filas = Filas(id_tabla)
    filas.feed(pagina)
    return [(celdas, links) for celdas, links in filas.filas if celdas and any(celdas)]


def pedir(
    sesion: requests.Session, ruta: str, archivo: Path | None, guardar_en_cache: bool, datos: dict | None = None
) -> str:
    """Baja una página (POST si hay datos de formulario) o la lee de la caché. Sin archivo, no usa caché."""
    if archivo is not None and archivo.exists():
        return archivo.read_text(encoding="utf-8")
    cortes, primer_corte = 0, None
    while True:
        time.sleep(PAUSA_SEGUNDOS)
        try:
            if datos is None:
                respuesta = sesion.get(f"{SITIO}{ruta}", timeout=60, headers=USER_AGENT)
            else:
                respuesta = sesion.post(f"{SITIO}{ruta}", data=datos, timeout=120, headers=USER_AGENT)
        except (requests.ConnectionError, requests.Timeout) as error:
            motivo = f"cortó la conexión ({type(error).__name__})"
        else:
            if respuesta.status_code in ESTADOS_DE_CORTE:
                motivo = f"respondió {respuesta.status_code}"
            elif AVISO_DE_CORTE in respuesta.text:  # el corte por seguridad llega con estado 200 y una página propia
                motivo = "mostró la página de bloqueo"
            else:
                respuesta.raise_for_status()
                break
        cortes += 1
        primer_corte = primer_corte or datetime.now()
        if REINTENTOS_TRAS_CORTE is not None and cortes > REINTENTOS_TRAS_CORTE:
            raise CorteDelSitio(ruta)
        print(f"  {datetime.now():%d/%m %H:%M} el Senado {motivo}; espero {ESPERA_TRAS_CORTE_MINUTOS} minutos y"
              f" reintento (intento {cortes})", flush=True)
        time.sleep(ESPERA_TRAS_CORTE_MINUTOS * 60)
        reiniciar(sesion)
    if primer_corte:
        minutos = round((datetime.now() - primer_corte).total_seconds() / 60)
        print(f"  {datetime.now():%d/%m %H:%M} el Senado volvió a responder, {minutos} minutos después del corte",
              flush=True)
    if archivo is not None and guardar_en_cache:
        archivo.parent.mkdir(parents=True, exist_ok=True)
        archivo.write_text(respuesta.text, encoding="utf-8")
    return respuesta.text


def reiniciar(sesion: requests.Session) -> None:
    """Vuelve a empezar como un cliente nuevo: sin las cookies que dejó el sitio (las del firewall incluidas) y con
    conexiones nuevas."""
    global reinicios
    sesion.cookies.clear()
    sesion.close()  # cierra las conexiones abiertas; el próximo pedido abre otras
    reinicios += 1


def leer_fecha(texto: str) -> date | None:
    """La fecha 'dd/mm/aaaa' o 'dd-mm-aaaa' de una celda (que a veces trae antes 'aaaammdd' para ordenar)."""
    encontrada = re.search(r"(\d{2})[/-](\d{2})[/-](\d{4})", texto)
    return date(int(encontrada[3]), int(encontrada[2]), int(encontrada[1])) if encontrada else None
