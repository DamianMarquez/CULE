"""Carga en el Postgres local de qué proyecto salió cada ley, desde páginas guardadas del buscador de Diputados.

El sitio de Diputados no acepta programas, así que este script no le pide nada: lee las páginas que guardaste a mano.
  1. Abrí https://www.hcdn.gob.ar/proyectos/buscador/?estado=ley&fecha_desde=2007-01-01&fecha_hasta=2015-03-04
  2. Guardá cada página como "Página web, completa" (con "solo HTML" quedan vacías) en docs/sites, con los nombres
     leyes-01.html, leyes-02.html, ...

Va a la tabla tramite.ley_buscador_diputados (migración 0015_leyes_buscador_diputados.sql). Se puede correr las veces que
haga falta, también con parte de las páginas: reemplaza todo lo anterior y avisa cuáles faltan.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_leyes_buscador.py
  python apps/ingesta/cargar_leyes_buscador.py --sin-guardar            # solo lee y muestra el resumen
  python apps/ingesta/cargar_leyes_buscador.py --carpeta otra/carpeta

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import re
from pathlib import Path

from tramite_comun import anotar_carga, conectar, texto_plano

BUSCADOR = "https://www.hcdn.gob.ar/proyectos/buscador/"
CARPETA = Path(__file__).parents[2] / "docs" / "sites"
PAGINA = re.compile(r"(\d[\d.]*) Proyectos? Encontrados?.*?Página (\d+) de (\d+)", re.S)
RESULTADO = re.compile(r"<article\b.*?</article>", re.S)
EXPEDIENTE = re.compile(r'aria-label="Expediente ([^"]+)"')
ID_BUSCADOR = re.compile(r"[?&;]proyecto=pap-(\d+)")
LEY = re.compile(r"\bLey (\d{2}\.?\d{3})\b")
INICIADO = re.compile(r"Iniciado en (Diputados|Senado)")

Fila = tuple[int, int, str, str]  # ley, id del buscador, expediente y cámara de inicio


def leer_resultado(resultado: str, archivo: str) -> Fila:
    # El número de ley y la cámara van en etiquetas propias: el título puede nombrar otras leyes.
    etiquetas = [texto_plano(e) for e in re.findall(r"<span[^>]*>([^<]*)</span>", resultado)]
    ley = next(filter(None, map(LEY.fullmatch, etiquetas)), None)
    iniciado = next(filter(None, map(INICIADO.fullmatch, etiquetas)), None)
    expediente = EXPEDIENTE.search(resultado)
    id_buscador = ID_BUSCADOR.search(resultado)
    if not (ley and iniciado and expediente and id_buscador):
        raise ValueError(f"{archivo}: resultado que no reconozco: {' '.join(texto_plano(resultado).split())[:200]}")
    return int(ley[1].replace(".", "")), int(id_buscador[1]), expediente[1], iniciado[1].lower()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--carpeta", type=Path, default=CARPETA, help="dónde están las páginas (por defecto, docs/sites)")
    parser.add_argument("--sin-guardar", action="store_true", help="solo leer las páginas y mostrar el resumen")
    args = parser.parse_args()

    filas: set[Fila] = set()
    leidas: dict[int, str] = {}
    total_paginas = 0
    for archivo in sorted(args.carpeta.glob("leyes-*.html")):
        contenido = archivo.read_text(encoding="utf-8")
        encabezado = PAGINA.search(texto_plano(contenido))
        if not encabezado:
            print(f"Revisar: {archivo.name} no tiene resultados. Guardala de nuevo como \"Página web, completa\".")
            continue
        pagina, total_paginas = int(encabezado[2]), int(encabezado[3])
        if pagina in leidas:
            print(f"Revisar: {archivo.name} es la página {pagina}, igual que {leidas[pagina]}.")
        leidas[pagina] = archivo.name
        filas |= {leer_resultado(resultado, archivo.name) for resultado in RESULTADO.findall(contenido)}
    if not leidas:
        raise SystemExit(f"No encontré páginas con resultados (leyes-01.html, ...) en {args.carpeta}")

    faltan = [pagina for pagina in range(1, total_paginas + 1) if pagina not in leidas]
    print(f"{len(leidas)} de {total_paginas} páginas: {len(filas)} proyectos, {len({f[0] for f in filas})} leyes")
    if faltan:
        print(f"Faltan las páginas: {', '.join(map(str, faltan))}")
    if args.sin_guardar:
        return

    with conectar() as conexion, conexion.cursor() as cur:
        cur.execute("truncate tramite.ley_buscador_diputados")
        cur.executemany(
            "insert into tramite.ley_buscador_diputados (ley_numero, id_buscador, expediente, camara_inicio)"
            " values (%s, %s, %s, %s)",
            list(filas),
        )
        anotar_carga(cur, "leyes_buscador_diputados", "Diputados · Buscador de proyectos", BUSCADOR, len(filas))
    print("Guardado en el esquema tramite.")


if __name__ == "__main__":
    main()
