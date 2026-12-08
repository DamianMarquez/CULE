"""Carga las votaciones nominales de la Cámara de Diputados en Supabase.

Fuentes:
  - HCDN, portal de datos abiertos (oficial): períodos 129 a 137, marzo 2011 a enero 2020.
  - ArgentinaDatos (no oficial): de noviembre 2020 en adelante. Toma los datos de votaciones.hcdn.gob.ar.

Uso:
  python apps/ingesta/cargar_votaciones_diputados.py --historico            # HCDN 2011-2020 + año en curso
  python apps/ingesta/cargar_votaciones_diputados.py --anios 2024 2025 2026  # solo esos años de ArgentinaDatos

Requiere la variable DATABASE_URL (cadena de conexión de Postgres de Supabase, usuario postgres).
"""

import argparse
import csv
import io
import json
import os
import re
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import psycopg
import requests

ZONA_AR = ZoneInfo("America/Argentina/Buenos_Aires")
CACHE = Path(__file__).parent / ".cache"
HCDN_BASE = "https://datos.hcdn.gob.ar/dataset/2e08ab84-09f4-4aac-86b3-9573ca9810db/resource"
ARGENTINADATOS_ACTAS = "https://api.argentinadatos.com/v1/diputados/actas/{anio}"


@dataclass(frozen=True)
class Fuente:
    codigo: str
    nombre: str
    organismo: str
    url: str
    es_oficial: bool


@dataclass
class Votacion:
    acta_id: int
    periodo: int
    reunion: int
    tipo_periodo: str | None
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
    votos: list[tuple[str, str, str | None, str | None]]  # (nombre, voto, bloque, distrito)


HCDN_LOTES = [
    (
        Fuente(
            "hcdn_votaciones_129_136",
            "HCDN · Votaciones nominales períodos 129 a 136",
            "HCDN",
            "https://datos.hcdn.gob.ar/dataset/votaciones_nominales",
            True,
        ),
        f"{HCDN_BASE}/28bdc184-d8e3-4d50-b5b5-e2151f902ac7/download/actas-datos-generales-2.4.csv",
        f"{HCDN_BASE}/262cc543-3186-401b-b35e-dcdb2635976d/download/detalle-actas-datos-generales-2.4.csv",
    ),
    (
        Fuente(
            "hcdn_votaciones_137",
            "HCDN · Votaciones nominales período 137",
            "HCDN",
            "https://datos.hcdn.gob.ar/dataset/votaciones_nominales",
            True,
        ),
        f"{HCDN_BASE}/59c05ba8-ad0a-4d55-803d-20e3fe464d0b/download/actas-cabecera-137-2.0.csv",
        f"{HCDN_BASE}/f86728ed-d4b9-479e-b939-a9841fd6d8d3/download/actas-detalle-137-2.0.csv",
    ),
]

FUENTE_ARGENTINADATOS = Fuente(
    "argentinadatos_diputados_actas",
    "ArgentinaDatos · Actas de Diputados (no oficial, desde votaciones.hcdn.gob.ar)",
    "ArgentinaDatos",
    "https://api.argentinadatos.com/v1/diputados/actas",
    False,
)


def clave(texto: str) -> str:
    """Minúsculas, sin tildes ni signos, espacios simples. Une 'Pérez, Juan' con 'PEREZ Juan'."""
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return " ".join(re.sub(r"[^a-z ]", " ", sin_tildes.lower()).split())


def es_banca_vacante(nombre: str) -> bool:
    """Bancas sin diputado: sin nombre (HCDN), ',' o 'Dip, Pendiente de Incorporacion' (ArgentinaDatos), '. NO INCORPORADO ...'."""
    nombre_clave = clave(nombre)
    return not nombre_clave or "no incorporado" in nombre_clave or "pendiente de incorporacion" in nombre_clave


def descargar(url: str, cachear: bool) -> bytes:
    """Los CSV históricos de HCDN no cambian: se guardan en .cache para no bajarlos de nuevo."""
    archivo = CACHE / url.rsplit("/", 1)[1]
    if cachear and archivo.exists():
        return archivo.read_bytes()
    respuesta = requests.get(url, timeout=120, headers={"User-Agent": "cule-ar-cargador"})
    respuesta.raise_for_status()
    if cachear:
        CACHE.mkdir(exist_ok=True)
        archivo.write_bytes(respuesta.content)
    return respuesta.content


