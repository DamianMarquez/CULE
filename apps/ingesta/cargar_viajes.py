"""Carga en Supabase los viajes de los diputados pagados por la cámara (migración 0009_viajes.sql):
  - misiones oficiales al exterior (tabla mision_oficial), desde 2015;
  - viajes dentro del país (tabla viaje_nacional), desde 2018.

Fuente (oficial): datos abiertos HCDN, datasets "Misiones Oficiales" y "Viajes Nacionales"
(datos.hcdn.gob.ar/dataset/misiones-oficiales y /viajes-nacionales). Un CSV por año, semestre o trimestre, y cada uno
con su formato: cambian los nombres de las columnas, las fechas ('2026-3-9', '8/1/2018', 'jun-26', '2022 - ENERO') y
el orden del nombre ('APELLIDO, NOMBRE', 'APELLIDO NOMBRE', 'DIP. NOMBRE APELLIDO').
  - Misiones: una fila por diputado y viaje, con motivo, quién invita, lugar y viáticos (texto libre). Hay filas de
    relleno ('NO SE REALIZARON VIAJES...'), viajes de funcionarios de la cámara y archivos repetidos (los dos semestres
    de 2020 y de 2021 traen lo mismo): no se cargan.
  - Viajes nacionales: un pasaje (tramo de ida o de vuelta) por fila, con el mes, aéreo o terrestre, origen y
    destino. En 2018 y 2019 no hay mes: se toma el semestre del archivo. Se guardan agrupados: cuántos tramos hizo
    cada uno por mes, tipo, origen y destino.

Cada viaje se une con quien votó en esa época por nombre, sin importar el orden de las palabras. Si el nombre no
alcanza y el archivo trae el id del diputado (2015-2019), se usa el id vía la tabla mandato (corré antes
cargar_mandatos.py); no va primero porque en 2019 hay ids que son de otro diputado. Los que no se pueden unir sin
dudas se guardan igual (sin legislador) y se resumen al final.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso:
  python apps/ingesta/cargar_viajes.py --sin-guardar          # baja, une y muestra el resumen
  python apps/ingesta/cargar_viajes.py                        # carga los dos conjuntos (requiere DATABASE_URL)
  python apps/ingesta/cargar_viajes.py --conjunto misiones    # solo uno (misiones o nacionales)
"""

import argparse
import calendar
import csv
import io
import os
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta

import psycopg

from cargar_gasto_congreso import guardar_fuente
from cargar_mandatos import bajar, sin_apodo
from resumenes import marcar_datos_nuevos
from votaciones_comun import clave

CKAN = "https://datos.hcdn.gob.ar/api/3/action/package_show?id="
FUENTES = {
    "misiones": (
        "hcdn_misiones_oficiales",
        "Datos abiertos HCDN · Misiones oficiales",
        "HCDN",
        "https://datos.hcdn.gob.ar/dataset/misiones-oficiales",
        True,
    ),
    "nacionales": (
        "hcdn_viajes_nacionales",
        "Datos abiertos HCDN · Viajes nacionales",
        "HCDN",
        "https://datos.hcdn.gob.ar/dataset/viajes-nacionales",
        True,
    ),
}
DATASETS = {"misiones": "misiones-oficiales", "nacionales": "viajes-nacionales"}
# Los viajes suelen caer en receso: alguien puede viajar un poco antes de su primera votación o después de la última.
MARGEN = timedelta(days=90)
SIN_DATO = {"", "-", "na", "no", "s/n"}
TRATAMIENTOS = {"dip", "diputado", "diputada"}
MESES = {mes: numero for numero, mes in enumerate(
    ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], start=1)} | {"set": 9}


@dataclass
class Viaje:
    """Lo común a una misión y a un tramo nacional: quién (como lo publica el archivo) y entre qué fechas."""
    nombre: str
    id_hcdn: int | None
    desde: date
    hasta: date
    archivo: str

    def __post_init__(self) -> None:
        self.legislador_id: int | None = None

    @property
    def palabras(self) -> frozenset[str]:
        return frozenset(clave(sin_apodo(self.nombre)).split()) - TRATAMIENTOS


@dataclass
class Mision(Viaje):
    bloque: str | None
    motivo: str
    invita: str | None
    lugar: str | None
    viaticos_otorgados: str | None
    viaticos_consumidos: str | None


@dataclass
class TramosNacionales(Viaje):
    tipo: str | None
    origen: str | None
    destino: str | None
    tramos: int = 1


def columna(nombre: str) -> str:
    """'VIATICOS OTORGADOS, (dias y monto...)' -> 'viaticos_otorgados_dias_y_monto...'; 'TIPO.SOLICITUD' -> 'tipo_solicitud'."""
    return clave(nombre).replace(" ", "_")


