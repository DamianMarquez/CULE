"""Carga en Supabase los mandatos de cada diputado y senador (tabla mandato, migración 0008_mandatos.sql).

Fuentes (oficiales):
  - Diputados: datos abiertos HCDN, dataset "Diputados" (datos.hcdn.gob.ar/dataset/legisladores). Un renglón por
    mandato y bloque: si alguien cambió de bloque, su mandato aparece repetido con cada bloque y sus fechas.
    Hay mandatos desde 2007. Algunos nombres traen el apodo entre comillas ('ERNESTO "PIPI"').
  - Senado: listado histórico de senadores (www.senado.gob.ar/micrositios/DatosAbiertos), con período legal y real,
    partido o alianza y observaciones. Desde 1854: se guardan los mandatos que terminan desde 1993.

Cada mandato se une con quien figura en las actas de votación por nombre: primero el nombre igual (sin tildes ni
apodo) y, si no, el mismo apellido y primer nombre; en los dos casos, tiene que haber votado durante ese mandato.
Los que no se pueden unir se guardan igual (sin legislador) y se listan al final. Como la unión usa las votaciones
cargadas, volvé a correr este script después de cargar votaciones nuevas.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso:
  python apps/ingesta/cargar_mandatos.py --sin-guardar        # baja, une y muestra el resumen
  python apps/ingesta/cargar_mandatos.py                      # carga las dos cámaras (requiere DATABASE_URL)
  python apps/ingesta/cargar_mandatos.py --camara senado      # solo una cámara
"""

import argparse
import csv
import io
import json
import os
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date

import psycopg
import requests

from cargar_gasto_congreso import guardar_fuente
from resumenes import marcar_datos_nuevos
from votaciones_comun import USER_AGENT, clave

CKAN_DIPUTADOS = "https://datos.hcdn.gob.ar/api/3/action/package_show?id=legisladores"
URL_SENADO = "https://www.senado.gob.ar/micrositios/DatosAbiertos/ExportarListadoSenadoresHistorico/json"
SENADO_DESDE = date(1993, 1, 1)
# Desde cuándo hay votaciones cargadas: un mandato anterior no tiene con quién unirse y no es un problema.
VOTACIONES_DESDE = {"diputados": date(1993, 1, 1), "senado": date(2005, 1, 1)}

FUENTES = {
    "diputados": (
        "hcdn_diputados_mandatos",
        "Datos abiertos HCDN · Diputados (mandatos)",
        "HCDN",
        "https://datos.hcdn.gob.ar/dataset/legisladores",
        True,
    ),
    "senado": (
        "senado_senadores_historico",
        "Senado · Listado histórico de senadores",
        "Senado de la Nación",
        "https://www.senado.gob.ar/senadores/Historico/Introduccion",
        True,
    ),
}

MINUSCULAS = {"de", "del", "la", "las", "los", "y", "e"}


@dataclass
class Mandato:
    id_oficial: str
    nombre: str
    distrito: str | None
    inicio: date
    fin: date
    asumio: date | None = None
    cese: date | None = None
    partido: str | None = None
    bloques: list[dict] = field(default_factory=list)
    observaciones: str | None = None
    legislador_id: int | None = None

    @property
    def desde(self) -> date:
        return self.asumio or self.inicio

    @property
    def hasta(self) -> date:
        return self.cese or self.fin


def sin_apodo(nombre: str) -> str:
    """'ALI, ERNESTO "PIPI"' -> 'ALI, ERNESTO'."""
    return " ".join(re.sub(r'["“”][^"“”]*["“”]', " ", nombre).split())


def nombre_propio(texto: str) -> str:
    """'SANTIAGO DEL ESTERO' -> 'Santiago del Estero', como lo escriben las actas."""
    palabras = texto.strip().lower().split()
    return " ".join(p if i and p in MINUSCULAS else p.capitalize() for i, p in enumerate(palabras))


def fecha(texto: str | None) -> date | None:
    texto = (texto or "").strip()
    return date.fromisoformat(texto[:10]) if re.match(r"\d{4}-\d\d-\d\d", texto) else None


def bajar(url: str) -> requests.Response:
    respuesta = requests.get(url, timeout=120, headers=USER_AGENT)
    respuesta.raise_for_status()
    return respuesta


