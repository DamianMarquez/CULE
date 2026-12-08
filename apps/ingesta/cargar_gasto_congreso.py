"""Carga el gasto del Poder Legislativo Nacional (por año, servicio e inciso) y los indicadores para leerlo en Supabase.

Fuentes (oficiales):
  - Presupuesto Abierto, Ministerio de Economía: crédito vigente, devengado y pagado. https://www.presupuestoabierto.gob.ar/sici/
    El token es gratuito: https://www.presupuestoabierto.gob.ar/sici/api-pac
  - INDEC, IPC nivel general nacional (base dic 2016 = 100): primero el CSV que publica INDEC y,
    si no responde, la API de series de tiempo de datos.gob.ar.
  - BCRA, tipo de cambio mayorista Comunicación A 3500 (API de Estadísticas v4.0): promedio anual del dólar oficial.
  - Banco Mundial, PBI a precios corrientes en pesos (indicador NY.GDP.MKTP.CN, con datos de INDEC).
  - Presupuesto Abierto: gasto devengado total de la Administración Nacional, para el "% del gasto del Estado".
  Cada indicador se trae por separado: si uno falla, el resto (y el gasto) se guarda igual.

Uso:
  export PRESUPUESTO_ABIERTO_TOKEN=...
  python apps/ingesta/cargar_gasto_congreso.py --anios 2024 2025 2026 --sin-guardar   # solo muestra, no toca la base
  python apps/ingesta/cargar_gasto_congreso.py --anios 2017 2018 ... 2026             # carga (requiere DATABASE_URL)
  python apps/ingesta/cargar_gasto_congreso.py --anios 2017 ... 2026 --solo-indicadores  # reintenta solo los indicadores
"""

import argparse
import csv
import io
import os
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

import psycopg
import requests

URL_CREDITO = "https://www.presupuestoabierto.gob.ar/api/v1/credito"
URL_IPC_INDEC = "https://www.indec.gob.ar/ftp/cuadros/economia/serie_ipc_divisiones.csv"
URL_IPC_SERIES = "https://apis.datos.gob.ar/series/api/series/"
SERIE_IPC = "148.3_INIVELNAL_DICI_M_26"
URL_BCRA = "https://api.bcra.gob.ar/estadisticas/v4.0/monetarias"
URL_PBI = "https://api.worldbank.org/v2/country/ARG/indicator/NY.GDP.MKTP.CN"
JURISDICCION_PODER_LEGISLATIVO = "1"
# Presupuesto Abierto publica los montos en millones de pesos.
PESOS_POR_UNIDAD = 1_000_000
USER_AGENT = {"User-Agent": "cule-ar-cargador"}

# El resto de los servicios de la jurisdicción (AGN, Defensorías, etc.) queda como 'organismo_externo'.
GRUPOS = {
    312: ("camara", "senado"),
    313: ("camara", "diputados"),
    314: ("servicio_comun", None),  # Biblioteca del Congreso
    315: ("servicio_comun", None),  # Imprenta del Congreso
    316: ("servicio_comun", None),  # Dirección de Ayuda Social para el Personal del Congreso
    369: ("servicio_comun", None),  # Oficina de Presupuesto del Congreso
}

FUENTE_PRESUPUESTO = (
    "presupuesto_abierto_credito",
    "Presupuesto Abierto · Crédito del Poder Legislativo Nacional",
    "Ministerio de Economía",
    "https://www.presupuestoabierto.gob.ar/sici/",
    True,
)
FUENTE_IPC_INDEC = (
    "indec_ipc_nacional_csv",
    "INDEC · IPC nivel general nacional",
    "INDEC",
    URL_IPC_INDEC,
    True,
)
FUENTE_IPC_SERIES = (
    "indec_ipc_nacional",
    "INDEC · IPC nivel general nacional (series de tiempo de datos.gob.ar)",
    "INDEC",
    f"https://datos.gob.ar/series/api/series/?ids={SERIE_IPC}",
    True,
)

