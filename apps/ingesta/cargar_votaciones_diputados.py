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

import argparse
import json
import os
import re
import time
import unicodedata
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo

import psycopg
import requests

ZONA_AR = ZoneInfo("America/Argentina/Buenos_Aires")
SITIO = "https://votaciones.hcdn.gob.ar"
CACHE = Path(__file__).parent / ".cache" / "hcdn_actas"
# Años ya guardados en la base, con fecha y totales: una corrida cortada sigue desde el año que faltaba.
PROGRESO = Path(__file__).parent / ".cache" / "votaciones_diputados_progreso.json"
USER_AGENT = {"User-Agent": "cule-ar-cargador"}
# Pocos pedidos a la vez y una pausa entre cada uno, para no cargar el sitio de la Cámara.
PEDIDOS_EN_PARALELO = 3
PAUSA_SEGUNDOS = 0.3

FUENTE = (
    "hcdn_consulta_votaciones",
    "HCDN · Consulta de Votaciones (actas nominales)",
    "HCDN",
    SITIO,
    True,
)

# Códigos de resultado del índice (los mismos que usa el sitio). El empate queda sin resultado.
RESULTADOS = {0: "afirmativo", 1: "negativo"}
VACANTES = ("no incorporado", "pendiente de incorporacion", "legislador a designar")
VOTOS = {
    "AFIRMATIVO": "afirmativo",
    "NEGATIVO": "negativo",
    "ABSTENCION": "abstencion",
    "AUSENTE": "ausente",
    "PRESIDENTE": "presidente",
    "SIN VOTAR": "sin_votar",
}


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


def clave(texto: str) -> str:
    """Minúsculas, sin tildes ni signos, espacios simples. Une 'Pérez, Juan' con 'PEREZ, JUAN'."""
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return " ".join(re.sub(r"[^a-z ]", " ", sin_tildes.lower()).split())


def es_banca_vacante(nombre: str) -> bool:
    """Bancas sin diputado: ',', 'DIP, PENDIENTE DE INCORPORACION', '. NO INCORPORADO, Legislador 1' o
    'LEGISLADOR, A DESIGNAR' (este último aparece varias veces en la misma acta, una por banca)."""
    nombre_clave = clave(nombre)
    return not nombre_clave or any(marca in nombre_clave for marca in VACANTES)


def bajar(sesion: requests.Session, ruta: str) -> requests.Response:
    respuesta = sesion.get(f"{SITIO}{ruta}", timeout=60, headers=USER_AGENT)
    respuesta.raise_for_status()
    return respuesta


def leer_indice(sesion: requests.Session, anios: set[int]) -> list[Acta]:
    actas = []
    for a in bajar(sesion, "/datos/listado.json").json()["actas"]:
        fecha_hora = datetime.fromisoformat(a["fecha"]).replace(tzinfo=ZONA_AR)
        # Las votaciones "Por Signos" no tienen el voto de cada diputado.
        if a["tipo"] != "Votación Nominal" or fecha_hora.year not in anios:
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


def leer_detalle(sesion: requests.Session, acta: Acta) -> DetalleActa:
    archivo = CACHE / f"{acta.acta_id}.html"
    if archivo.exists():
        html = archivo.read_text(encoding="utf-8")
    else:
        time.sleep(PAUSA_SEGUNDOS)
        html = bajar(sesion, f"/votacion/{acta.acta_id}").text
        if acta.fecha_hora.year < date.today().year:
            CACHE.mkdir(parents=True, exist_ok=True)
            archivo.write_text(html, encoding="utf-8")
    detalle = DetalleActa()
    detalle.feed(html)
    desconocidos = {voto for _, voto, _, _ in detalle.votos} - VOTOS.keys()
    if desconocidos:
        raise ValueError(f"acta {acta.acta_id}: votos que no conozco {desconocidos}")
    repetidos = [n for n, cant in Counter(clave(n) for n, *_ in detalle.votos).items() if cant > 1]
    if repetidos:
        raise ValueError(f"acta {acta.acta_id}: nombres repetidos {repetidos} (¿otra forma de banca vacante?)")
    return detalle


