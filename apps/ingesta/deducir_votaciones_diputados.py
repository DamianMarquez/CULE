"""Deduce qué proyecto se votó en las actas de Diputados que solo traen el tema, sin expediente ni Orden del Día.

Compara el título del acta con los proyectos de ley que la Cámara consideró en esa sesión, según los datos abiertos de
Diputados. Las palabras raras pesan más que las comunes, y los proyectos de una misma Orden del Día cuentan como uno.
Solo se queda con un proyecto si cubre buena parte del título y le saca ventaja clara al siguiente; si no, no pone nada.

El resultado es una deducción, no un dato oficial. Para saber cuánto acierta, hace lo mismo con las votaciones que ya
tienen su proyecto por el número del título, y muestra en cuántas coincide.

No baja nada. Lee la hoja 05 de la validación y escribe en tramite.votacion_deducida (0018_votaciones_deducidas.sql).
Hay que volver a correrlo después de cargar votaciones o cargar_tramite_diputados.py.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/deducir_votaciones_diputados.py --sin-guardar   # solo muestra cuánto acierta y cuántas resuelve
  python apps/ingesta/deducir_votaciones_diputados.py

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass

import psycopg
from psycopg.rows import dict_row

from tramite_comun import MESES, conectar
from validar_datos import CONSULTAS, leer_consulta
from votaciones_comun import clave

COINCIDENCIA_MINIMA = 0.40
VENTAJA_MINIMA = 0.15
SIN_NUMERO = {"solo título", "nombra una ley"}
# Fechas, expedientes y Órdenes del Día: sus números no dicen el tema, y el año haría coincidir proyectos cualquiera.
SIN_TEMA = re.compile(
    rf"\b\d{{1,2}} de (?:{'|'.join(MESES)})(?: del? \d{{4}})?"
    r"|\b\d{1,5}\s*-\s*[a-z]{1,4}\s*-\s*\d{2,4}\b"
    r"|\b(?:o\.?\s?d\.?|[oó]rden(?:es)? del d[ií]a)\s*(?:n[°º.]*\s*)?\d+",
    re.I,
)
# Palabras del trámite y del idioma, que no dicen de qué trata el proyecto.
VACIAS = set(
    "votacion general particular proyecto proyectos ley leyes orden dia expediente dictamen resolucion resoluciones"
    " declaracion declaraciones mayoria minoria articulo articulos titulo capitulo inciso sobre para por con del los"
    " las una uno que sus sin nacional nacion modificacion modificaciones establecese regimen creacion".split()
)

# Los proyectos de ley que se consideraron cada día, con el texto que dice de qué tratan.
CONSIDERADOS = """
  select m.fecha, p.proyecto_id, p.expediente, concat_ws(' ', p.titulo, l.texto) as texto
    from (select distinct proyecto_id, fecha from tramite.movimiento_diputados
           where fecha is not null and movimiento ~* '^\\s*(consideraci[oó]n|sanci[oó]n)') m
    join tramite.proyecto_diputados p using (proyecto_id)
    left join lateral (
      select string_agg(concat_ws(' ', ley.titulo, ley.resumen), ' ') as texto
        from tramite.ley_buscador_diputados b join ley on ley.numero = b.ley_numero
       where b.id_buscador = substring(p.proyecto_id from '\\d+')::int
    ) l on true
   where p.tipo in ('LEY', 'MENSAJE Y PROYECTO DE LEY', 'MENSAJE')
"""
# Los días de cada sesión: el de la sesión, el de la votación y, si se votó de madrugada, el anterior.
DIAS = """
  select v.acta_id, array[s.fecha, h.hora::date, (h.hora - interval '12 hours')::date] as dias
    from votacion v join sesion s on s.id = v.sesion_id
   cross join lateral (select v.fecha_hora at time zone 'America/Argentina/Buenos_Aires' as hora) h
   where v.camara = 'diputados'
