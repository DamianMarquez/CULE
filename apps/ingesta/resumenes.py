"""Recalcula los resúmenes precalculados del tablero (supabase/migrations/0010_resumenes.sql).

Las cargas de votaciones y de leyes lo hacen solas al terminar. Correrlo a mano solo hace falta después de aplicar la
migración o de tocar datos desde el panel de Supabase:

    python resumenes.py
"""

import os

import psycopg


def refrescar_resumenes(conexion: psycopg.Connection) -> None:
    print("Recalculando los resúmenes del tablero...", flush=True)
    conexion.execute("select refrescar_resumenes()")
    conexion.commit()
    print("Resúmenes al día.")


if __name__ == "__main__":
    with psycopg.connect(os.environ["DATABASE_URL"]) as conexion:
        refrescar_resumenes(conexion)
