"""Primera consulta a Presupuesto Abierto: qué gasta el Poder Legislativo Nacional, por servicio e inciso.

No escribe en la base. Sirve para confirmar el formato real de la API antes de armar la migración del gasto:
qué servicios entran en la jurisdicción (Senado, Diputados, Biblioteca, etc.) y cuánto devengó cada uno.

Fuente (oficial): Presupuesto Abierto, Ministerio de Economía. https://www.presupuestoabierto.gob.ar/api/
El token es gratuito: https://www.presupuestoabierto.gob.ar/sici/api-pac

Uso:
  export PRESUPUESTO_ABIERTO_TOKEN=...
  python apps/ingesta/explorar_presupuesto_abierto.py --anios 2024 2025 2026

Deja la respuesta cruda en apps/ingesta/.cache/presupuesto_abierto_<año>.json para revisarla.
"""

import argparse
import json
import os
from collections import defaultdict
from datetime import date
from pathlib import Path

import requests

URL_CREDITO = "https://www.presupuestoabierto.gob.ar/api/v1/credito"
CACHE = Path(__file__).parent / ".cache"
JURISDICCION_PODER_LEGISLATIVO = "1"

# Nombres de columnas según la documentación pública de la API; si alguno no existe, la API lo dice en el error.
COLUMNAS = [
    "impacto_presupuestario_anio",
    "jurisdiccion_id",
    "jurisdiccion_desc",
    "servicio_id",
    "servicio_desc",
    "inciso_id",
    "inciso_desc",
    "credito_presupuestado",
    "credito_vigente",
    "credito_devengado",
    "credito_pagado",
]


def consultar(anio: int, token: str) -> list[dict]:
    cuerpo = {
        "title": f"Cule.ar - Poder Legislativo {anio}",
        "ejercicios": [anio],
        "columns": COLUMNAS,
        "filters": [{"column": "jurisdiccion_id", "operator": "equal", "value": JURISDICCION_PODER_LEGISLATIVO}],
    }
    # La documentación pide un token Bearer; algunas guías lo mandan sin prefijo. Se prueban las dos formas.
    for autorizacion in (f"Bearer {token}", token):
        respuesta = requests.post(
            URL_CREDITO,
            params={"format": "json"},
            json=cuerpo,
            headers={"Authorization": autorizacion, "User-Agent": "cule-ar-cargador"},
            timeout=120,
        )
        if respuesta.status_code != 401:
            break
    if not respuesta.ok:
        raise SystemExit(f"{anio}: HTTP {respuesta.status_code}\n{respuesta.text[:2000]}")

    CACHE.mkdir(exist_ok=True)
    (CACHE / f"presupuesto_abierto_{anio}.json").write_text(respuesta.text, encoding="utf-8")
    return respuesta.json()


def millones(valor: float) -> str:
    return f"{valor / 1_000_000:>14,.1f}".replace(",", "_").replace(".", ",").replace("_", ".")


def resumir(anio: int, filas: list[dict]) -> None:
    devengado = defaultdict(float)
    vigente = defaultdict(float)
    incisos = defaultdict(float)
    for fila in filas:
        servicio = f"{fila['servicio_id']} {fila['servicio_desc']}"
        devengado[servicio] += float(fila["credito_devengado"] or 0)
        vigente[servicio] += float(fila["credito_vigente"] or 0)
        incisos[f"{fila['inciso_id']} {fila['inciso_desc']}"] += float(fila["credito_devengado"] or 0)

    print(f"\n=== {anio}: {len(filas)} filas. Montos en millones de pesos corrientes ===")
    print(f"{'Servicio':<60} {'Vigente':>14} {'Devengado':>14}")
    for servicio in sorted(devengado, key=devengado.get, reverse=True):
        print(f"{servicio[:60]:<60} {millones(vigente[servicio])} {millones(devengado[servicio])}")
    print(f"\n{'Inciso (devengado, toda la jurisdicción)':<60}")
    for inciso in sorted(incisos, key=incisos.get, reverse=True):
        print(f"{inciso[:60]:<60} {'':>14} {millones(incisos[inciso])}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--anios", type=int, nargs="+", default=[date.today().year])
    args = parser.parse_args()

    token = os.environ.get("PRESUPUESTO_ABIERTO_TOKEN")
    if not token:
        raise SystemExit("Falta PRESUPUESTO_ABIERTO_TOKEN. Pedilo gratis en https://www.presupuestoabierto.gob.ar/sici/api-pac")

    for anio in args.anios:
        filas = consultar(anio, token)
        if filas and not all(columna in filas[0] for columna in ("servicio_id", "inciso_id", "credito_devengado")):
            print(f"{anio}: la respuesta no trae las columnas esperadas. Primera fila:\n{json.dumps(filas[0], indent=2)}")
            continue
        resumir(anio, filas)


if __name__ == "__main__":
    main()