FUENTE_DOLAR = (
    "bcra_a3500",
    "BCRA · Tipo de cambio mayorista Comunicación A 3500",
    "BCRA",
    "https://www.bcra.gob.ar/PublicacionesEstadisticas/Principales_variables.asp",
    True,
)
FUENTE_PBI = (
    "banco_mundial_pbi_corriente",
    "Banco Mundial · PBI de Argentina a precios corrientes (datos de INDEC)",
    "Banco Mundial",
    "https://data.worldbank.org/indicator/NY.GDP.MKTP.CN?locations=AR",
    True,
)
FUENTE_GASTO_NACIONAL = (
    "presupuesto_abierto_total",
    "Presupuesto Abierto · Gasto total de la Administración Nacional",
    "Ministerio de Economía",
    "https://www.presupuestoabierto.gob.ar/sici/",
    True,
)

# Indicador anual: {año: (valor, períodos que lo forman o None si es un total)}.
Indicador = dict[int, tuple[float, int | None]]


@dataclass
class Gasto:
    servicio_id: int
    servicio: str
    inciso_id: int
    inciso: str
    vigente: float = 0
    devengado: float = 0
    pagado: float = 0


def consultar_credito(anio: int, token: str, columnas: list[str], filtros: list[dict]) -> list[dict]:
    cuerpo = {"title": f"Cule.ar {anio}", "ejercicios": [anio], "columns": columnas, "filters": filtros}
    # La documentación pide un token Bearer; algunas guías lo mandan sin prefijo. Se prueban las dos formas.
    for autorizacion in (f"Bearer {token}", token):
        respuesta = requests.post(URL_CREDITO, params={"format": "json"}, json=cuerpo, timeout=120,
                                  headers={"Authorization": autorizacion, **USER_AGENT})
        if respuesta.status_code != 401:
            break
    if not respuesta.ok:
        raise RuntimeError(f"Presupuesto Abierto {anio}: HTTP {respuesta.status_code}\n{respuesta.text[:2000]}")
    return respuesta.json()


def consultar_gasto(anio: int, token: str) -> list[Gasto]:
    filas = consultar_credito(
        anio,
        token,
        ["servicio_id", "servicio_desc", "inciso_id", "inciso_desc", "credito_vigente", "credito_devengado", "credito_pagado"],
        [{"column": "jurisdiccion_id", "operator": "equal", "value": JURISDICCION_PODER_LEGISLATIVO}],
    )
    # Se suma por servicio e inciso por si la API devuelve más de una fila para la misma combinación.
    gastos: dict[tuple[int, int], Gasto] = {}
    for fila in filas:
        servicio_id, inciso_id = int(fila["servicio_id"]), int(fila["inciso_id"])
        gasto = gastos.setdefault(
            (servicio_id, inciso_id), Gasto(servicio_id, fila["servicio_desc"], inciso_id, fila["inciso_desc"])
        )
        gasto.vigente += float(fila["credito_vigente"] or 0) * PESOS_POR_UNIDAD
        gasto.devengado += float(fila["credito_devengado"] or 0) * PESOS_POR_UNIDAD
        gasto.pagado += float(fila["credito_pagado"] or 0) * PESOS_POR_UNIDAD
    return list(gastos.values())


def promediar_por_anio(mensual: list[tuple[int, float]]) -> dict[int, tuple[float, int]]:
    """De (año, índice del mes) al promedio anual y cuántos meses lo forman."""
    por_anio = defaultdict(list)
    for anio, valor in mensual:
        por_anio[anio].append(valor)
    return {anio: (sum(valores) / len(valores), len(valores)) for anio, valores in por_anio.items()}


def ipc_desde_indec() -> list[tuple[int, float]]:
    """CSV de INDEC: separado por ';', coma decimal. Nivel general = código 0, región Nacional, Periodo AAAAMM."""
    respuesta = requests.get(URL_IPC_INDEC, timeout=60, headers=USER_AGENT)
    respuesta.raise_for_status()
    filas = csv.DictReader(io.StringIO(respuesta.content.decode("latin-1")), delimiter=";")
    mensual = [
        (int(fila["Periodo"][:4]), float(fila["Indice_IPC"].replace(",", ".")))
        for fila in filas
        if fila.get("Codigo") == "0" and fila.get("Region") == "Nacional" and fila.get("Indice_IPC") not in (None, "", "NA")
    ]
    if not mensual:
        raise ValueError(f"no encontré el nivel general nacional; columnas: {filas.fieldnames}")
    return mensual