def leer_csv(url: str) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(descargar(url, cachear=True).decode("utf-8"))))


def leer_hcdn(url_cabecera: str, url_detalle: str) -> list[Votacion]:
    votos_por_acta: dict[int, list] = {}
    for fila in leer_csv(url_detalle):
        nombre = fila["diputado_nombre"].strip()
        # Hay bancas vacantes y alguna fila sin voto.
        if es_banca_vacante(nombre) or not fila["voto"]:
            continue
        votos_por_acta.setdefault(int(fila["acta_id"]), []).append(
            (nombre, clave(fila["voto"]), fila["bloque"] or None, fila["distrito_nombre"] or None)
        )

    votaciones = []
    for fila in leer_csv(url_cabecera):
        acta_id = int(fila["acta_id"])
        fecha_hora = datetime.fromisoformat(f"{fila['fecha']}T{fila['hora']}").replace(tzinfo=ZONA_AR)
        votaciones.append(
            Votacion(
                acta_id=acta_id,
                periodo=int(fila["nroperiodo"]),
                reunion=int(fila["reunion"]),
                tipo_periodo=fila["tipo_periodo"] or None,
                tipo_sesion=fila["tipo_sesion"] or None,
                numero=int(fila["numero"]),
                fecha_hora=fecha_hora,
                titulo=fila["titulo"],
                resultado=clave(fila["resultado"]) or None,
                tipo_mayoria=fila["tipo_mayoria"] or None,
                base_mayoria=fila["base_mayoria"] or None,
                presidente=fila["presidente_nombre"] or None,
                afirmativos=int(fila["votos_afirmativos"]),
                negativos=int(fila["votos_negativos"]),
                abstenciones=int(fila["abstenciones"]),
                ausentes=int(fila["ausentes"]),
                votos=votos_por_acta.get(acta_id, []),
            )
        )
    return votaciones


def leer_argentinadatos(anio: int) -> list[Votacion]:
    actas = json.loads(descargar(ARGENTINADATOS_ACTAS.format(anio=anio), cachear=False))
    vistas: set[int] = set()
    votaciones = []
    for acta in actas:
        acta_id = int(acta["id"])
        if acta_id in vistas:  # la API devuelve cada acta dos veces
            continue
        vistas.add(acta_id)
        # Ej.: '141° - Período Extraordinario - 1° Sesión Especial - 12° Reunión'
        tipos = re.search(r"Período (\S+) - .*Sesión (\S+)", acta.get("sesion") or "")
        votaciones.append(
            Votacion(
                acta_id=acta_id,
                periodo=int(acta["periodo"]),
                reunion=int(acta["reunion"]),
                tipo_periodo=tipos.group(1) if tipos else None,
                tipo_sesion=tipos.group(2) if tipos else None,
                numero=int(acta["numeroActa"]),
                # TODO validar: la API marca la hora como UTC ('Z'); falta confirmar contra
                # votaciones.hcdn.gob.ar si en realidad es hora argentina.
                fecha_hora=datetime.fromisoformat(acta["fecha"].replace("Z", "+00:00")),
                titulo=acta["titulo"],
                resultado=clave(acta["resultado"]) or None,
                tipo_mayoria=acta.get("tipoMayoria"),
                base_mayoria=acta.get("baseMayoria"),
                presidente=acta.get("presidente"),
                afirmativos=acta["votosAfirmativos"],
                negativos=acta["votosNegativos"],
                abstenciones=acta["abstenciones"],
                ausentes=acta["ausentes"],
                votos=[
                    (v["diputado"], clave(v["tipoVoto"]).replace(" ", "_"), None, None)
                    for v in acta["votos"]
                    if not es_banca_vacante(v["diputado"])
                ],
            )
        )
    return votaciones