def mandatos_diputados() -> list[Mandato]:
    recursos = bajar(CKAN_DIPUTADOS).json()["result"]["resources"]
    url = next(r["url"] for r in recursos if r["format"].upper() == "CSV" and r["name"].strip().lower() == "diputados")
    texto = bajar(url).content.decode("utf-8-sig")
    return leer_diputados(texto)


def leer_diputados(texto: str) -> list[Mandato]:
    """Junta los renglones de un mismo mandato (id + inicio legal) y arma la lista de sus bloques."""
    mandatos: dict[tuple[str, date], Mandato] = {}
    for fila in csv.DictReader(io.StringIO(texto)):
        inicio, fin = fecha(fila["INICIO"]), fecha(fila["FIN"])
        if not fila["ID"].strip() or inicio is None or fin is None:
            continue
        mandato = mandatos.get((fila["ID"], inicio))
        if mandato is None:
            jura, cese = fecha(fila["JURAMENTO"]), fecha(fila["CESE"])
            mandato = Mandato(
                id_oficial=fila["ID"].strip(),
                nombre=f"{fila['APELLIDO'].strip()}, {fila['NOMBRE'].strip()}",
                distrito=nombre_propio(fila["DISTRITO"]) or None,
                inicio=inicio,
                fin=fin,
                # La jura suele ser unos días antes del inicio legal: solo cuenta si asumió después (un suplente).
                asumio=jura if jura and jura > inicio else None,
                cese=cese if cese and cese < fin else None,
            )
            mandatos[(fila["ID"], inicio)] = mandato
        if fila["BLOQUE"].strip():
            mandato.bloques.append(
                {"nombre": fila["BLOQUE"].strip(), "desde": str(fecha(fila["BLOQUE_INICIO"])), "hasta": str(fecha(fila["BLOQUE_FIN"]))}
            )
    for mandato in mandatos.values():
        mandato.bloques.sort(key=lambda bloque: bloque["desde"])
    return list(mandatos.values())


def mandatos_senado() -> list[Mandato]:
    return leer_senado(bajar(URL_SENADO).content.decode("utf-8-sig"))


def leer_senado(texto: str) -> list[Mandato]:
    mandatos = []
    for fila in json.loads(texto)["table"]["rows"]:
        fila = {k.strip(): (v or "").strip() for k, v in fila.items()}
        inicio, fin = fecha(fila["INICIO PERIODO LEGAL"]), fecha(fila["CESE PERIODO LEGAL"])
        if inicio is None or fin is None:
            continue
        asumio, cese = fecha(fila["INICIO PERIODO REAL"]), fecha(fila["CESE PERIODO REAL"])  # "Sin Datos" -> None
        if (cese or fin) < SENADO_DESDE:
            continue
        mandatos.append(
            Mandato(
                id_oficial=fila["ID"],
                nombre=" ".join(fila["SENADOR"].split()),
                distrito=nombre_propio(fila["PROVINCIA"]) or None,
                inicio=inicio,
                fin=fin,
                asumio=asumio if asumio and asumio > inicio else None,
                cese=cese if cese and cese < fin else None,
                partido=fila["PARTIDO POLITICO O ALIANZA"] or None,
                observaciones=fila["OBSERVACIONES"] or None,
            )
        )
    return mandatos


@dataclass
class Votante:
    id: int
    nombre_clave: str
    primera: date
    ultima: date


def votantes(conexion: psycopg.Connection, camara: str) -> list[Votante]:
    """Cada legislador con la fecha de su primera y su última votación en la cámara."""
    filas = conexion.execute(
        """
        select l.id, l.nombre_clave, min(v.fecha_hora)::date, max(v.fecha_hora)::date
          from legislador l
          join voto vo on vo.legislador_id = l.id
          join votacion v on v.id = vo.votacion_id
         where l.camara = %s
         group by l.id, l.nombre_clave
        """,
        (camara,),
    ).fetchall()
    return [Votante(*fila) for fila in filas]


