"""Carga las votaciones nominales de la Cámara de Diputados en Supabase, con el bloque de cada diputado al votar.

Fuente (oficial): Consulta de Votaciones de la HCDN, votaciones.hcdn.gob.ar.
  - Índice de todas las actas (1993 en adelante): datos/listado.json. Trae id, fecha y hora, período, reunión y número.
  - Cada acta: /votacion/{id}. Trae presidente, resultado, mayoría, totales y, por diputado, bloque, provincia y voto.
El id del acta es el mismo que usaban el portal de datos abiertos de la HCDN y ArgentinaDatos: al recargar, cada acta
se pisa con los datos de esta fuente y sus votos se reemplazan. Así todos los nombres salen de un solo lugar y quedan
unificados; los diputados que quedan sin votos (los nombres viejos de otras fuentes) se borran al final.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.
Las actas de años cerrados no cambian: se guardan en apps/ingesta/.cache/hcdn_actas para no volver a bajarlas.

Uso:
  python apps/ingesta/cargar_votaciones_diputados.py                    # año en curso
  python apps/ingesta/cargar_votaciones_diputados.py --anios 2024 2025  # esos años
  python apps/ingesta/cargar_votaciones_diputados.py --desde 1993       # todo el índice, de 1993 a hoy
  python apps/ingesta/cargar_votaciones_diputados.py --desde 2011 --sin-guardar  # solo baja y muestra el resumen
  python apps/ingesta/cargar_votaciones_diputados.py --desde 1993 --rehacer      # vuelve a cargar años ya terminados

Guarda año por año, cada uno en su propia transacción, y anota los terminados en
apps/ingesta/.cache/votaciones_diputados_progreso.json. Si se corta, la próxima corrida saltea los años cerrados que
ya estaban guardados y sigue con el resto. El año en curso se vuelve a cargar siempre.

Requiere la variable DATABASE_URL (cadena de conexión de Postgres de Supabase, usuario postgres).
"""

import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from functools import cache
from html.parser import HTMLParser

import psycopg
import requests

from votaciones_comun import (
    CACHE,
    USER_AGENT,
    ZONA_AR,
    Fuente,
    Progreso,
    Votacion,
    cargar_anios,
    es_anio_cerrado,
    es_banca_vacante,
    leer_argumentos,
    revisar_repetidos,
    traducir_voto,
)

SITIO = "https://votaciones.hcdn.gob.ar"
CACHE_ACTAS = CACHE / "hcdn_actas"
PROGRESO = CACHE / "votaciones_diputados_progreso.json"
# Pocos pedidos a la vez y una pausa entre cada uno, para no cargar el sitio de la Cámara.
PEDIDOS_EN_PARALELO = 3
PAUSA_SEGUNDOS = 0.3

FUENTE = Fuente("hcdn_consulta_votaciones", "HCDN · Consulta de Votaciones (actas nominales)", "HCDN", SITIO)

# Códigos de resultado del índice (los mismos que usa el sitio). El empate queda sin resultado.
RESULTADOS = {0: "afirmativo", 1: "negativo"}


@dataclass
class Acta:
    """Lo que dice el índice de cada acta."""
    acta_id: int
    periodo: int
    reunion: int
    numero: int
    fecha_hora: datetime
    titulo: str
    resultado: str | None


class DetalleActa(HTMLParser):
    """Lee la página de un acta: cabecera (presidente, mayoría, totales) y la tabla de votos por diputado."""

    def __init__(self) -> None:
        super().__init__()
        self.presidente: str | None = None
        self.mayoria: str | None = None
        self.totales: dict[str, int] = {}
        self.votos: list[tuple[str, str, str, str]] = []  # (nombre, voto, bloque, provincia)
        self._clase: str | None = None  # parte de la cabecera que se está leyendo
        self._num: int | None = None
        self._en_tabla = False
        self._celdas: list[str] | None = None
        self._texto: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        clase = dict(attrs).get("class") or ""
        if tag == "p" and clase in ("presidida", "mayoria"):
            self._clase, self._texto = clase, []
        elif tag == "span" and clase == "num":
            self._clase, self._texto = "num", []
        elif tag == "span" and clase == "nombre" and self._num is not None:
            self._clase, self._texto = "total", []
        elif tag == "table" and dict(attrs).get("id") == "tabla-votos":
            self._en_tabla = True
        elif self._en_tabla and tag == "tr":
            self._celdas = []
        elif self._celdas is not None and tag in ("th", "td"):
            self._texto = []

    def handle_endtag(self, tag: str) -> None:
        texto = " ".join("".join(self._texto).split())
        if tag == "p" and self._clase in ("presidida", "mayoria"):
            if self._clase == "presidida":
                self.presidente = texto.removeprefix("Presidida por").strip() or None
            else:
                self.mayoria = texto or None
            self._clase = None
        elif tag == "span" and self._clase == "num":
            self._num, self._clase = int(texto), None
        elif tag == "span" and self._clase == "total":
            self.totales[texto] = self._num
            self._num, self._clase = None, None
        elif tag == "table":
            self._en_tabla = False
        elif self._celdas is not None and tag in ("th", "td"):
            self._celdas.append(texto)
        elif self._celdas is not None and tag == "tr":
            # Foto, diputado, bloque, provincia, voto. La fila de títulos no tiene <td> con datos.
            # Las bancas vacantes se descartan: su "voto" es, por ejemplo, 'PENDIENTE DE INCORPORACIÓN'.
            if len(self._celdas) == 5 and self._celdas[1] != "DIPUTADO" and not es_banca_vacante(self._celdas[1]):
                _, nombre, bloque, provincia, voto = self._celdas
                self.votos.append((nombre, voto, bloque, provincia))
            self._celdas = None

    def handle_data(self, data: str) -> None:
        self._texto.append(data)