def reparar(texto: str) -> str:
    """Deshace tildes rotas en el origen: UTF-8 leído como Windows-1252 ('CAMAÃ‘O' -> 'CAMAÑO') y, en algunos archivos
    de 2018-2019, además texto de DOS ('MARTÂ¡NEZ' -> 'MART¡NEZ' -> 'MARTíNEZ')."""
    try:
        if "Ã" in texto or "Â" in texto or "â€" in texto:
            texto = texto.encode("cp1252").decode("utf-8")
        if any(c in texto for c in "¡¢£¤‚\xa0"):
            texto = texto.encode("cp1252").decode("cp850")
    except UnicodeError:
        pass
    return texto


def dato(texto: str | None) -> str | None:
    texto = " ".join(reparar(texto or "").split())
    return None if texto.lower() in SIN_DATO else texto


def fecha(texto: str | None) -> date | None:
    """'2026-3-9', '2025-07-30T00:00:00Z' o '8/1/2018' (día/mes/año). None si no es una fecha válida."""
    texto = (texto or "").strip()
    if m := re.match(r"(\d{4})-(\d{1,2})-(\d{1,2})", texto):
        anio, mes, dia = m.groups()
    elif m := re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", texto):
        dia, mes, anio = m.groups()
    else:
        return None
    try:
        return date(int(anio), int(mes), int(dia))
    except ValueError:
        return None


def mes(texto: str | None) -> tuple[date, date] | None:
    """Primer y último día del mes de '2025-06-01', 'jun-26', 'sept-25' o '2022 - ENERO'."""
    texto = (texto or "").strip().lower()
    if m := re.match(r"(\d{4})-(\d{1,2})-", texto):
        anio, numero = int(m[1]), int(m[2])
    elif m := re.fullmatch(r"([a-z]+)-(\d{2})", texto):
        anio, numero = 2000 + int(m[2]), MESES.get(m[1][:3])
    elif m := re.fullmatch(r"(\d{4})\s*-\s*([a-z]+)", texto):
        anio, numero = int(m[1]), MESES.get(m[2][:3])
    else:
        return None
    if numero is None or not 1 <= numero <= 12:
        return None
    return date(anio, numero, 1), date(anio, numero, calendar.monthrange(anio, numero)[1])


def semestre(archivo: str) -> tuple[date, date] | None:
    """'VIAJES NACIONALES 1 SEMESTRE 2019' -> 2019-01-01 a 2019-06-30."""
    if m := re.search(r"([12]) semestre (\d{4})", archivo.lower()):
        anio = int(m[2])
        return (date(anio, 1, 1), date(anio, 6, 30)) if m[1] == "1" else (date(anio, 7, 1), date(anio, 12, 31))
    return None


def primero(fila: dict[str, str], *prefijos: str) -> str | None:
    """El valor de la primera columna que empieza con alguno de los prefijos (los nombres cambian por archivo)."""
    for prefijo in prefijos:
        for nombre, valor in fila.items():
            if nombre.startswith(prefijo):
                return dato(valor)
    return None


def id_hcdn(texto: str | None) -> int | None:
    """'HCDN01302' -> 1302 (la nómina lo escribe 'HCDN1302')."""
    return int(re.sub(r"\D", "", texto)) if texto and re.search(r"\d", texto) else None


def filas(texto: str):
    for original in csv.DictReader(io.StringIO(texto)):
        yield {columna(k): v for k, v in original.items() if k}


def con_moneda(monto: str | None, moneda: str | None) -> str | None:
    """Un monto suelto ('1062') con su moneda adelante; si ya la trae, queda como está."""
    if monto is None or moneda is None or not re.fullmatch(r"[\d.,\s]+", monto):
        return monto
    return f"{moneda} {monto}"


def viaticos(fila: dict[str, str]) -> tuple[str | None, str | None]:
    moneda = primero(fila, "moneda")
    dias = primero(fila, "viaticos_cantidad", "dias_viaticos_otorgados")
    if dias is not None:  # 2015-2019: días y monto en columnas separadas
        otorgado = con_moneda(primero(fila, "monto_total_viaticos", "monto_viaticos_otorgados"), moneda)
        otorgados = f"{dias} días - {otorgado}" if otorgado else f"{dias} días"
        return otorgados, con_moneda(primero(fila, "monto_viaticos_consumidos"), primero(fila, "moneda_viaticos_consumidos"))
    otorgados = primero(fila, "viaticos_otorgados")
    return (None if otorgados == moneda else otorgados), con_moneda(primero(fila, "viaticos_consumidos"), moneda)