def resumir(anio: int, detalles: dict[int, tuple[Acta, DetalleActa]]) -> str:
    votos = sum(len(d.votos) for _, d in detalles.values())
    bloques = {b for _, d in detalles.values() for _, _, b, _ in d.votos}
    sin_votos = [acta.acta_id for acta, d in detalles.values() if not d.votos]
    texto = f"{anio}: {len(detalles)} votaciones, {votos} votos, {len(bloques)} bloques"
    return texto + (f" (actas sin votos por diputado: {sin_votos})" if sin_votos else "")


def leer_progreso() -> dict[str, dict]:
    return json.loads(PROGRESO.read_text(encoding="utf-8")) if PROGRESO.exists() else {}


def anotar_progreso(progreso: dict[str, dict], anio: int, resumen: str) -> None:
    progreso[str(anio)] = {"guardado": datetime.now(ZONA_AR).isoformat(timespec="seconds"), "resumen": resumen}
    PROGRESO.parent.mkdir(parents=True, exist_ok=True)
    PROGRESO.write_text(json.dumps(progreso, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8")


def guardar(conexion: psycopg.Connection, detalles: dict[int, tuple[Acta, DetalleActa]]) -> int:
    """Guarda un año en una sola transacción: si se corta, ese año queda como estaba."""
    with conexion.cursor() as cur:
        # El pooler de Supabase corta las consultas largas; un año entero de votos puede tardar más.
        cur.execute("set local statement_timeout = '15min'")
        fuente_id = cur.execute(
            """
            insert into fuente (codigo, nombre, organismo, url, es_oficial)
            values (%s, %s, %s, %s, %s)
            on conflict (codigo) do update set descargado_en = now()
            returning id
            """,
            FUENTE,
        ).fetchone()[0]

        # Una reunión puede pasar la medianoche: la fecha de la sesión es la de su primera votación.
        # El tipo de período y de sesión no está en esta fuente: se conserva el que ya hubiera.
        primeras = {}
        for acta, _ in sorted(detalles.values(), key=lambda par: par[0].fecha_hora, reverse=True):
            primeras[(acta.periodo, acta.reunion)] = acta.fecha_hora.date()
        cur.executemany(
            """
            insert into sesion (camara, periodo, reunion, fecha, fuente_id)
            values ('diputados', %s, %s, %s, %s)
            on conflict (camara, periodo, reunion) do update set fecha = excluded.fecha, fuente_id = excluded.fuente_id
            """,
            [(p, r, f, fuente_id) for (p, r), f in primeras.items()],
        )
        sesion_ids = {
            (p, r): i for i, p, r in cur.execute("select id, periodo, reunion from sesion where camara = 'diputados'")
        }

        nombres = {clave(n): n for _, d in detalles.values() for n, *_ in d.votos}
        cur.executemany(
            """
            insert into legislador (camara, nombre, nombre_clave) values ('diputados', %s, %s)
            on conflict (camara, nombre_clave) do nothing
            """,
            [(n, c) for c, n in nombres.items()],
        )
        legislador_ids = dict(cur.execute("select nombre_clave, id from legislador where camara = 'diputados'"))

        filas = []
        for acta, d in detalles.values():
            tipo_mayoria, _, base_mayoria = (d.mayoria or "").partition(" - ")
            filas.append(
                (acta.acta_id, sesion_ids[(acta.periodo, acta.reunion)], acta.numero, acta.fecha_hora, acta.titulo,
                 acta.resultado, tipo_mayoria or None, base_mayoria or None, d.presidente,
                 d.totales["AFIRMATIVOS"], d.totales["NEGATIVOS"], d.totales["ABSTENCIONES"], d.totales["AUSENTES"],
                 fuente_id)
            )
        cur.executemany(
            """
            insert into votacion (camara, acta_id, sesion_id, numero, fecha_hora, titulo, resultado,
                                  tipo_mayoria, base_mayoria, presidente,
                                  afirmativos, negativos, abstenciones, ausentes, fuente_id)
            values ('diputados', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (camara, acta_id) do update set
              sesion_id = excluded.sesion_id, numero = excluded.numero, fecha_hora = excluded.fecha_hora,
              titulo = excluded.titulo, resultado = excluded.resultado,
              tipo_mayoria = excluded.tipo_mayoria, base_mayoria = excluded.base_mayoria,
              presidente = excluded.presidente,
              afirmativos = excluded.afirmativos, negativos = excluded.negativos,
              abstenciones = excluded.abstenciones, ausentes = excluded.ausentes,
              fuente_id = excluded.fuente_id
            """,
            filas,
        )
        votacion_ids = dict(
            cur.execute(
                "select acta_id, id from votacion where camara = 'diputados' and acta_id = any(%s)",
                (list(detalles),),
            ).fetchall()
        )

        # Los votos de cada acta se reemplazan enteros: así no quedan los de nombres viejos de otras fuentes.
        cur.execute("delete from voto where votacion_id = any(%s)", (list(votacion_ids.values()),))
        with cur.copy("copy voto (votacion_id, legislador_id, voto, bloque, distrito) from stdin") as copia:
            for acta, d in detalles.values():
                for nombre, voto, bloque, provincia in d.votos:
                    copia.write_row(
                        (votacion_ids[acta.acta_id], legislador_ids[clave(nombre)], VOTOS[voto],
                         bloque or None, provincia or None)
                    )

        borrados = cur.execute(
            """
            delete from legislador l
             where camara = 'diputados' and not exists (select 1 from voto v where v.legislador_id = l.id)
            """
        ).rowcount
    conexion.commit()
    return borrados


def contar_de_otras_fuentes(conexion: psycopg.Connection) -> int:
    """Votaciones que esta fuente no trae (no están en su índice): quedan con su fuente anterior."""
    return conexion.execute(
        """
        select count(*) from votacion v join fuente f on f.id = v.fuente_id
         where v.camara = 'diputados' and f.codigo <> %s
        """,
        (FUENTE[0],),
    ).fetchone()[0]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    anios = parser.add_mutually_exclusive_group()
    anios.add_argument("--anios", type=int, nargs="+", help="años a cargar (por defecto, el año en curso)")
    anios.add_argument("--desde", type=int, help="cargar desde ese año hasta hoy")
    parser.add_argument("--sin-guardar", action="store_true", help="solo bajar y mostrar el resumen")
    parser.add_argument("--rehacer", action="store_true", help="volver a cargar también los años ya terminados")
    args = parser.parse_args()

    hoy = date.today().year
    pedidos = set(range(args.desde, hoy + 1)) if args.desde else set(args.anios or [hoy])
    progreso = leer_progreso()
    # El año en curso siempre se vuelve a cargar: suma votaciones nuevas.
    hechos = {int(a) for a in progreso if int(a) < hoy} if not (args.rehacer or args.sin_guardar) else set()
    for anio in sorted(pedidos & hechos):
        print(f"{anio}: ya estaba guardado el {progreso[str(anio)]['guardado']}, lo salteo (--rehacer para cargarlo igual)")

    with requests.Session() as sesion:
        actas = leer_indice(sesion, pedidos - hechos)
        conexion = None if args.sin_guardar else psycopg.connect(os.environ["DATABASE_URL"])
        try:
            for anio in sorted(pedidos - hechos):
                del_anio = [acta for acta in actas if acta.fecha_hora.year == anio]
                print(f"{anio}: bajando {len(del_anio)} actas...", flush=True)
                with ThreadPoolExecutor(PEDIDOS_EN_PARALELO) as hilos:
                    leidos = hilos.map(lambda acta: (acta, leer_detalle(sesion, acta)), del_anio)
                    detalles = {acta.acta_id: (acta, detalle) for acta, detalle in leidos}
                resumen = resumir(anio, detalles)
                if conexion is None:
                    print(f"  {resumen}")
                    continue
                borrados = guardar(conexion, detalles)
                anotar_progreso(progreso, anio, resumen)
                print(f"  guardado: {resumen}. Diputados sin votos borrados: {borrados}", flush=True)
            if conexion is not None:
                print(f"Votaciones de Diputados que siguen con otra fuente: {contar_de_otras_fuentes(conexion)}")
        finally:
            if conexion is not None:
                conexion.close()


if __name__ == "__main__":
    main()
