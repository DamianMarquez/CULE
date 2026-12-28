"""Carga en el Postgres local de qué proyecto salió cada ley, desde páginas guardadas del buscador de Diputados.

El sitio de Diputados no acepta programas, así que este script no baja nada: las páginas las guardás vos con el navegador
y él las lee. Con --abrir te va abriendo de a una las que faltan:
  1. Se abre la página en tu navegador. Esperá a que aparezca la lista.
  2. Guardala con Cmd+S como "Página web, completa" (con "solo HTML" queda vacía) en docs/sites/leyes. El nombre no
     importa: el número de página se lee de adentro.
  3. Volvé a la Terminal y apretá Enter para la siguiente. Se puede cortar y seguir otro día.

Va a la tabla tramite.ley_buscador_diputados (migración 0015_leyes_buscador_diputados.sql). Se puede correr las veces que
haga falta, también con parte de las páginas: suma lo nuevo a lo ya cargado y avisa cuáles faltan.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_leyes_buscador.py --abrir         # abre en el navegador las páginas que faltan (sin base)
  python apps/ingesta/cargar_leyes_buscador.py --sin-guardar   # solo lee y muestra el resumen
  python apps/ingesta/cargar_leyes_buscador.py                 # lee las páginas y las carga
Con --desde y --hasta cambia el rango de fechas de ingreso; usá otra --carpeta para cada rango.

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import re
import webbrowser
from dataclasses import dataclass, field
from pathlib import Path

from tramite_comun import anotar_carga, conectar, texto_plano

BUSCADOR = "https://www.hcdn.gob.ar/proyectos/buscador/"
CARPETA = Path(__file__).parents[2] / "docs" / "sites" / "leyes"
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


@dataclass
class Lectura:
    filas: set[Fila] = field(default_factory=set)
    paginas: dict[int, str] = field(default_factory=dict)  # página -> archivo
    total: int = 1  # hasta leer una página no se sabe cuántas hay
    avisos: list[str] = field(default_factory=list)

    @property
    def faltan(self) -> list[int]:
        return [pagina for pagina in range(1, self.total + 1) if pagina not in self.paginas]


def leer_carpeta(carpeta: Path) -> Lectura:
    lectura = Lectura()
    for archivo in sorted(carpeta.glob("*.htm*")):
        contenido = archivo.read_text(encoding="utf-8")
        encabezado = PAGINA.search(texto_plano(contenido))
        if not encabezado:
            lectura.avisos.append(f"{archivo.name} no tiene resultados: guardala de nuevo como \"Página web, completa\"")
            continue
        pagina, lectura.total = int(encabezado[2]), int(encabezado[3])
        if pagina in lectura.paginas:
            lectura.avisos.append(f"{archivo.name} es la página {pagina}, igual que {lectura.paginas[pagina]}")
        lectura.paginas[pagina] = archivo.name
        lectura.filas |= {leer_resultado(resultado, archivo.name) for resultado in RESULTADO.findall(contenido)}
    return lectura


def abrir_las_que_faltan(carpeta: Path, busqueda: str) -> None:
    carpeta.mkdir(parents=True, exist_ok=True)
    print(f"Guardá cada página con Cmd+S, como \"Página web, completa\", en:\n  {carpeta}")
    while faltan := leer_carpeta(carpeta).faltan:
        webbrowser.open(f"{busqueda}&pagina={faltan[0]}")
        respuesta = input(f"Página {faltan[0]} abierta, faltan {len(faltan)}. Enter cuando la guardaste, o S para salir: ")
        if respuesta.strip().lower() == "s":
            break


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--carpeta", type=Path, default=CARPETA, help="dónde están las páginas (por defecto, docs/sites/leyes)")
    parser.add_argument("--desde", default="2007-01-01", help="fecha de ingreso desde la que buscar, con --abrir")
    parser.add_argument("--hasta", default="2015-03-04", help="fecha de ingreso hasta la que buscar, con --abrir")
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--abrir", action="store_true", help="abrir en el navegador, de a una, las páginas que faltan guardar")
    modo.add_argument("--sin-guardar", action="store_true", help="solo leer las páginas y mostrar el resumen")
    args = parser.parse_args()

    if args.abrir:
        abrir_las_que_faltan(args.carpeta, f"{BUSCADOR}?estado=ley&fecha_desde={args.desde}&fecha_hasta={args.hasta}")
    lectura = leer_carpeta(args.carpeta)
    for aviso in lectura.avisos:
        print(f"Revisar: {aviso}.")
    if not lectura.paginas:
        raise SystemExit(f"No encontré páginas con resultados en {args.carpeta}")
    print(f"{len(lectura.paginas)} de {lectura.total} páginas: {len(lectura.filas)} proyectos,"
          f" {len({fila[0] for fila in lectura.filas})} leyes")
    if lectura.faltan:
        print(f"Faltan las páginas: {', '.join(map(str, lectura.faltan))}")
    if args.abrir or args.sin_guardar:
        return

    with conectar() as conexion, conexion.cursor() as cur:
        cur.executemany(
            "insert into tramite.ley_buscador_diputados (ley_numero, id_buscador, expediente, camara_inicio)"
            " values (%s, %s, %s, %s) on conflict (ley_numero, id_buscador) do update set"
            " expediente = excluded.expediente, camara_inicio = excluded.camara_inicio",
            list(lectura.filas),
        )
        anotar_carga(cur, "leyes_buscador_diputados", "Diputados · Buscador de proyectos", BUSCADOR, len(lectura.filas))
    print("Guardado en el esquema tramite.")


if __name__ == "__main__":
    main()
