"""Lo que comparten las cargas de votaciones nominales de Diputados y del Senado: normalizar nombres, anotar los años
ya guardados y guardar un año entero en Supabase (tablas de supabase/migrations/0001_votaciones.sql)."""

import argparse
import json
import os
import re
import unicodedata
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import psycopg

from resumenes import refrescar_resumenes

ZONA_AR = ZoneInfo("America/Argentina/Buenos_Aires")
CACHE = Path(__file__).parent / ".cache"
USER_AGENT = {"User-Agent": "cule-ar-cargador"}
VACANTES = ("no incorporado", "pendiente de incorporacion", "legislador a designar")
# Voto como lo publican las cámaras (pasado por clave()) -> valor de tipo_voto en la base.
VOTOS = {
    "afirmativo": "afirmativo",
    "negativo": "negativo",
    "abstencion": "abstencion",
    "ausente": "ausente",
    "presidente": "presidente",
    "sin votar": "sin_votar",
}


@dataclass(frozen=True)
class Fuente:
    codigo: str
    nombre: str
    organismo: str
    url: str


@dataclass
class Votacion:
    """Una votación nominal lista para guardar. votos: (nombre, voto ya traducido a tipo_voto, bloque, distrito)."""
    acta_id: int
    periodo: int
    reunion: int
    tipo_sesion: str | None
    numero: int
    fecha_hora: datetime
    titulo: str
    resultado: str | None
    tipo_mayoria: str | None
    base_mayoria: str | None
    presidente: str | None
    afirmativos: int
    negativos: int
    abstenciones: int
    ausentes: int
    votos: list[tuple[str, str, str | None, str | None]] = field(default_factory=list)


def clave(texto: str) -> str:
    """Minúsculas, sin tildes ni signos, espacios simples. Une 'Pérez, Juan' con 'PEREZ, JUAN'."""
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return " ".join(re.sub(r"[^a-z ]", " ", sin_tildes.lower()).split())


def es_banca_vacante(nombre: str) -> bool:
    """Bancas sin legislador: ',', 'DIP, PENDIENTE DE INCORPORACION', '. NO INCORPORADO, Legislador 1' o
    'LEGISLADOR, A DESIGNAR' (este último aparece varias veces en la misma acta, una por banca)."""
    nombre_clave = clave(nombre)
    return not nombre_clave or any(marca in nombre_clave for marca in VACANTES)


def traducir_voto(acta_id: int, voto: str) -> str:
    traducido = VOTOS.get(clave(voto))
    if traducido is None:
        raise ValueError(f"acta {acta_id}: voto que no conozco {voto!r}")
    return traducido


def revisar_repetidos(acta_id: int, nombres: list[str]) -> None:
    repetidos = [n for n, cant in Counter(clave(n) for n in nombres).items() if cant > 1]
    if repetidos:
        raise ValueError(f"acta {acta_id}: nombres repetidos {repetidos} (¿otra forma de banca vacante?)")


def es_anio_cerrado(fecha: date) -> bool:
    """Las actas de años cerrados ya no cambian: se pueden guardar en la caché."""
    return fecha.year < date.today().year


def resumir(anio: int, votaciones: list[Votacion]) -> str:
    votos = sum(len(v.votos) for v in votaciones)
    bloques = {bloque for v in votaciones for _, _, bloque, _ in v.votos}
    sin_votos = [v.acta_id for v in votaciones if not v.votos]
    texto = f"{anio}: {len(votaciones)} votaciones, {votos} votos, {len(bloques)} bloques"
    return texto + (f" (actas sin votos por legislador: {sin_votos})" if sin_votos else "")


