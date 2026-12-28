"""Carga en el Postgres local los expedientes del Senado de 2025 en adelante, sin pedirle nada al sitio del Senado.

Fuente: el repositorio público de la Prosecretaría Parlamentaria del Senado en GitHub (hsn-sistema-legislativo), que
publica en JSON lo que ella misma saca de www.senado.gob.ar y actualiza dos veces por día. Trae unos 5.000 expedientes con
autores, giros con fechas, Órdenes del Día y número de ley. No declara licencia: antes de publicar datos tomados de acá
en Cule.ar, confirmarlo con ellos. Cada expediente guarda su link a la ficha oficial, para verificarlo.

Va a las mismas tablas que cargar_tramite_senado.py (esquema tramite, migración 0011_tramite.sql). Lo que ya se bajó de la
ficha oficial no se toca, y lo que entra por acá queda sin ficha_bajada_en: si algún día se puede bajar la ficha, la
reemplaza. Se puede correr las veces que haga falta.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_tramite_senado_prosecretaria.py
  python apps/ingesta/cargar_tramite_senado_prosecretaria.py --sin-guardar   # solo baja y muestra el resumen

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import re

import requests

from tramite_comun import anotar_carga, conectar, fecha_dia_mes_anio, numero
from votaciones_comun import USER_AGENT

REPOSITORIO = "https://github.com/Prosecretaria-Parlamentaria-HSN/hsn-sistema-legislativo"
DATOS = "https://raw.githubusercontent.com/Prosecretaria-Parlamentaria-HSN/hsn-sistema-legislativo/main/data/"
FICHA = re.compile(r"/verExp/(\d+)\.(\d{2})/([A-Z0-9]+)/([A-Z0-9]+)$")

Clave = tuple[str, int, int, str]  # origen, número, año y tipo: la clave de tramite.expediente_senado


def bajar(archivo: str) -> list[dict]:
    respuesta = requests.get(DATOS + archivo, timeout=120, headers=USER_AGENT)
    respuesta.raise_for_status()
    return respuesta.json()


def clave_del_link(url: str) -> Clave:
    """La clave sale del link oficial y no del campo 'anio', que tiene errores (el 854/97 figura como 2097)."""
    encontrada = FICHA.search(url)
    if not encontrada:
        raise ValueError(f"link de expediente que no reconozco: {url}")
    num, anio, origen, tipo = encontrada.groups()
    return origen, int(num), int(anio) + (1900 if int(anio) >= 80 else 2000), tipo


def giros_de(proyecto: dict) -> list[tuple]:
    """(orden, comisión, ingreso, egreso). Los expedientes más nuevos traen la comisión sin fechas."""
    giros = proyecto.get("giros") or [(comision, "", "") for comision in proyecto["comisiones"]]
    return [(orden, comision, fecha_dia_mes_anio(ingreso or ""), fecha_dia_mes_anio(egreso or ""))
            for orden, (comision, ingreso, egreso) in enumerate(giros, 1)]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sin-guardar", action="store_true", help="solo bajar y mostrar el resumen")
    args = parser.parse_args()

    proyectos = {clave_del_link(p["url"]): p for p in bajar("proyectos.json")}
    ordenes = {
        (*clave_del_link(e["url"]), od["nro_od"], od["anio_od"]) for od in bajar("od.json") for e in od["expedientes"]
    }
    # Una Orden del Día puede nombrar un expediente viejo que no está en el listado: se guarda solo con su número.
    solo_en_ordenes = {orden[:4] for orden in ordenes} - proyectos.keys()
    leyes = {p["ley_numero"] for p in proyectos.values() if p.get("ley_numero")}
    print(f"{len(proyectos)} expedientes ({sum(c[3] == 'PL' for c in proyectos)} proyectos de ley), {len(ordenes)}"
          f" Órdenes del Día por expediente, {len(leyes)} leyes")
    if args.sin_guardar:
        return

    with conectar() as conexion, conexion.cursor() as cur:
        con_ficha = set(cur.execute(
            "select origen, numero, anio, tipo from tramite.expediente_senado where ficha_bajada_en is not null"
        ).fetchall())
        nuevos = {c: p for c, p in proyectos.items() if c not in con_ficha}
        cur.executemany(
            """
            insert into tramite.expediente_senado (origen, numero, anio, tipo, fecha_mesa_entradas, extracto, tipo_nombre,
                                                   autores, dae, fecha_archivo, ley_numero)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (origen, numero, anio, tipo) do update set
              fecha_mesa_entradas = coalesce(excluded.fecha_mesa_entradas, expediente_senado.fecha_mesa_entradas),
              extracto = excluded.extracto, tipo_nombre = excluded.tipo_nombre, autores = excluded.autores,
              dae = excluded.dae, fecha_archivo = excluded.fecha_archivo, ley_numero = excluded.ley_numero
            """,
            [(*c, fecha_dia_mes_anio(p["fecha"] or ""), p["extracto"], p["tipo_label"], p["autores"], p["dae"],
              fecha_dia_mes_anio(p["fecha_archivo"] or ""), numero(p["ley_numero"])) for c, p in nuevos.items()],
        )
        cur.executemany(
            "insert into tramite.expediente_senado (origen, numero, anio, tipo) values (%s, %s, %s, %s)"
            " on conflict do nothing",
            list(solo_en_ordenes),
        )
        cur.executemany(
            "delete from tramite.giro_senado where (origen, numero, anio, tipo) = (%s, %s, %s, %s)", list(nuevos))
        cur.executemany(
            """
            insert into tramite.giro_senado (origen, numero, anio, tipo, posicion, orden, comision, fecha_ingreso,
                                             fecha_egreso)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [(*c, i, *giro) for c, p in nuevos.items() for i, giro in enumerate(giros_de(p), 1)],
        )
        cur.executemany(
            """
            insert into tramite.orden_del_dia_senado (origen, numero, anio, tipo, od_numero, od_anio)
            values (%s, %s, %s, %s, %s, %s) on conflict do nothing
            """,
            list(ordenes),
        )
        anotar_carga(cur, "senado_prosecretaria", "Prosecretaría Parlamentaria del Senado · Sistema Legislativo",
                     REPOSITORIO, len(proyectos))
    print(f"Guardado en el esquema tramite: {len(nuevos)} expedientes ({len(con_ficha & proyectos.keys())} ya tenían la"
          " ficha oficial y quedaron como estaban).")


if __name__ == "__main__":
    main()