def guardar(conexion: psycopg.Connection, fuente: Fuente, votaciones: list[Votacion]) -> None:
    with conexion.cursor() as cur:
        fuente_id = cur.execute(
            """
            insert into fuente (codigo, nombre, organismo, url, es_oficial)
            values (%s, %s, %s, %s, %s)
            on conflict (codigo) do update set descargado_en = now()
            returning id
            """,
            (fuente.codigo, fuente.nombre, fuente.organismo, fuente.url, fuente.es_oficial),
        ).fetchone()[0]

        # Una reunión puede pasar la medianoche: la fecha de la sesión es la de su primera votación.
        sesiones = {}
        for v in sorted(votaciones, key=lambda v: v.fecha_hora, reverse=True):
            sesiones[(v.periodo, v.reunion)] = (v.tipo_periodo, v.tipo_sesion, v.fecha_hora.astimezone(ZONA_AR).date())
        cur.executemany(
            """
            insert into sesion (camara, periodo, reunion, tipo_periodo, tipo_sesion, fecha, fuente_id)
            values ('diputados', %s, %s, %s, %s, %s, %s)
            on conflict (camara, periodo, reunion) do nothing
            """,
            [(p, r, tp, ts, f, fuente_id) for (p, r), (tp, ts, f) in sesiones.items()],
        )
        sesion_ids = {
            (p, r): i
            for i, p, r in cur.execute("select id, periodo, reunion from sesion where camara = 'diputados'")
        }

        nombres = {clave(n): n for v in votaciones for n, *_ in v.votos}
        cur.executemany(
            """
            insert into legislador (camara, nombre, nombre_clave) values ('diputados', %s, %s)
            on conflict (camara, nombre_clave) do nothing
            """,
            [(n, c) for c, n in nombres.items()],
        )
        legislador_ids = dict(
            cur.execute("select nombre_clave, id from legislador where camara = 'diputados'").fetchall()
        )

        cur.executemany(
            """
            insert into votacion (camara, acta_id, sesion_id, numero, fecha_hora, titulo, resultado,
                                  tipo_mayoria, base_mayoria, presidente,
                                  afirmativos, negativos, abstenciones, ausentes, fuente_id)
            values ('diputados', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (camara, acta_id) do update set
              titulo = excluded.titulo, resultado = excluded.resultado,
              afirmativos = excluded.afirmativos, negativos = excluded.negativos,
              abstenciones = excluded.abstenciones, ausentes = excluded.ausentes
            """,
            [
                (v.acta_id, sesion_ids[(v.periodo, v.reunion)], v.numero, v.fecha_hora, v.titulo,
                 v.resultado, v.tipo_mayoria, v.base_mayoria, v.presidente,
                 v.afirmativos, v.negativos, v.abstenciones, v.ausentes, fuente_id)
                for v in votaciones
            ],
        )
        votacion_ids = dict(
            cur.execute(
                "select acta_id, id from votacion where camara = 'diputados' and acta_id = any(%s)",
                ([v.acta_id for v in votaciones],),
            ).fetchall()
        )

        cur.execute(
            "create temp table voto_carga (like voto) on commit drop"
        )
        with cur.copy("copy voto_carga (votacion_id, legislador_id, voto, bloque, distrito) from stdin") as copia:
            for v in votaciones:
                for nombre, voto, bloque, distrito in v.votos:
                    copia.write_row((votacion_ids[v.acta_id], legislador_ids[clave(nombre)], voto, bloque, distrito))
        cur.execute(
            """
            insert into voto select * from voto_carga
            on conflict (votacion_id, legislador_id) do update set
              voto = excluded.voto, bloque = excluded.bloque, distrito = excluded.distrito
            """
        )
    conexion.commit()
    total_votos = sum(len(v.votos) for v in votaciones)
    print(f"{fuente.codigo}: {len(votaciones)} votaciones, {total_votos} votos")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--historico", action="store_true", help="incluir HCDN 2011-2020")
    parser.add_argument("--anios", type=int, nargs="+", default=[date.today().year],
                        help="años a traer de ArgentinaDatos (por defecto, el año en curso)")
    args = parser.parse_args()

    with psycopg.connect(os.environ["DATABASE_URL"]) as conexion:
        if args.historico:
            for fuente, url_cabecera, url_detalle in HCDN_LOTES:
                guardar(conexion, fuente, leer_hcdn(url_cabecera, url_detalle))
        for anio in args.anios:
            guardar(conexion, FUENTE_ARGENTINADATOS, leer_argentinadatos(anio))


if __name__ == "__main__":
    main()