class Progreso:
    """Años ya guardados en la base, con fecha y totales: una corrida cortada sigue desde el año que faltaba.
    El año en curso nunca cuenta como hecho: siempre suma votaciones nuevas."""

    def __init__(self, archivo: Path) -> None:
        self.archivo = archivo
        self.anios: dict[str, dict] = json.loads(archivo.read_text(encoding="utf-8")) if archivo.exists() else {}

    def hechos(self) -> set[int]:
        hoy = date.today().year
        return {int(a) for a in self.anios if int(a) < hoy}

    def guardado_el(self, anio: int) -> str:
        return self.anios[str(anio)]["guardado"]

    def anotar(self, anio: int, resumen: str) -> None:
        self.anios[str(anio)] = {"guardado": datetime.now(ZONA_AR).isoformat(timespec="seconds"), "resumen": resumen}
        self.archivo.parent.mkdir(parents=True, exist_ok=True)
        self.archivo.write_text(json.dumps(self.anios, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8")


def guardar(conexion: psycopg.Connection, camara: str, fuente: Fuente, votaciones: list[Votacion]) -> int:
    """Guarda un año en una sola transacción: si se corta, ese año queda como estaba.
    Los votos de cada acta se reemplazan enteros, y los legisladores de la cámara que quedan sin votos se borran
    (nombres viejos de otras fuentes). Devuelve cuántos legisladores se borraron."""
    with conexion.cursor() as cur:
        # El pooler de Supabase corta las consultas largas; un año entero de votos puede tardar más.
        cur.execute("set local statement_timeout = '15min'")
        fuente_id = cur.execute(
            """
            insert into fuente (codigo, nombre, organismo, url, es_oficial)
            values (%s, %s, %s, %s, true)
            on conflict (codigo) do update set descargado_en = now()
            returning id
            """,
            (fuente.codigo, fuente.nombre, fuente.organismo, fuente.url),
        ).fetchone()[0]

        # Una reunión puede pasar la medianoche o seguir otro día: su fecha es la de su primera votación.
        # Si la fuente no dice el tipo de sesión, se conserva el que ya hubiera.
        sesiones: dict[tuple[int, int], tuple[date, str | None]] = {}
        for v in sorted(votaciones, key=lambda v: v.fecha_hora, reverse=True):
            sesiones[(v.periodo, v.reunion)] = (v.fecha_hora.date(), v.tipo_sesion)
        cur.executemany(
            """
            insert into sesion (camara, periodo, reunion, tipo_sesion, fecha, fuente_id)
            values (%s, %s, %s, %s, %s, %s)
            on conflict (camara, periodo, reunion) do update set
              fecha = excluded.fecha, fuente_id = excluded.fuente_id,
              tipo_sesion = coalesce(excluded.tipo_sesion, sesion.tipo_sesion)
            """,
            [(camara, p, r, tipo, f, fuente_id) for (p, r), (f, tipo) in sesiones.items()],
        )
        sesion_ids = {
            (p, r): i
            for i, p, r in cur.execute("select id, periodo, reunion from sesion where camara = %s", (camara,))
        }

        nombres = {clave(n): n for v in votaciones for n, *_ in v.votos}
        cur.executemany(
            """
            insert into legislador (camara, nombre, nombre_clave) values (%s, %s, %s)
            on conflict (camara, nombre_clave) do nothing
            """,
            [(camara, n, c) for c, n in nombres.items()],
        )
        legislador_ids = dict(
            cur.execute("select nombre_clave, id from legislador where camara = %s", (camara,)).fetchall()
        )

        cur.executemany(
            """
            insert into votacion (camara, acta_id, sesion_id, numero, fecha_hora, titulo, resultado,
                                  tipo_mayoria, base_mayoria, presidente,
                                  afirmativos, negativos, abstenciones, ausentes, fuente_id)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (camara, acta_id) do update set
              sesion_id = excluded.sesion_id, numero = excluded.numero, fecha_hora = excluded.fecha_hora,
              titulo = excluded.titulo, resultado = excluded.resultado,
              tipo_mayoria = excluded.tipo_mayoria, base_mayoria = excluded.base_mayoria,
              presidente = excluded.presidente,
              afirmativos = excluded.afirmativos, negativos = excluded.negativos,
              abstenciones = excluded.abstenciones, ausentes = excluded.ausentes,
              fuente_id = excluded.fuente_id
            """,
            [
                (camara, v.acta_id, sesion_ids[(v.periodo, v.reunion)], v.numero, v.fecha_hora, v.titulo,
                 v.resultado, v.tipo_mayoria, v.base_mayoria, v.presidente,
                 v.afirmativos, v.negativos, v.abstenciones, v.ausentes, fuente_id)
                for v in votaciones
            ],
        )
        votacion_ids = dict(
            cur.execute(
                "select acta_id, id from votacion where camara = %s and acta_id = any(%s)",
                (camara, [v.acta_id for v in votaciones]),
            ).fetchall()
        )

        cur.execute("delete from voto where votacion_id = any(%s)", (list(votacion_ids.values()),))
        with cur.copy("copy voto (votacion_id, legislador_id, voto, bloque, distrito) from stdin") as copia:
            for v in votaciones:
                for nombre, voto, bloque, distrito in v.votos:
                    copia.write_row((votacion_ids[v.acta_id], legislador_ids[clave(nombre)], voto, bloque, distrito))

        borrados = cur.execute(
            """
            delete from legislador l
             where camara = %s and not exists (select 1 from voto v where v.legislador_id = l.id)
            """,
            (camara,),
        ).rowcount
    conexion.commit()
    return borrados


def leer_argumentos(descripcion: str) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=descripcion, formatter_class=argparse.RawDescriptionHelpFormatter)
    anios = parser.add_mutually_exclusive_group()
    anios.add_argument("--anios", type=int, nargs="+", help="años a cargar (por defecto, el año en curso)")
    anios.add_argument("--desde", type=int, help="cargar desde ese año hasta hoy")
    parser.add_argument("--sin-guardar", action="store_true", help="solo bajar y mostrar el resumen")
    parser.add_argument("--rehacer", action="store_true", help="volver a cargar también los años ya terminados")
    return parser.parse_args()


def cargar_anios(
    args: argparse.Namespace,
    progreso: Progreso,
    camara: str,
    fuente: Fuente,
    votaciones_del_anio: Callable[[int], list[Votacion]],
    al_terminar: Callable[[psycopg.Connection], str] | None = None,
) -> None:
    """Baja y guarda año por año, cada uno en su propia transacción, salteando los años cerrados ya guardados."""
    hoy = date.today().year
    pedidos = set(range(args.desde, hoy + 1)) if args.desde else set(args.anios or [hoy])
    hechos = set() if args.rehacer or args.sin_guardar else progreso.hechos()
    for anio in sorted(pedidos & hechos):
        print(f"{anio}: ya estaba guardado el {progreso.guardado_el(anio)}, lo salteo (--rehacer para cargarlo igual)")

    conexion = None if args.sin_guardar else psycopg.connect(os.environ["DATABASE_URL"])
    guardados = 0
    try:
        for anio in sorted(pedidos - hechos):
            votaciones = votaciones_del_anio(anio)
            resumen = resumir(anio, votaciones)
            if conexion is None:
                print(f"  {resumen}", flush=True)
                continue
            borrados = guardar(conexion, camara, fuente, votaciones) if votaciones else 0
            progreso.anotar(anio, resumen)
            guardados += 1
            print(f"  guardado: {resumen}. Legisladores sin votos borrados: {borrados}", flush=True)
        if conexion is not None and al_terminar is not None:
            print(al_terminar(conexion))
        if conexion is not None and guardados > 0:
            refrescar_resumenes(conexion)
    finally:
        if conexion is not None:
            conexion.close()