"""


@dataclass
class Deduccion:
    proyectos: list[str]     # proyecto_id de todos los que se trataron juntos
    expedientes: set[str]
    coincidencia: float
    ventaja: float


def palabras(texto: str) -> set[str]:
    """Las que dicen el tema, en singular; de los números quedan los de ley (26.589 -> 26589) y los años."""
    tema = re.sub(r"(?<=\d)\.(?=\d{3})", "", SIN_TEMA.sub(" ", texto))
    temas = {p.removesuffix("s") for p in clave(tema).split() if len(p) > 2 and p not in VACIAS}
    return temas | set(re.findall(r"\b\d{4,5}\b", tema))


def juntar_por_orden_del_dia(conexion: psycopg.Connection) -> dict[str, str]:
    """proyecto_id -> uno que representa a todos los que comparten alguna Orden del Día con él."""
    padre: dict[str, str] = {}

    def raiz(proyecto: str) -> str:
        while padre.setdefault(proyecto, proyecto) != proyecto:
            proyecto = padre[proyecto]
        return proyecto

    ordenes = conexion.execute(
        "select array_agg(distinct proyecto_id) from tramite.dictamen_diputados"
        " where tipo ilike 'orden del d%' and numero is not null and fecha is not null group by numero, fecha"
    )
    for (proyectos,) in ordenes:
        for proyecto in proyectos[1:]:
            padre[raiz(proyecto)] = raiz(proyectos[0])
    return {proyecto: raiz(proyecto) for proyecto in padre}


class Considerados:
    def __init__(self, conexion: psycopg.Connection) -> None:
        self.grupo = juntar_por_orden_del_dia(conexion)
        self.por_dia: dict = defaultdict(set)
        self.palabras: dict[str, set[str]] = {}
        self.expediente: dict[str, str] = {}
        for dia, proyecto, expediente, texto in conexion.execute(CONSIDERADOS):
            self.por_dia[dia].add(proyecto)
            self.palabras[proyecto] = palabras(texto)
            self.expediente[proyecto] = expediente
        self.apariciones = Counter(p for texto in self.palabras.values() for p in texto)

    def peso(self, buscadas: set[str]) -> float:
        return sum(math.log((len(self.palabras) + 1) / (self.apariciones[p] + 1)) for p in buscadas)

    def deducir(self, titulo: str, dias: list) -> list[Deduccion]:
        """Un título de varios renglones puede traer un proyecto en cada uno: si todos los que tienen tema llevan a alguno,
        van todos. Si no, se toma el título entero."""
        por_renglon = [self.deducir_uno(r, dias) for r in titulo.splitlines() if palabras(r)]
        if por_renglon and all(por_renglon):
            return list({tuple(d.proyectos): d for d in por_renglon}.values())
        entero = self.deducir_uno(titulo, dias)
        return [entero] if entero else []

    def deducir_uno(self, titulo: str, dias: list) -> Deduccion | None:
        buscadas = palabras(titulo)
        total = self.peso(buscadas)
        if not total:
            return None
        grupos = defaultdict(list)
        for proyecto in set().union(*(self.por_dia.get(dia, ()) for dia in dias)):
            grupos[self.grupo.get(proyecto, proyecto)].append(proyecto)
        puntajes = sorted(
            ((max(self.peso(buscadas & self.palabras[p]) for p in juntos) / total, sorted(juntos))
             for juntos in grupos.values()),
            reverse=True,
        )
        if not puntajes:
            return None
        coincidencia, proyectos = puntajes[0]
        ventaja = coincidencia - (puntajes[1][0] if len(puntajes) > 1 else 0)
        if coincidencia < COINCIDENCIA_MINIMA or ventaja < VENTAJA_MINIMA:
            return None
        return Deduccion(proyectos, {self.expediente[p] for p in proyectos}, coincidencia, ventaja)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sin-guardar", action="store_true", help="solo mostrar el resultado")
    args = parser.parse_args()

    with conectar() as conexion:
        considerados = Considerados(conexion)
        dias = dict(conexion.execute(DIAS).fetchall())
        hoja_05 = leer_consulta(CONSULTAS / "05_votaciones.sql").sql
        votaciones = [
            v for v in conexion.cursor(row_factory=dict_row).execute(hoja_05)
            if v["camara"] == "diputados" and v["que_trae_el_titulo"] != "moción"
        ]

        deducidas: dict[int, list[Deduccion]] = {}
        por_anio: dict[int, Counter] = defaultdict(Counter)
        distintas = []
        for votacion in votaciones:
            por_numero = votacion["expedientes"] and votacion["deducido_coincidencia"] is None
            if not por_numero and votacion["que_trae_el_titulo"] not in SIN_NUMERO:
                continue
            deducciones = considerados.deducir(votacion["titulo"], dias[votacion["acta_id"]])
            cuenta = por_anio[votacion["anio"]]
            if not por_numero:
                cuenta["resueltas" if deducciones else "sin resolver"] += 1
                if deducciones:
                    deducidas[votacion["acta_id"]] = deducciones
            elif deducciones:
                por_tema = set().union(*(d.expedientes for d in deducciones))
                acierta = bool(por_tema & set(votacion["expedientes"].split(", ")))
                cuenta["aciertos" if acierta else "errores"] += 1
                if not acierta:
                    distintas.append(f"{votacion['acta_id']}: {votacion['titulo'][:80]} | por número"
                                     f" {votacion['expedientes'][:60]} | por tema {', '.join(sorted(por_tema))[:60]}")

        print("Año   Resueltas  Sin resolver | Control: aciertos  errores")
        for anio, c in sorted(por_anio.items()):
            print(f"{anio}  {c['resueltas']:9}  {c['sin resolver']:12} | {c['aciertos']:17}  {c['errores']:7}")
        total = sum(por_anio.values(), Counter())
        print(f"Total {total['resueltas']:9}  {total['sin resolver']:12} | {total['aciertos']:17}  {total['errores']:7}")
        for distinta in distintas:
            print(f"Error de control en el acta {distinta}")
        if args.sin_guardar:
            return

        with conexion.cursor() as cur:
            cur.execute("truncate tramite.votacion_deducida")
            cur.executemany(
                "insert into tramite.votacion_deducida (acta_id, proyecto_id, coincidencia, ventaja) values (%s, %s, %s, %s)",
                [(acta, proyecto, d.coincidencia, d.ventaja)
                 for acta, deducciones in deducidas.items() for d in deducciones for proyecto in d.proyectos],
            )
    print("Guardado en tramite.votacion_deducida.")


if __name__ == "__main__":
    main()
