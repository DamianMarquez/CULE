"""Después de cada carga: recalcula los resúmenes del tablero (supabase/migrations/0010_resumenes.sql) y marca que hay datos
nuevos (0011_version_datos.sql), para que el sitio vuelva a generar lo que muestra.

Los scripts de carga lo hacen solos al terminar. Correrlo a mano solo hace falta después de tocar datos desde el panel de
Supabase:

    python resumenes.py
"""

import os

import psycopg


def refrescar_resumenes(conexion: psycopg.Connection) -> None:
    """Para cargas que tocan votaciones o leyes: recalcula los resúmenes (y marca la versión)."""
    print("Recalculando los resúmenes del tablero...", flush=True)
    conexion.execute("select refrescar_resumenes()")
    conexion.commit()
    print("Resúmenes al día.")


def marcar_datos_nuevos(conexion: psycopg.Connection) -> None:
    """Para cargas que no entran en los resúmenes (gasto, dólar, mandatos, viajes): solo marca la versión."""
    conexion.execute("select marcar_datos_nuevos()")
    conexion.commit()
    print("Datos nuevos marcados: el sitio los va a mostrar en unos minutos.")


if __name__ == "__main__":
    with psycopg.connect(os.environ["DATABASE_URL"]) as conexion:
        refrescar_resumenes(conexion)