def ipc_desde_series() -> list[tuple[int, float]]:
    respuesta = requests.get(URL_IPC_SERIES, params={"ids": SERIE_IPC, "limit": 1000, "format": "json"}, timeout=60, headers=USER_AGENT)
    respuesta.raise_for_status()
    return [(int(fecha[:4]), float(valor)) for fecha, valor in respuesta.json()["data"] if valor is not None]


def consultar_ipc() -> tuple[tuple, Indicador]:
    """Prueba las fuentes del IPC en orden y devuelve la primera que responde, con su fuente."""
    try:
        return FUENTE_IPC_INDEC, promediar_por_anio(ipc_desde_indec())
    except (requests.RequestException, ValueError, KeyError) as error:
        print(f"IPC: falló el CSV de INDEC ({error}); pruebo datos.gob.ar")
        return FUENTE_IPC_SERIES, promediar_por_anio(ipc_desde_series())


def consultar_dolar(desde: int) -> tuple[tuple, Indicador]:
    """Promedio anual del dólar oficial (A 3500). El id de la variable se busca por su descripción."""
    variables = requests.get(URL_BCRA, timeout=60, headers=USER_AGENT)
    variables.raise_for_status()
    id_a3500 = next(v["idVariable"] for v in variables.json()["results"] if "3500" in v.get("descripcion", ""))

    diario, offset = [], 0
    while True:
        respuesta = requests.get(
            f"{URL_BCRA}/{id_a3500}",
            params={"desde": f"{desde}-01-01", "hasta": date.today().isoformat(), "limit": 3000, "offset": offset},
            timeout=60,
            headers=USER_AGENT,
        )
        respuesta.raise_for_status()
        detalle = respuesta.json()["results"][0]["detalle"]
        diario += [(int(d["fecha"][:4]), float(d["valor"])) for d in detalle]
        if len(detalle) < 3000:
            return FUENTE_DOLAR, promediar_por_anio(diario)
        offset += 3000


def consultar_pbi() -> tuple[tuple, Indicador]:
    respuesta = requests.get(URL_PBI, params={"format": "json", "per_page": 100}, timeout=60, headers=USER_AGENT)
    respuesta.raise_for_status()
    return FUENTE_PBI, {int(fila["date"]): (float(fila["value"]), None) for fila in respuesta.json()[1] if fila["value"] is not None}


def consultar_gasto_nacional(anios: list[int], token: str) -> tuple[tuple, Indicador]:
    """Gasto devengado de toda la Administración Nacional (todas las jurisdicciones), en pesos."""
    totales = {}
    for anio in anios:
        filas = consultar_credito(anio, token, ["jurisdiccion_id", "credito_devengado"], [])
        totales[anio] = (sum(float(fila["credito_devengado"] or 0) for fila in filas) * PESOS_POR_UNIDAD, None)
    return FUENTE_GASTO_NACIONAL, totales


def formatear_millones(pesos: float) -> str:
    """En millones, con punto de miles y coma decimal: 220.000,0."""
    return f"{pesos / PESOS_POR_UNIDAD:>14,.1f}".replace(",", "_").replace(".", ",").replace("_", ".")


def mostrar(anio: int, gastos: list[Gasto]) -> None:
    por_servicio = defaultdict(float)
    for gasto in gastos:
        por_servicio[(gasto.servicio_id, gasto.servicio)] += gasto.devengado
    print(f"\n=== {anio}: devengado en millones de pesos corrientes ===")
    for (servicio_id, nombre), devengado in sorted(por_servicio.items(), key=lambda item: -item[1]):
        grupo = GRUPOS.get(servicio_id, ("organismo_externo", None))[0]
        print(f"{servicio_id:>4} {nombre[:55]:<55} {grupo:<18} {formatear_millones(devengado)}")


def guardar_fuente(cur: psycopg.Cursor, fuente: tuple) -> int:
    return cur.execute(
        """
        insert into fuente (codigo, nombre, organismo, url, es_oficial) values (%s, %s, %s, %s, %s)
        on conflict (codigo) do update set descargado_en = now()
        returning id
        """,
        fuente,
    ).fetchone()[0]