def bajar(sesion: requests.Session, ruta: str) -> requests.Response:
    respuesta = sesion.get(f"{SITIO}{ruta}", timeout=60, headers=USER_AGENT)
    respuesta.raise_for_status()
    return respuesta


@cache
def leer_indice(sesion: requests.Session) -> list[Acta]:
    """Todas las votaciones nominales del índice (se baja una sola vez por corrida)."""
    actas = []
    for a in bajar(sesion, "/datos/listado.json").json()["actas"]:
        fecha_hora = datetime.fromisoformat(a["fecha"]).replace(tzinfo=ZONA_AR)
        # Las votaciones "Por Signos" no tienen el voto de cada diputado.
        if a["tipo"] != "Votación Nominal":
            continue
        actas.append(
            Acta(
                acta_id=a["id"],
                periodo=a["periodo"],
                reunion=a["reunion"],
                numero=a["numero"],
                fecha_hora=fecha_hora,
                titulo=a["titulo"],
                resultado=RESULTADOS.get(a["resultado"]),
            )
        )
    return actas


def leer_detalle(sesion: requests.Session, acta: Acta) -> Votacion:
    archivo = CACHE_ACTAS / f"{acta.acta_id}.html"
    if archivo.exists():
        html = archivo.read_text(encoding="utf-8")
    else:
        time.sleep(PAUSA_SEGUNDOS)
        html = bajar(sesion, f"/votacion/{acta.acta_id}").text
        if es_anio_cerrado(acta.fecha_hora.date()):
            CACHE_ACTAS.mkdir(parents=True, exist_ok=True)
            archivo.write_text(html, encoding="utf-8")
    detalle = DetalleActa()
    detalle.feed(html)
    revisar_repetidos(acta.acta_id, [nombre for nombre, *_ in detalle.votos])
    tipo_mayoria, _, base_mayoria = (detalle.mayoria or "").partition(" - ")
    return Votacion(
        acta_id=acta.acta_id,
        periodo=acta.periodo,
        reunion=acta.reunion,
        tipo_sesion=None,  # esta fuente no lo trae
        numero=acta.numero,
        fecha_hora=acta.fecha_hora,
        titulo=acta.titulo,
        resultado=acta.resultado,
        tipo_mayoria=tipo_mayoria or None,
        base_mayoria=base_mayoria or None,
        presidente=detalle.presidente,
        afirmativos=detalle.totales["AFIRMATIVOS"],
        negativos=detalle.totales["NEGATIVOS"],
        abstenciones=detalle.totales["ABSTENCIONES"],
        ausentes=detalle.totales["AUSENTES"],
        votos=[
            (nombre, traducir_voto(acta.acta_id, voto), bloque or None, provincia or None)
            for nombre, voto, bloque, provincia in detalle.votos
        ],
    )


def contar_de_otras_fuentes(conexion: psycopg.Connection) -> str:
    """Votaciones que esta fuente no trae (no están en su índice): quedan con su fuente anterior."""
    cantidad = conexion.execute(
        """
        select count(*) from votacion v join fuente f on f.id = v.fuente_id
         where v.camara = 'diputados' and f.codigo <> %s
        """,
        (FUENTE.codigo,),
    ).fetchone()[0]
    return f"Votaciones de Diputados que siguen con otra fuente: {cantidad}"


def main() -> None:
    args = leer_argumentos(__doc__)
    with requests.Session() as sesion:

        def votaciones_del_anio(anio: int) -> list[Votacion]:
            actas = [acta for acta in leer_indice(sesion) if acta.fecha_hora.year == anio]
            print(f"{anio}: bajando {len(actas)} actas...", flush=True)
            with ThreadPoolExecutor(PEDIDOS_EN_PARALELO) as hilos:
                return list(hilos.map(lambda acta: leer_detalle(sesion, acta), actas))

        cargar_anios(args, Progreso(PROGRESO), "diputados", FUENTE, votaciones_del_anio, contar_de_otras_fuentes)


if __name__ == "__main__":
    main()