def leer_misiones(texto: str, archivo: str) -> list[Mision]:
    misiones = []
    for fila in filas(texto):
        nombre, inicio = primero(fila, "participa", "diputado_nombre"), fecha(primero(fila, "fecha_inicio"))
        bloque = primero(fila, "bloque_nombre", "diputado_bloque", "bloque")
        if nombre is None or not clave(nombre) or inicio is None or "funcionari" in clave(bloque or ""):
            continue
        ciudad, pais = primero(fila, "ciudad_viaje"), primero(fila, "pais_destino_nombre")
        otorgados, consumidos = viaticos(fila)
        misiones.append(
            Mision(
                nombre=nombre,
                id_hcdn=id_hcdn(primero(fila, "diputado_id")),
                desde=inicio,
                hasta=fecha(primero(fila, "fecha_fin")) or inicio,
                archivo=archivo,
                bloque=bloque,
                motivo=primero(fila, "motivo", "viaje_desc") or "",
                invita=primero(fila, "institucion_que_invita", "insituticion_que_invita"),
                lugar=primero(fila, "lugar", "ciudad_pais") or ", ".join(p for p in (ciudad, pais) if p) or None,
                viaticos_otorgados=otorgados,
                viaticos_consumidos=consumidos,
            )
        )
    return misiones


def leer_nacionales(texto: str, archivo: str) -> list[TramosNacionales]:
    """Agrupa los pasajes por persona, mes, tipo, origen y destino."""
    del_archivo = semestre(archivo)
    grupos: dict[tuple, TramosNacionales] = {}
    for fila in filas(texto):
        nombre = primero(fila, "diputado", "funcionario", "persona_apellido")
        periodo = mes(primero(fila, "periodo", "mes")) or del_archivo
        if nombre is None or not clave(nombre) or periodo is None:
            continue
        tipo = clave(primero(fila, "tipo_solicitud", "tramo") or "") or None  # 'aereo' o 'terrestre'
        # 2020-2022 traen 'Posadas - Misiones' en origen y el código del aeropuerto en origen_ciudad; 2018-2019, solo
        # la ciudad en origen_ciudad.
        origen = dato(fila.get("origen")) or dato(fila.get("origen_ciudad"))
        destino = dato(fila.get("destino")) or dato(fila.get("destino_ciudad"))
        identificador = id_hcdn(primero(fila, "persona_id"))
        llave = (clave(nombre), identificador, periodo, tipo, origen, destino)
        if llave in grupos:
            grupos[llave].tramos += 1
        else:
            grupos[llave] = TramosNacionales(nombre, identificador, *periodo, archivo, tipo, origen, destino)
    return list(grupos.values())


def bajar_conjunto(conjunto: str) -> list[Viaje]:
    leer = {"misiones": leer_misiones, "nacionales": leer_nacionales}[conjunto]
    viajes, vistas = [], set()
    for recurso in bajar(CKAN + DATASETS[conjunto]).json()["result"]["resources"]:
        if recurso["format"].upper() != "CSV":
            continue
        archivo = recurso["name"].strip()
        nuevos = leer(bajar(recurso["url"]).content.decode("utf-8-sig"), archivo)
        if conjunto == "misiones":  # archivos repetidos entre semestres
            nuevos = [m for m in nuevos if (m.desde, m.palabras, clave(m.motivo)[:60]) not in vistas]
            vistas.update((m.desde, m.palabras, clave(m.motivo)[:60]) for m in nuevos)
        viajes += nuevos
    return sorted(viajes, key=lambda v: (v.desde, v.nombre))


@dataclass
class Diputado:
    id: int
    apellido: frozenset[str]
    nombres: frozenset[str]
    primera: date
    ultima: date


def diputados(conexion: psycopg.Connection) -> list[Diputado]:
    """Cada diputado de las actas con su primera y última votación. El nombre viene como 'Apellido, Nombres'."""
    filas_db = conexion.execute(
        """
        select l.id, l.nombre, min(v.fecha_hora)::date, max(v.fecha_hora)::date
          from legislador l
          join voto vo on vo.legislador_id = l.id
          join votacion v on v.id = vo.votacion_id
         where l.camara = 'diputados'
         group by l.id, l.nombre
        """
    ).fetchall()
    return [
        Diputado(id, frozenset(clave(apellido).split()), frozenset(clave(nombres).split()), primera, ultima)
        for id, nombre, primera, ultima in filas_db
        for apellido, _, nombres in [nombre.partition(",")]
    ]


def por_id_hcdn(conexion: psycopg.Connection) -> dict[int, int]:
    """Id de la nómina HCDN (sin ceros ni prefijo) -> legislador, según los mandatos ya unidos."""
    filas_db = conexion.execute(
        "select distinct id_oficial, legislador_id from mandato where camara = 'diputados' and legislador_id is not null"
    ).fetchall()
    legisladores: dict[int, set[int]] = {}
    for id_oficial, legislador_id in filas_db:
        legisladores.setdefault(id_hcdn(id_oficial), set()).add(legislador_id)
    return {numero: ids.pop() for numero, ids in legisladores.items() if len(ids) == 1}


