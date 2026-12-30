"""Carga en Supabase la cotización del dólar, promedio de cada mes, y el promedio anual del oficial para el tablero.

Fuentes:
  - Oficial: BCRA, tipo de cambio mayorista de referencia Comunicación A 3500 (API de Estadísticas v4.0, variable 5).
  - Blue: ArgentinaDatos (no oficial), precio de venta. Se guarda solo como referencia aparte.

Cada mes es el promedio de sus días hábiles con dato. El blue de ArgentinaDatos repite el viernes en sábado y domingo:
se descartan los fines de semana para no pesar tres veces el viernes. El mes en curso queda con los días que van.
El promedio anual del oficial (indicador_anual 'dolar_oficial', el que usa la vista "Dólares") se calcula con todos
los días del año, igual que antes.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso:
  python apps/ingesta/cargar_dolar.py --sin-guardar   # solo muestra los promedios
  python apps/ingesta/cargar_dolar.py --desde 2010    # carga (requiere DATABASE_URL)
"""

import argparse
import os
from collections import defaultdict
from datetime import date

import psycopg
import requests

from cargar_gasto_congreso import USER_AGENT, guardar_fuente, guardar_indicador
from resumenes import marcar_datos_nuevos

URL_BCRA = "https://api.bcra.gob.ar/estadisticas/v4.0/monetarias"
VARIABLE_A3500 = 5  # "Tipo de cambio mayorista de referencia"
URL_BLUE = "https://api.argentinadatos.com/v1/cotizaciones/dolares/blue"
PAGINA_BCRA = 3000

FUENTE_OFICIAL = (
    "bcra_a3500",
    "BCRA · Tipo de cambio mayorista Comunicación A 3500",
    "BCRA",
    "https://www.bcra.gob.ar/PublicacionesEstadisticas/Principales_variables.asp",
    True,
)
FUENTE_BLUE = (
    "argentinadatos_dolar_blue",
    "ArgentinaDatos · Dólar blue, precio de venta (no oficial)",
    "ArgentinaDatos",
    URL_BLUE,
    False,
)

# Cotización diaria: [(fecha, $ por USD)]. Promedio mensual: {primer día del mes: (promedio, días)}.
Diario = list[tuple[date, float]]
Mensual = dict[date, tuple[float, int]]


def oficial_diario(desde: int) -> Diario:
    variable = requests.get(URL_BCRA, timeout=60, headers=USER_AGENT)
    variable.raise_for_status()
    descripcion = next(v["descripcion"] for v in variable.json()["results"] if v["idVariable"] == VARIABLE_A3500)
    if "mayorista" not in descripcion.lower() and "wholesale" not in descripcion.lower():
        raise ValueError(f"la variable {VARIABLE_A3500} del BCRA ya no es el mayorista A 3500: {descripcion!r}")

    diario, offset = [], 0
    while True:
        respuesta = requests.get(
            f"{URL_BCRA}/{VARIABLE_A3500}",
            params={"desde": f"{desde}-01-01", "hasta": date.today().isoformat(), "limit": PAGINA_BCRA, "offset": offset},
            timeout=60,
            headers=USER_AGENT,
        )
        respuesta.raise_for_status()
        detalle = respuesta.json()["results"][0]["detalle"]
        diario += [(date.fromisoformat(d["fecha"]), float(d["valor"])) for d in detalle]
        if len(detalle) < PAGINA_BCRA:
            return diario
        offset += PAGINA_BCRA


def blue_diario(desde: int) -> Diario:
    respuesta = requests.get(URL_BLUE, timeout=60, headers=USER_AGENT)
    respuesta.raise_for_status()
    return [
        (fecha, float(fila["venta"]))
        for fila in respuesta.json()
        if (fecha := date.fromisoformat(fila["fecha"])).year >= desde and fila["venta"]
    ]


def promediar_por_mes(diario: Diario) -> Mensual:
    por_mes = defaultdict(list)
    for fecha, valor in diario:
        if fecha.weekday() < 5 and valor > 0:
            por_mes[fecha.replace(day=1)].append(valor)
    return {mes: (sum(valores) / len(valores), len(valores)) for mes, valores in sorted(por_mes.items())}


def promediar_por_anio(mensual: Mensual) -> dict[int, tuple[float, int]]:
    """Promedio de todos los días del año: cada mes pesa según sus días con dato."""
    suma, dias = defaultdict(float), defaultdict(int)
    for mes, (promedio, dias_mes) in mensual.items():
        suma[mes.year] += promedio * dias_mes
        dias[mes.year] += dias_mes
    return {anio: (suma[anio] / dias[anio], dias[anio]) for anio in suma}


def mostrar(tipo: str, mensual: Mensual) -> None:
    print(f"\n=== {tipo}: {len(mensual)} meses ===")
    for mes, (promedio, dias) in mensual.items():
        print(f"{mes:%Y-%m} {promedio:>12,.4f} ({dias} días)")


def guardar_mensual(conexion: psycopg.Connection, tipo: str, fuente: tuple, mensual: Mensual) -> None:
    with conexion.cursor() as cur:
        fuente_id = guardar_fuente(cur, fuente)
        cur.executemany(
            """
            insert into dolar_mensual (mes, tipo, promedio, dias, fuente_id) values (%s, %s, %s, %s, %s)
            on conflict (mes, tipo) do update
              set promedio = excluded.promedio, dias = excluded.dias, fuente_id = excluded.fuente_id
            """,
            [(mes, tipo, promedio, dias, fuente_id) for mes, (promedio, dias) in mensual.items()],
        )
    conexion.commit()
    print(f"{tipo}: {len(mensual)} meses ({min(mensual):%Y-%m} a {max(mensual):%Y-%m})")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--desde", type=int, default=2010, help="primer año a cargar")
    parser.add_argument("--sin-guardar", action="store_true", help="solo mostrar los promedios, sin tocar la base")
    args = parser.parse_args()

    oficial = promediar_por_mes(oficial_diario(args.desde))
    blue = promediar_por_mes(blue_diario(args.desde))
    mostrar("oficial_a3500", oficial)
    mostrar("blue", blue)
    if args.sin_guardar:
        return

    with psycopg.connect("postgresql://postgres.clilycloqclrnmpkoknc:ZxcvAsdf-12345678901@aws-0-us-west-2.pooler.supabase.com:5432/postgres") as conexion:
        guardar_mensual(conexion, "oficial_a3500", FUENTE_OFICIAL, oficial)
        guardar_mensual(conexion, "blue", FUENTE_BLUE, blue)
        guardar_indicador(conexion, "dolar_oficial", FUENTE_OFICIAL, promediar_por_anio(oficial))
        marcar_datos_nuevos(conexion)


if __name__ == "__main__":
    main()
