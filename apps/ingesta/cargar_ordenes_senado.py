"""Carga en el Postgres local qué proyectos trató cada Orden del Día del Senado que se votó y no se sabe a qué corresponde.

Muchas votaciones del Senado solo nombran la Orden del Día ("O.D. 273/2010"). La página de cada una, en el sitio del
Senado (/parlamentario/parlamentaria/ordenDelDiaResultadoLink/{año}/{número}), dice qué expedientes trató y de qué tipo.
Se piden solo las que hacen falta: las de votaciones desde 2010 que no nombran ningún expediente, sin contar las que por el
título son acuerdos, pliegos, declaraciones o decretos. Por defecto, las votaciones que nombran hasta 3 Órdenes del Día.

Va a tramite.orden_del_dia_senado. Las páginas quedan en apps/ingesta/.cache/senado_tramite/ordenes y no se vuelven a
pedir: si se corta, la próxima corrida sigue con las que faltan. El sitio corta el acceso si recibe muchos pedidos
seguidos: por eso hay medio minuto entre uno y otro, y si corta, el script se detiene.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_ordenes_senado.py                      # todas las que faltan
  python apps/ingesta/cargar_ordenes_senado.py --por-votacion 1     # solo las votaciones con una única Orden del Día
  python apps/ingesta/cargar_ordenes_senado.py --max 100            # cortar después de 100 páginas
  python apps/ingesta/cargar_ordenes_senado.py --estado             # cuántas faltan, sin pedir nada

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import re
import sys

import psycopg
import requests

import senado_web
from senado_web import SITIO, CorteDelSitio, pedir
from tramite_comun import anotar_carga, conectar
from votaciones_comun import CACHE

ORDENES = CACHE / "senado_tramite" / "ordenes"
RUTA = "/parlamentario/parlamentaria/ordenDelDiaResultadoLink/"
TABLA = re.compile(r'<table[^>]*summary="Listado de Ordenes del día"[^>]*>(.*?)</table>', re.S | re.I)
EXPEDIENTE = re.compile(r"/verExp/(\d+)\.(\d{2})/([A-Z]+)/([A-Z]+)")
CANTIDAD = re.compile(r"Cantidad total de registros:\s*(?:<[^>]+>\s*)*(\d+)")
# Lo que por el título no es un proyecto de ley. "Acuerdo" y "declaración" sueltos no alcanzan: también nombran tratados y
# expropiaciones ("declaración de utilidad pública").
NO_ES_LEY = (r"solicit\w*\s+(?:el\s+)?acuerdo|^\s*acuerdos?\s+para|\mpliegos?\M"
             r"|proyecto de (?:resoluci[oó]n|declaraci[oó]n|comunicaci[oó]n)|decretos? de necesidad y urgencia|\mDNUs?\M"
             r"|allanamiento|para allanar|comisi[oó]n (?:parlamentaria )?mixta")

Expediente = tuple[str, int, int, str]  # origen, número, año y tipo


def ordenes_que_faltan(conexion: psycopg.Connection, por_votacion: int) -> list[tuple[int, int]]:
    """(año, número) de las Órdenes del Día votadas que no están en ninguna fuente. Primero, las más nuevas."""
    return conexion.execute(
        r"""
        with nombrada as (
          select v.id, o[1]::int as numero, o[2]::int as anio
            from votacion v
           cross join lateral regexp_matches(
              v.titulo, '\mO\.?\s?D\.?\s*(?:N[°º.]*\s*)?(\d{1,5})\s*/\s*(\d{4})', 'gi') as o
           where v.camara = 'senado' and v.fecha_hora >= '2010-01-01'
             and upper(v.titulo) !~ '\m[A-Z]{1,3}\s*-\s*\d{1,5}\s*/\s*(\d{4}|\d{2})\M'
             and (v.titulo !~* %(no_es_ley)s or v.titulo ~* 'proyecto de ley')
        ), elegida as (
          select id from nombrada group by id having count(distinct (numero, anio)) <= %(por_votacion)s
        )
        select anio, numero from nombrada join elegida using (id)
        except select od_anio, od_numero from tramite.orden_del_dia_senado
        except select od_anio, od_numero from tramite.ley_biblioteca_orden_del_dia where camara = 'senado'
         order by 1 desc, 2 desc
        """,
        {"no_es_ley": NO_ES_LEY, "por_votacion": por_votacion},
    ).fetchall()


def leer_orden(pagina: str) -> set[Expediente]:
    tabla = TABLA.search(pagina)
    if not tabla:
        raise ValueError("la página no trae la tabla de Órdenes del Día")
    filas = len(re.findall(r"<tr\b[^>]*>\s*<td\b", tabla[1], re.I))
    cantidad = CANTIDAD.search(pagina)
    if cantidad and int(cantidad[1]) != filas:
        raise ValueError(f"dice {cantidad[1]} registros y trae {filas}")
    # La Orden del Día y su anexo vienen en filas aparte con los mismos expedientes: el conjunto saca los repetidos.
    return {(origen, int(num), int(anio) + (1900 if int(anio) >= 80 else 2000), tipo)
            for num, anio, origen, tipo in EXPEDIENTE.findall(tabla[1])}


def guardar(conexion: psycopg.Connection, anio: int, numero: int, expedientes: set[Expediente]) -> None:
    with conexion.cursor() as cur:
        cur.executemany(
            "insert into tramite.expediente_senado (origen, numero, anio, tipo) values (%s, %s, %s, %s)"
            " on conflict do nothing",
            list(expedientes),
        )
        cur.executemany(
            "insert into tramite.orden_del_dia_senado (origen, numero, anio, tipo, od_numero, od_anio)"
            " values (%s, %s, %s, %s, %s, %s) on conflict do nothing",
            [(*expediente, numero, anio) for expediente in expedientes],
        )
    conexion.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--por-votacion", type=int, default=3,
                        help="saltear las votaciones que nombran más Órdenes del Día que estas (por defecto 3)")
    parser.add_argument("--max", type=int, help="cortar después de pedir esa cantidad de páginas")
    parser.add_argument("--pausa", type=float, default=30, help="segundos entre pedidos (por defecto 30)")
    parser.add_argument("--estado", action="store_true", help="mostrar cuántas faltan, sin pedir nada")
    args = parser.parse_args()

    senado_web.PAUSA_SEGUNDOS = args.pausa
    senado_web.REINTENTOS_TRAS_CORTE = 0
    with conectar() as conexion, requests.Session() as sesion:
        faltan = ordenes_que_faltan(conexion, args.por_votacion)
        a_pedir = [orden for orden in faltan if not (ORDENES / f"{orden[0]}-{orden[1]}.html").exists()]
        print(f"Faltan {len(faltan)} Órdenes del Día; {len(a_pedir)} hay que pedirlas al Senado"
              f" (unos {round(len(a_pedir) * (args.pausa + 1) / 60)} minutos)", flush=True)
        if args.estado:
            return
        if args.max is not None:
            salteadas = set(a_pedir[args.max:])
            faltan = [orden for orden in faltan if orden not in salteadas]
        for i, (anio, numero) in enumerate(faltan, 1):
            nombre = f"[{i}/{len(faltan)}] O.D. {numero}/{anio}"
            try:
                expedientes = leer_orden(pedir(sesion, f"{RUTA}{anio}/{numero}", ORDENES / f"{anio}-{numero}.html", True))
            except ValueError as error:
                print(f"  {nombre}: {error}; la salteo", flush=True)
                continue
            except CorteDelSitio:
                sys.exit(f"El Senado cortó el acceso en la O.D. {numero}/{anio}. Lo bajado quedó guardado: probá más"
                         " tarde con el mismo comando, que sigue desde ahí.")
            try:
                guardar(conexion, anio, numero, expedientes)
            except psycopg.OperationalError:
                sys.exit(f"Se cerró tu Postgres local en la O.D. {numero}/{anio} (no fue el Senado). Fijate que Docker esté"
                         " abierto y corré el mismo comando, que sigue desde ahí.")
            print(f"  {nombre}: " + (", ".join(f"{o}-{n}/{a}-{t}" for o, n, a, t in sorted(expedientes))
                                     or "sin expedientes"), flush=True)
        with conexion.cursor() as cur:
            guardadas = cur.execute("select count(distinct (od_numero, od_anio)) from tramite.orden_del_dia_senado")
            anotar_carga(cur, "senado_ordenes", "Senado de la Nación · Órdenes del Día", f"{SITIO}{RUTA}",
                         guardadas.fetchone()[0])
    print("Listo.")


if __name__ == "__main__":
    main()