def unir(viajes: list[Viaje], candidatos: list[Diputado], ids_hcdn: dict[int, int]) -> None:
    """Pone legislador_id en cada viaje que se puede unir sin dudas con un diputado de esa época."""
    elegido: dict[tuple, int | None] = {}  # muchos tramos repiten persona y mes
    for viaje in viajes:
        palabras = viaje.palabras
        llave = (palabras, viaje.desde, viaje.hasta)
        if llave not in elegido:
            elegido[llave] = None
            en_funciones = [
                d for d in candidatos
                if d.primera - MARGEN <= viaje.hasta and viaje.desde <= d.ultima + MARGEN and d.apellido <= palabras
            ]
            # Mismo apellido y algún nombre en común; si no hay, alcanza con el apellido si es el único de esa época.
            con_nombre = [d for d in en_funciones if d.nombres & palabras]
            for posibles in (con_nombre, en_funciones):
                if posibles:
                    coincidencias = {d.id: len(d.apellido | (d.nombres & palabras)) for d in posibles}
                    mejores = [id for id, n in coincidencias.items() if n == max(coincidencias.values())]
                    if len(mejores) == 1:
                        elegido[llave] = mejores[0]
                    break
        viaje.legislador_id = elegido[llave] or ids_hcdn.get(viaje.id_hcdn)


def guardar(conexion: psycopg.Connection, conjunto: str, viajes: list[Viaje]) -> None:
    """Reemplaza todo el conjunto en una sola transacción."""
    with conexion.cursor() as cur:
        fuente_id = guardar_fuente(cur, FUENTES[conjunto])
        if conjunto == "misiones":
            cur.execute("delete from mision_oficial")
            cur.executemany(
                """
                insert into mision_oficial (legislador_id, nombre, bloque, inicio, fin, motivo, invita, lugar,
                                            viaticos_otorgados, viaticos_consumidos, archivo, fuente_id)
                values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    (m.legislador_id, m.nombre, m.bloque, m.desde, m.hasta, m.motivo, m.invita, m.lugar,
                     m.viaticos_otorgados, m.viaticos_consumidos, m.archivo, fuente_id)
                    for m in viajes
                ],
            )
        else:
            cur.execute("delete from viaje_nacional")
            cur.executemany(
                """
                insert into viaje_nacional (legislador_id, nombre, desde, hasta, tipo, origen, destino, tramos, archivo,
                                            fuente_id)
                values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    (t.legislador_id, t.nombre, t.desde, t.hasta, t.tipo, t.origen, t.destino, t.tramos, t.archivo, fuente_id)
                    for t in viajes
                ],
            )
    conexion.commit()


def resumir(conjunto: str, viajes: list[Viaje], unidos: bool) -> str:
    cantidad = sum(getattr(v, "tramos", 1) for v in viajes)
    que = "misiones (una por diputado y viaje)" if conjunto == "misiones" else "tramos nacionales"
    texto = f"{conjunto}: {cantidad} {que}, {viajes[0].desde.year}-{viajes[-1].desde.year}"
    if not unidos:
        return texto
    sin_unir = Counter()
    for viaje in viajes:
        if viaje.legislador_id is None:
            sin_unir[viaje.nombre] += getattr(viaje, "tramos", 1)
    texto += f", {cantidad - sum(sin_unir.values())} unidos con quien votó"
    if sin_unir:
        texto += f"\n  Sin unir ({len(sin_unir)} nombres):"
        texto += "".join(f"\n    {nombre} ({n})" for nombre, n in sin_unir.most_common())
    return texto


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--conjunto", choices=list(DATASETS), help="solo ese conjunto (por defecto, los dos)")
    parser.add_argument("--sin-guardar", action="store_true", help="solo bajar, unir y mostrar el resumen")
    args = parser.parse_args()

    url = "postgresql://postgres.clilycloqclrnmpkoknc:ZxcvAsdf-12345678901@aws-0-us-west-2.pooler.supabase.com:5432/postgres"
    if not args.sin_guardar and not url:
        raise SystemExit("Falta la variable DATABASE_URL (o usá --sin-guardar)")
    conexion = psycopg.connect(url) if url else None
    try:
        candidatos = diputados(conexion) if conexion else []
        ids = por_id_hcdn(conexion) if conexion else {}
        for conjunto in [args.conjunto] if args.conjunto else list(DATASETS):
            viajes = bajar_conjunto(conjunto)
            if conexion is not None:
                unir(viajes, candidatos, ids)
            if not args.sin_guardar:
                guardar(conexion, conjunto, viajes)
            print(("" if args.sin_guardar else "guardado: ") + resumir(conjunto, viajes, conexion is not None), flush=True)
        if not args.sin_guardar:
            marcar_datos_nuevos(conexion)
    finally:
        if conexion is not None:
            conexion.close()


if __name__ == "__main__":
    main()