def guardar_gasto(conexion: psycopg.Connection, gastos_por_anio: dict[int, list[Gasto]]) -> None:
    with conexion.cursor() as cur:
        fuente_gasto = guardar_fuente(cur, FUENTE_PRESUPUESTO)

        servicios = {g.servicio_id: g.servicio for gastos in gastos_por_anio.values() for g in gastos}
        cur.executemany(
            """
            insert into servicio_presupuestario (id, nombre, grupo, camara) values (%s, %s, %s, %s)
            on conflict (id) do update set nombre = excluded.nombre, grupo = excluded.grupo, camara = excluded.camara
            """,
            [(i, nombre, *GRUPOS.get(i, ("organismo_externo", None))) for i, nombre in servicios.items()],
        )

        for anio, gastos in gastos_por_anio.items():
            # Reemplaza el año entero: si un servicio o inciso desaparece de la fuente, desaparece de la base.
            cur.execute("delete from gasto where anio = %s", (anio,))
            cur.executemany(
                """
                insert into gasto (anio, servicio_id, inciso_id, inciso, credito_vigente, credito_devengado, credito_pagado, fuente_id)
                values (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(anio, g.servicio_id, g.inciso_id, g.inciso, g.vigente, g.devengado, g.pagado, fuente_gasto) for g in gastos],
            )
            print(f"{anio}: {len(gastos)} filas de gasto")


def guardar_indicador(conexion: psycopg.Connection, indicador: str, fuente: tuple, valores: Indicador) -> None:
    with conexion.cursor() as cur:
        fuente_id = guardar_fuente(cur, fuente)
        cur.executemany(
            """
            insert into indicador_anual (anio, indicador, valor, periodos, fuente_id) values (%s, %s, %s, %s, %s)
            on conflict (anio, indicador) do update
              set valor = excluded.valor, periodos = excluded.periodos, fuente_id = excluded.fuente_id
            """,
            [(anio, indicador, valor, periodos, fuente_id) for anio, (valor, periodos) in valores.items()],
        )
    conexion.commit()
    print(f"{indicador}: {len(valores)} años ({min(valores)}-{max(valores)}) desde {fuente[3]}")


def guardar_indicadores(conexion: psycopg.Connection, anios: list[int], token: str | None) -> None:
    """Cada indicador por separado: si uno falla, avisa y sigue con el resto."""
    consultas = {
        "ipc": consultar_ipc,
        "dolar_oficial": lambda: consultar_dolar(min(anios)),
        "pbi_nominal": consultar_pbi,
    }
    if token:
        consultas["gasto_administracion_nacional"] = lambda: consultar_gasto_nacional(anios, token)
    for indicador, consultar in consultas.items():
        try:
            guardar_indicador(conexion, indicador, *consultar())
        except (requests.RequestException, RuntimeError, ValueError, KeyError, IndexError, StopIteration) as error:
            conexion.rollback()
            print(f"{indicador}: no se pudo traer ({error}). Reintentá con --solo-indicadores.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--anios", type=int, nargs="+", default=[date.today().year])
    parser.add_argument("--sin-guardar", action="store_true", help="solo mostrar el resumen, sin tocar la base")
    parser.add_argument("--solo-indicadores", action="store_true", help="cargar solo IPC, dólar, PBI y gasto del Estado")
    args = parser.parse_args()

    token = os.environ.get("PRESUPUESTO_ABIERTO_TOKEN")
    if args.solo_indicadores:
        with psycopg.connect(os.environ["DATABASE_URL"]) as conexion:
            guardar_indicadores(conexion, args.anios, token)
        return

    if not token:
        raise SystemExit("Falta PRESUPUESTO_ABIERTO_TOKEN. Pedilo gratis en https://www.presupuestoabierto.gob.ar/sici/api-pac")

    gastos_por_anio = {anio: consultar_gasto(anio, token) for anio in args.anios}
    for anio, gastos in gastos_por_anio.items():
        mostrar(anio, gastos)
    if args.sin_guardar:
        return

    with psycopg.connect(os.environ["DATABASE_URL"]) as conexion:
        guardar_gasto(conexion, gastos_por_anio)
        conexion.commit()
        guardar_indicadores(conexion, args.anios, token)


if __name__ == "__main__":
    main()