def unir(mandatos: list[Mandato], candidatos: list[Votante]) -> None:
    """Pone legislador_id en cada mandato que se puede unir sin dudas con quien votó en ese período."""
    por_clave = {votante.nombre_clave: votante for votante in candidatos}
    por_apellido: dict[str, list[Votante]] = defaultdict(list)
    for votante in candidatos:
        por_apellido[votante.nombre_clave.split(" ")[0]].append(votante)

    for mandato in mandatos:
        def voto_en_el_mandato(votante: Votante) -> bool:
            return votante.primera <= mandato.hasta and votante.ultima >= mandato.desde

        nombre = sin_apodo(mandato.nombre)
        exacto = por_clave.get(clave(nombre))
        if exacto and voto_en_el_mandato(exacto):
            mandato.legislador_id = exacto.id
            continue
        apellido, _, nombres = nombre.partition(",")
        apellido_clave, nombres_clave = clave(apellido), clave(nombres).split()
        if not apellido_clave or not nombres_clave:
            continue
        posibles = [
            votante
            for votante in por_apellido[apellido_clave.split(" ")[0]]
            if votante.nombre_clave.startswith(apellido_clave + " ")
            and votante.nombre_clave[len(apellido_clave) + 1:].split()[:1] == nombres_clave[:1]
            and voto_en_el_mandato(votante)
        ]
        if len(posibles) == 1:
            mandato.legislador_id = posibles[0].id


def guardar(conexion: psycopg.Connection, camara: str, mandatos: list[Mandato]) -> None:
    """Reemplaza todos los mandatos de la cámara en una sola transacción."""
    with conexion.cursor() as cur:
        fuente_id = guardar_fuente(cur, FUENTES[camara])
        cur.execute("delete from mandato where camara = %s", (camara,))
        cur.executemany(
            """
            insert into mandato (camara, id_oficial, legislador_id, nombre, distrito, inicio, fin, asumio, cese,
                                 partido, bloques, observaciones, fuente_id)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [
                (camara, m.id_oficial, m.legislador_id, m.nombre, m.distrito, m.inicio, m.fin, m.asumio, m.cese,
                 m.partido, json.dumps(m.bloques, ensure_ascii=False), m.observaciones, fuente_id)
                for m in mandatos
            ],
        )
    conexion.commit()


def resumir(camara: str, mandatos: list[Mandato], unidos: bool) -> str:
    texto = f"{camara}: {len(mandatos)} mandatos de {len({m.id_oficial for m in mandatos})} personas"
    if not unidos:
        return texto
    sin_unir = [m for m in mandatos if m.legislador_id is None and m.hasta >= VOTACIONES_DESDE[camara]]
    texto += f", {sum(m.legislador_id is not None for m in mandatos)} unidos con sus votaciones"
    if sin_unir:
        texto += f"\n  Sin unir, aunque hay votaciones de esos años ({len(sin_unir)}; puede que no hayan votado nunca):"
        texto += "".join(f"\n    {m.nombre} ({m.distrito}, {m.desde}–{m.hasta})" for m in sin_unir)
    return texto


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--camara", choices=["diputados", "senado"], help="solo esa cámara (por defecto, las dos)")
    parser.add_argument("--sin-guardar", action="store_true", help="solo bajar, unir y mostrar el resumen")
    args = parser.parse_args()

    leer = {"diputados": mandatos_diputados, "senado": mandatos_senado}
    camaras = [args.camara] if args.camara else list(leer)
    url = "postgresql://postgres.clilycloqclrnmpkoknc:ZxcvAsdf-12345678901@aws-0-us-west-2.pooler.supabase.com:5432/postgres"
    if not args.sin_guardar and not url:
        raise SystemExit("Falta la variable DATABASE_URL (o usá --sin-guardar)")
    conexion = psycopg.connect(url) if url else None
    try:
        for camara in camaras:
            mandatos = leer[camara]()
            if conexion is not None:
                unir(mandatos, votantes(conexion, camara))
            if not args.sin_guardar:
                guardar(conexion, camara, mandatos)
            print(("" if args.sin_guardar else "guardado: ") + resumir(camara, mandatos, conexion is not None), flush=True)
        if not args.sin_guardar:
            marcar_datos_nuevos(conexion)
    finally:
        if conexion is not None:
            conexion.close()


if __name__ == "__main__":
    main()
