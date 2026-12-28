"""Carga en el Postgres local el recorrido de los proyectos en el Senado (esquema tramite, migración 0011_tramite.sql).

Fuente (oficial): sitio del Senado, www.senado.gob.ar. No hay CSV ni API: se leen las páginas.
  1. Listado: búsqueda de proyectos por fecha de Mesa de Entradas (/parlamentario/parlamentaria/fechaMesa), mes por
     mes. Da cada expediente (número, tipo, origen, expediente en Diputados, fecha y extracto). Los meses ya cerrados
     quedan en apps/ingesta/.cache/senado_tramite y no se vuelven a pedir.
  2. Ficha de cada expediente (/parlamentario/comisiones/verExp/{número}.{año}/{origen}/{tipo}): autores, fechas de
     entrada, giros a cada comisión con fecha de ingreso y egreso, dictamen, Órdenes del Día, sanción, número de ley,
     promulgación o veto y Boletín Oficial. Por defecto solo de los proyectos de ley (tipo PL).

Las páginas del listado y las fichas se guardan de a una: si se corta, la próxima corrida sigue desde la página
siguiente a la última guardada y con las fichas que faltan. Una ficha ya bajada se vuelve
a pedir solo si el proyecto sigue vivo (sin ley ni archivo, de los últimos 3 años) y pasaron --dias-refresco días.

El sitio corta el acceso por seguridad si recibe muchos pedidos seguidos: se pide de a uno, con pausa (--pausa,
2 segundos por defecto), y si igual lo corta (página de bloqueo, conexión cortada o 403/429/5xx) espera una hora
(--espera-corte) y reintenta, sin límite salvo que pases --reintentos: se puede dejar corriendo solo. Cada corte y
cuándo volvió a responder quedan anotados con la hora. Si lo frenás, lo guardado no se pierde.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_tramite_senado.py                      # año en curso
  python apps/ingesta/cargar_tramite_senado.py --anios 2024 2025    # esos años (por fecha de Mesa de Entradas)
  python apps/ingesta/cargar_tramite_senado.py --desde 2008         # de 2008 a hoy
  python apps/ingesta/cargar_tramite_senado.py --max-fichas 200     # corta después de 200 fichas
  python apps/ingesta/cargar_tramite_senado.py --tipos PL PD        # fichas de ley y de declaración
  python apps/ingesta/cargar_tramite_senado.py --sin-fichas         # solo el listado
  python apps/ingesta/cargar_tramite_senado.py --rehacer            # vuelve a pedir listados y fichas ya guardados
  python apps/ingesta/cargar_tramite_senado.py --anios 2024 --pausa 10 --espera-corte 60   # para dejarlo solo
  python apps/ingesta/cargar_tramite_senado.py --votados --pausa 30 --reintentos 0   # solo lo que falta de las votaciones
  python apps/ingesta/cargar_tramite_senado.py --estado             # qué hay y qué falta por año, sin bajar nada

Con --votados no recorre el listado: baja solo las fichas de los proyectos de ley que nombra una votación del Senado y que
no están en ninguna otra fuente (Diputados, Biblioteca del Congreso, Prosecretaría Parlamentaria). Son poco más de cien.
Con --reintentos 0 se detiene apenas el sitio corta. Las páginas quedan en la caché: --releer las lee de nuevo sin pedirlas.

Mientras corre muestra cada mes del listado y cada ficha, con cuántas van, cuántas faltan y el tiempo estimado.

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import calendar
import json
import re
import sys
import time
from dataclasses import asdict, dataclass, field
from datetime import date, datetime
from pathlib import Path

import psycopg
import requests

import senado_web
from senado_web import SITIO, CorteDelSitio, pedir
from tramite_comun import (
    CELDA,
    FILA,
    anotar_carga,
    conectar,
    fecha_dia_mes_anio,
    numero,
    texto_plano,
)
from votaciones_comun import CACHE

CACHE_TRAMITE = CACHE / "senado_tramite"
FICHAS_VOTADAS = CACHE_TRAMITE / "fichas"
BUSQUEDA = "/parlamentario/parlamentaria/"
LISTADO = "/parlamentario/parlamentaria/fechaMesa"
FICHA = re.compile(r"/parlamentario/comisiones/verExp/(\d+)\.(\d{2})/([A-Z0-9]+)/([A-Z0-9]+)")
ENCABEZADO = re.compile(r"<th(?:\s[^>]*)?>(.*?)(?=<th|</tr|</thead|$)", re.S | re.I)


@dataclass
class Expediente:
    origen: str
    numero: int
    anio: int
    tipo: str
    expediente_hcd: str | None
    fecha_mesa_entradas: str | None  # ISO, para poder guardarlo en la caché en JSON
    extracto: str

    @property
    def clave(self) -> tuple[str, int, int, str]:
        return (self.origen, self.numero, self.anio, self.tipo)


@dataclass
class Ficha:
    origen_nombre: str | None = None
    tipo_nombre: str | None = None
    extracto: str | None = None
    fecha_mesa_entradas: date | None = None
    autores: list[str] = field(default_factory=list)
    fecha_dado_cuenta: date | None = None
    dae: str | None = None
    fecha_ingreso_comisiones: date | None = None
    fecha_dictamen_mesa_entradas: date | None = None
    fecha_archivo: date | None = None
    fecha_caducidad: date | None = None
    etapa_diputados: str | None = None
    ley_numero: int | None = None
    ley_fecha_sancion: date | None = None
    pen_resolucion: str | None = None
    pen_fecha: date | None = None
    pen_observaciones: str | None = None
    decreto: str | None = None
    boletin_oficial_numero: str | None = None
    boletin_oficial_fecha: date | None = None
    giros: list[tuple[int, str, date | None, date | None]] = field(default_factory=list)
    resoluciones: list[tuple[str | None, date | None, str | None, str | None, str | None]] = field(default_factory=list)
    ordenes_del_dia: list[tuple[int, int, date | None, str | None]] = field(default_factory=list)


def duracion(segundos: float) -> str:
    minutos = round(segundos / 60)
    return f"{minutos // 60} h {minutos % 60} min" if minutos >= 60 else f"{minutos} min"


def anio_completo(dos_cifras: str) -> int:
    """'26' -> 2026, '98' -> 1998 (el sitio tiene expedientes desde 1983)."""
    anio = int(dos_cifras)
    return 2000 + anio if anio <= date.today().year % 100 else 1900 + anio


def tablas(pagina: str) -> dict[str, list[tuple[list[str], list[list[str]]]]]:
    """Las tablas de la página por su atributo summary: [(encabezados, filas de celdas)] para cada una. Tolera las
    celdas sin cerrar que tiene el sitio."""
    encontradas: dict[str, list[tuple[list[str], list[list[str]]]]] = {}
    for resumen, cuerpo in re.findall(r'<table[^>]*summary="([^"]*)"[^>]*>(.*?)</table>', pagina, re.S | re.I):
        encabezados = [texto_plano(c) for c in ENCABEZADO.findall(cuerpo)]
        filas = []
        for fila in FILA.split(cuerpo)[1:]:
            celdas = [texto_plano(c) for c in CELDA.findall(fila)]
            if celdas and any(celdas):
                filas.append(celdas)
        encontradas.setdefault(texto_plano(resumen), []).append((encabezados, filas))
    return encontradas


def pares(filas: list[list[str]]) -> list[tuple[str, str]]:
    """Celdas 'CLAVE: valor' de una tabla de una columna."""
    resultado = []
    for celdas in filas:
        for celda in celdas:
            clave_, _, valor = celda.partition(":")
            if valor or clave_:
                resultado.append((clave_.strip().upper(), valor.strip()))
    return resultado


def leer_ficha(pagina: str) -> Ficha:
    todas = tablas(pagina)
    principal = next((filas for resumen, lista in todas.items() if resumen.startswith("Número de Expediente")
                      for _, filas in lista), None)
    if not principal:
        raise ValueError("la ficha no tiene el formato esperado (falta la tabla del expediente)")
    ficha = Ficha()
    _, ficha.origen_nombre, ficha.tipo_nombre, ficha.extracto, *_ = principal[0] + [None, None, None]
    ficha.extracto = " ".join(ficha.extracto.split()) if ficha.extracto else None

    for _, filas in todas.get("Listado de Autores", []):
        # El apellido y el nombre vienen en renglones distintos: "Escudero" y ", Sonia Margarita".
        ficha.autores = [autor for celdas in filas for celda in celdas
                         for autor in re.sub(r"\s*\n\s*,\s*", ", ", celda).split("\n") if autor]
    for _, filas in todas.get("Fechas en Mesa de Entradas", []):
        # Si el expediente volvió a entrar hay varias filas, de la más nueva a la más vieja: vale el primer ingreso.
        if filas and len(filas[-1]) >= 3:
            ficha.fecha_mesa_entradas = fecha_dia_mes_anio(filas[-1][0])
            ficha.fecha_dado_cuenta = fecha_dia_mes_anio(filas[-1][1])
            ficha.dae = filas[-1][2].partition("\n")[0] or None
    for _, filas in todas.get("Fechas en Dirección Comisiones", []):
        if filas and len(filas[0]) >= 2:
            ficha.fecha_ingreso_comisiones = fecha_dia_mes_anio(filas[0][0])
            ficha.fecha_dictamen_mesa_entradas = fecha_dia_mes_anio(filas[0][1])
    for _, filas in todas.get("Giros del Expediente a Comisiones", []):
        for celdas in filas:
            comision, _, orden = celdas[0].partition("\nORDEN DE GIRO:")
            ficha.giros.append((int(orden) if orden.strip().isdigit() else len(ficha.giros) + 1, comision.strip(),
                                fecha_dia_mes_anio(celdas[1]) if len(celdas) > 1 else None,
                                fecha_dia_mes_anio(celdas[2]) if len(celdas) > 2 else None))
    for _, filas in todas.get("Etapa Diputado", []):
        ficha.etapa_diputados = " · ".join(c for celdas in filas for c in celdas if c) or None
    # La primera resolución está en la tabla "Resoluciones"; las siguientes, en tablas con el nombre de la cámara.
    for resumen, (encabezados, filas) in ((r, t) for r in ("Resoluciones", "DIPUTADOS", "SENADORES")
                                          for t in todas.get(r, [])):
        camara = encabezados[0] if resumen == "Resoluciones" and encabezados else resumen.replace("SENADORES", "SENADO")
        actual: dict[str, str] = {}
        for clave_, valor in pares(filas) + [("FECHA DE SANCION", "")]:  # el último cierra la resolución en curso
            if clave_ == "FECHA DE SANCION" and actual:
                ficha.resoluciones.append((camara, fecha_dia_mes_anio(actual.get("FECHA DE SANCION", "")),
                                           actual.get("SANCION") or None, actual.get("COMENTARIO") or None,
                                           actual.get("NOTA") or None))
                actual = {}
            actual[clave_] = valor
    for _, filas in todas.get("SANCION DE LEY", []):
        sancion = dict(pares(filas))
        ficha.ley_numero = numero(sancion.get("NUMERO DE LEY")) or ficha.ley_numero
        ficha.ley_fecha_sancion = fecha_dia_mes_anio(sancion.get("FECHA DE SANCION", "")) or ficha.ley_fecha_sancion
    for _, filas in todas.get("PODER EJECUTIVO DE LA NACION", []):
        pen = dict(pares(filas))
        ficha.pen_resolucion = pen.get("RESOLUCION") or None
        ficha.pen_observaciones = pen.get("OBSERVACIONES") or None
        ficha.pen_fecha = fecha_dia_mes_anio(pen.get("FECHA", ""))
        ficha.decreto = pen.get("DECRETO NUMERO") or None
        ficha.boletin_oficial_numero = pen.get("BOLETIN OFICIAL NUMERO") or None
        ficha.boletin_oficial_fecha = fecha_dia_mes_anio(pen.get("FECHA DEL BOLETIN OFICIAL", ""))
    for _, filas in todas.get("Órdenes del Día", []):
        for celdas in filas:
            od = re.match(r"(\d+)/(\d{2})", celdas[0])
            if od:
                ficha.ordenes_del_dia.append((int(od[1]), anio_completo(od[2]),
                                              fecha_dia_mes_anio(celdas[1]) if len(celdas) > 1 else None,
                                              celdas[2] if len(celdas) > 2 and celdas[2] else None))
    ficha.resoluciones.sort(key=lambda resolucion: resolucion[1] or date.max)
    caducidad = re.search(r"EL EXPEDIENTE CADUCO EL\s*(\d{2}-\d{2}-\d{4})", pagina)
    ficha.fecha_caducidad = fecha_dia_mes_anio(caducidad[1]) if caducidad else None
    archivo = re.search(r"ENVIADO AL ARCHIVO\s*:\s*(\d{2}-\d{2}-\d{4})", pagina)
    ficha.fecha_archivo = fecha_dia_mes_anio(archivo[1]) if archivo else None
    return ficha


def leer_listado(pagina: str) -> tuple[list[Expediente], str | None]:
    """Expedientes de una página del listado y la ruta de la página siguiente (None si es la última)."""
    expedientes = []
    for cuerpo in re.findall(r'<table[^>]*summary="Listado de Proyectos[^"]*"[^>]*>(.*?)</table>', pagina, re.S):
        for fila in FILA.split(cuerpo)[1:]:
            link = FICHA.search(fila)
            celdas = [texto_plano(c) for c in CELDA.findall(fila)]
            if not link or len(celdas) < 6:
                continue
            fecha = fecha_dia_mes_anio(celdas[4])
            expedientes.append(Expediente(link[3], int(link[1]), anio_completo(link[2]), link[4], celdas[3] or None,
                                          fecha.isoformat() if fecha else None, celdas[5]))
    siguiente = re.search(r'<span class="next">\s*<a href="([^"]+)"', pagina)
    return expedientes, siguiente[1] if siguiente else None


class SesionReiniciada(Exception):
    """El cliente se reinició tras un corte y el sitio olvidó la búsqueda en curso."""


def cache_del_mes(anio: int, mes: int) -> Path:
    return CACHE_TRAMITE / f"listado-{anio}-{mes:02d}.json"


def listado_del_mes(sesion: requests.Session, anio: int, mes: int, rehacer: bool) -> list[Expediente]:
    """Ver bajar_listado_del_mes. Si el Senado cortó en el medio y se reintentó con un cliente limpio, el sitio ya no
    recuerda la búsqueda: se vuelve a hacer y se sigue desde la última página guardada."""
    while True:
        try:
            return bajar_listado_del_mes(sesion, anio, mes, rehacer)
        except SesionReiniciada:
            print(f"  {anio}-{mes:02d}: rehago la búsqueda (cliente nuevo tras el corte)", flush=True)
            rehacer = False  # lo ya guardado en esta corrida sirve


def bajar_listado_del_mes(sesion: requests.Session, anio: int, mes: int, rehacer: bool) -> list[Expediente]:
    """Todos los expedientes que entraron por Mesa de Entradas ese mes. Los meses cerrados quedan en la caché.

    Mientras se baja un mes, cada página queda guardada aparte (listado-AAAA-MM-pN.json): si el Senado corta a mitad
    de camino, la próxima corrida retoma desde la página siguiente a la última guardada."""
    archivo = cache_del_mes(anio, mes)
    if archivo.exists() and not rehacer:
        expedientes = [Expediente(**e) for e in json.loads(archivo.read_text(encoding="utf-8"))]
        print(f"  {anio}-{mes:02d}: {len(expedientes)} expedientes (ya estaba bajado)", flush=True)
        return expedientes
    paginas_guardadas = sorted(CACHE_TRAMITE.glob(f"listado-{anio}-{mes:02d}-p*.json"),
                               key=lambda a: int(a.stem.rsplit("-p", 1)[1]))
    if rehacer:
        for pagina in paginas_guardadas:
            pagina.unlink()
        paginas_guardadas = []

    # Las páginas ya guardadas de una corrida cortada (seguidas desde la 1).
    expedientes, siguiente, numero = [], None, 0
    for pagina in paginas_guardadas:
        if pagina.stem != f"listado-{anio}-{mes:02d}-p{numero + 1}":
            break
        guardada = json.loads(pagina.read_text(encoding="utf-8"))
        expedientes += [Expediente(**e) for e in guardada["expedientes"]]
        siguiente, numero = guardada["siguiente"], numero + 1
    if numero:
        print(f"  {anio}-{mes:02d}: {numero} páginas ya guardadas de una corrida anterior", flush=True)

    if numero == 0 or siguiente:
        reinicios = senado_web.reinicios

        def pedir_en_busqueda(ruta: str, datos: dict | None = None) -> str:
            pagina = pedir(sesion, ruta, None, False, datos)
            if senado_web.reinicios != reinicios:
                raise SesionReiniciada
            return pagina

        portada = pedir_en_busqueda(BUSQUEDA)
        token = re.search(r'name="busqueda_proyectos\[_token\]"[^>]*value="([^"]+)"', portada)
        if not token:
            raise ValueError("la búsqueda de proyectos no tiene el formato esperado (falta el token del formulario)")
        ultimo = calendar.monthrange(anio, mes)[1]
        datos = {"busqueda_proyectos[_token]": token[1]}
        for campo, dia in (("fechaDesdeMesa", 1), ("fechaHastaMesa", ultimo)):
            datos |= {f"busqueda_proyectos[{campo}][day]": str(dia), f"busqueda_proyectos[{campo}][month]": str(mes),
                      f"busqueda_proyectos[{campo}][year]": str(anio)}
        pedir_en_busqueda(LISTADO, datos)
        # El sitio recuerda la búsqueda y la cantidad por página en la sesión: se pide de a 100 y se siguen las
        # páginas (la primera de la búsqueda, o la siguiente a la última guardada).
        primera = pedir_en_busqueda(f"{LISTADO}?cantRegistros=100")
        ruta = None
        if numero == 0:
            mas, ruta = leer_listado(primera)
            expedientes, numero = mas, 1
            guardar_pagina(anio, mes, numero, mas, ruta)
        else:
            ruta = siguiente
        while ruta:
            print(f"  {anio}-{mes:02d}: página {numero + 1} del listado...", flush=True)
            mas, ruta = leer_listado(pedir_en_busqueda(ruta))
            expedientes += mas
            numero += 1
            guardar_pagina(anio, mes, numero, mas, ruta)
    print(f"  {anio}-{mes:02d}: {len(expedientes)} expedientes ({numero} páginas)", flush=True)

    if date(anio, mes, calendar.monthrange(anio, mes)[1]) < date.today():
        archivo.write_text(json.dumps([asdict(e) for e in expedientes], ensure_ascii=False), encoding="utf-8")
    for pagina in CACHE_TRAMITE.glob(f"listado-{anio}-{mes:02d}-p*.json"):
        pagina.unlink()
    return expedientes


def guardar_pagina(anio: int, mes: int, numero: int, expedientes: list[Expediente], siguiente: str | None) -> None:
    CACHE_TRAMITE.mkdir(parents=True, exist_ok=True)
    (CACHE_TRAMITE / f"listado-{anio}-{mes:02d}-p{numero}.json").write_text(
        json.dumps({"expedientes": [asdict(e) for e in expedientes], "siguiente": siguiente}, ensure_ascii=False),
        encoding="utf-8",
    )


def guardar_listado(conexion: psycopg.Connection, expedientes: list[Expediente]) -> None:
    with conexion.cursor() as cur:
        cur.executemany(
            """
            insert into tramite.expediente_senado (origen, numero, anio, tipo, expediente_hcd, fecha_mesa_entradas,
                                                   extracto)
            values (%s, %s, %s, %s, %s, %s, %s)
            on conflict (origen, numero, anio, tipo) do update set
              expediente_hcd = excluded.expediente_hcd, fecha_mesa_entradas = excluded.fecha_mesa_entradas,
              extracto = excluded.extracto, listado_visto_en = now()
            """,
            [(*e.clave, e.expediente_hcd, e.fecha_mesa_entradas, e.extracto) for e in expedientes],
        )
    conexion.commit()


def guardar_ficha(conexion: psycopg.Connection, clave: tuple[str, int, int, str], ficha: Ficha,
                  bajada_en: datetime) -> None:
    with conexion.cursor() as cur:
        cur.execute(
            "insert into tramite.expediente_senado (origen, numero, anio, tipo) values (%s, %s, %s, %s)"
            " on conflict do nothing",
            clave,
        )
        cur.execute(
            """
            update tramite.expediente_senado set
              origen_nombre = %s, tipo_nombre = %s, autores = %s, fecha_dado_cuenta = %s, dae = %s,
              fecha_ingreso_comisiones = %s, fecha_dictamen_mesa_entradas = %s, fecha_archivo = %s,
              etapa_diputados = %s, ley_numero = %s, pen_resolucion = %s, pen_fecha = %s, decreto = %s,
              boletin_oficial_numero = %s, boletin_oficial_fecha = %s, fecha_caducidad = %s, ley_fecha_sancion = %s,
              pen_observaciones = %s, extracto = coalesce(%s, extracto),
              fecha_mesa_entradas = coalesce(%s, fecha_mesa_entradas), ficha_bajada_en = %s
             where (origen, numero, anio, tipo) = (%s, %s, %s, %s)
            """,
            (ficha.origen_nombre, ficha.tipo_nombre, ficha.autores, ficha.fecha_dado_cuenta, ficha.dae,
             ficha.fecha_ingreso_comisiones, ficha.fecha_dictamen_mesa_entradas, ficha.fecha_archivo,
             ficha.etapa_diputados, ficha.ley_numero, ficha.pen_resolucion, ficha.pen_fecha, ficha.decreto,
             ficha.boletin_oficial_numero, ficha.boletin_oficial_fecha, ficha.fecha_caducidad, ficha.ley_fecha_sancion,
             ficha.pen_observaciones, ficha.extracto, ficha.fecha_mesa_entradas, bajada_en, *clave),
        )
        for tabla in ("giro_senado", "resolucion_senado", "orden_del_dia_senado"):
            cur.execute(f"delete from tramite.{tabla} where (origen, numero, anio, tipo) = (%s, %s, %s, %s)", clave)
        cur.executemany(
            """
            insert into tramite.giro_senado (origen, numero, anio, tipo, posicion, orden, comision, fecha_ingreso,
                                             fecha_egreso)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [(*clave, i, *giro) for i, giro in enumerate(ficha.giros, 1)],
        )
        cur.executemany(
            """
            insert into tramite.resolucion_senado (origen, numero, anio, tipo, posicion, camara, fecha_sancion,
                                                   sancion, comentario, nota)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [(*clave, i, *resolucion) for i, resolucion in enumerate(ficha.resoluciones, 1)],
        )
        cur.executemany(
            """
            insert into tramite.orden_del_dia_senado (origen, numero, anio, tipo, od_numero, od_anio, fecha, estado)
            values (%s, %s, %s, %s, %s, %s, %s, %s) on conflict do nothing
            """,
            [(*clave, *od) for od in ficha.ordenes_del_dia],
        )
    conexion.commit()


def fichas_pendientes(conexion: psycopg.Connection, anios: list[int], tipos: list[str], dias_refresco: int,
                      rehacer: bool) -> list[tuple[str, int, int, str]]:
    """Fichas de los expedientes que entraron esos años: las nunca bajadas y las de proyectos vivos bajadas hace más
    de dias_refresco días (todas con rehacer)."""
    return conexion.execute(
        """
        select origen, numero, anio, tipo from tramite.expediente_senado
         where coalesce(extract(year from fecha_mesa_entradas)::int, anio) = any(%(anios)s) and tipo = any(%(tipos)s)
           and (%(rehacer)s or ficha_bajada_en is null
                or (fecha_archivo is null and ley_numero is null
                    and anio >= extract(year from current_date) - 3
                    and ficha_bajada_en < now() - make_interval(days => %(dias)s)))
         order by anio, origen, numero
        """,
        {"anios": anios, "tipos": tipos, "rehacer": rehacer, "dias": dias_refresco},
    ).fetchall()


def fichas_votadas(conexion: psycopg.Connection) -> list[tuple[str, int, int, str]]:
    """Proyectos de ley que nombra el título de una votación del Senado desde 2010 y que no están en ninguna fuente. Los que
    vienen sin tipo se dejan afuera: sin él no se puede armar la dirección de la ficha."""
    return conexion.execute(
        r"""
        with nombrado as (
          select distinct e[1] as origen, e[2]::int as numero,
                 case when length(e[3]) = 4 then e[3]::int when e[3]::int >= 80 then 1900 + e[3]::int
                      else 2000 + e[3]::int end as anio
            from votacion v
           cross join lateral regexp_matches(
              upper(v.titulo), '\m([A-Z]{1,3})\s*-\s*(\d{1,5})\s*/\s*(\d{4}|\d{2})\s*-\s*PL\M', 'g') as e
           where v.camara = 'senado' and v.fecha_hora >= '2010-01-01'
        ), conocido as (
          select origen, numero, anio from tramite.expediente_senado
           where tipo = 'PL' and (ficha_bajada_en is not null or extracto is not null)
          union
          select origen, numero, anio from tramite.ley_biblioteca where camara = 'senado'
          union
          select s[2], s[1]::int, case when length(s[3]) = 4 then s[3]::int else 2000 + s[3]::int end
            from tramite.proyecto_diputados
           cross join lateral regexp_match(
              upper(expediente_senado), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as s
        )
        select origen, numero, anio, 'PL' from (select * from nombrado except select * from conocido) x
         order by anio, origen, numero
        """
    ).fetchall()


def releer_fichas(conexion: psycopg.Connection) -> None:
    """Vuelve a leer y guardar las fichas de la caché, sin pedirle nada al sitio."""
    archivos = sorted(FICHAS_VOTADAS.glob("*.html"))
    for archivo in archivos:
        origen, num, anio, tipo = archivo.stem.split("-")
        try:
            ficha = leer_ficha(archivo.read_text(encoding="utf-8"))
        except ValueError as error:
            print(f"  {archivo.name}: {error}; la salteo")
            continue
        bajada_en = datetime.fromtimestamp(archivo.stat().st_mtime).astimezone()
        guardar_ficha(conexion, (origen, int(num), int(anio), tipo), ficha, bajada_en)
    print(f"Listo: {len(archivos)} páginas leídas de nuevo.")


def mostrar_estado(conexion: psycopg.Connection, anios: list[int] | None, tipos: list[str], dias_refresco: int) -> None:
    """Por año (de Mesa de Entradas): meses del listado ya cerrados en la caché, expedientes guardados, cuántos son de
    los tipos con ficha, cuántas fichas hay y cuántas faltan o toca refrescar."""
    filas = conexion.execute(
        """
        select coalesce(extract(year from fecha_mesa_entradas)::int, anio) as a, count(*),
               count(*) filter (where tipo = any(%(tipos)s)),
               count(*) filter (where tipo = any(%(tipos)s) and ficha_bajada_en is not null)
          from tramite.expediente_senado
         where %(anios)s::int[] is null or coalesce(extract(year from fecha_mesa_entradas)::int, anio) = any(%(anios)s)
         group by 1 order by 1
        """,
        {"anios": anios, "tipos": tipos},
    ).fetchall()
    hoy = date.today()
    tipos_texto = "/".join(tipos)
    print(f"{'Año':<6}{'Listado':>14}{'Expedientes':>13}{tipos_texto:>8}{'Fichas':>9}{'Faltan':>9}")
    for anio in sorted({f[0] for f in filas} | set(anios or [])):
        _, expedientes, con_ficha, bajadas = next((f for f in filas if f[0] == anio), (anio, 0, 0, 0))
        meses = 12 if anio < hoy.year else hoy.month
        cerrados = sum(cache_del_mes(anio, mes).exists() for mes in range(1, meses + 1))
        faltan = len(fichas_pendientes(conexion, [anio], tipos, dias_refresco, False))
        print(f"{anio:<6}{f'{cerrados}/{meses} meses':>14}{expedientes:>13}{con_ficha:>8}{bajadas:>9}{faltan:>9}")
    print("Listado: meses cerrados ya bajados (el mes en curso se pide siempre).\n"
          f"Faltan: fichas nunca bajadas más las de proyectos vivos bajadas hace más de {dias_refresco} días.")


def cargar_listados(conexion: psycopg.Connection, sesion: requests.Session, anios: list[int], rehacer: bool) -> None:
    hoy = date.today()
    for anio in anios:
        print(f"{anio}: listado de expedientes, mes por mes", flush=True)
        total = 0
        for mes in range(1, 13 if anio < hoy.year else hoy.month + 1):
            expedientes = listado_del_mes(sesion, anio, mes, rehacer)
            guardar_listado(conexion, expedientes)
            total += len(expedientes)
        print(f"{anio}: {total} expedientes en el listado", flush=True)
    with conexion.cursor() as cur:
        en_base = cur.execute("select count(*) from tramite.expediente_senado").fetchone()[0]
        anotar_carga(cur, "senado_expedientes", "Senado de la Nación · Búsqueda de proyectos por Mesa de"
                     " Entradas", f"{SITIO}{LISTADO}", en_base)
    conexion.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    anios = parser.add_mutually_exclusive_group()
    anios.add_argument("--anios", type=int, nargs="+", help="años a cargar (por defecto, el año en curso)")
    anios.add_argument("--desde", type=int, help="cargar desde ese año hasta hoy")
    anios.add_argument("--votados", action="store_true",
                       help="solo las fichas de los proyectos votados en el Senado que no están en otra fuente")
    anios.add_argument("--releer", action="store_true",
                       help="leer de nuevo las páginas que guardó --votados, sin pedirle nada al sitio")
    parser.add_argument("--tipos", nargs="+", default=["PL"], help="tipos de expediente con ficha (por defecto PL)")
    parser.add_argument("--sin-fichas", action="store_true", help="solo el listado de expedientes")
    parser.add_argument("--max-fichas", type=int, help="cortar después de bajar esa cantidad de fichas")
    parser.add_argument("--dias-refresco", type=int, default=7,
                        help="volver a pedir la ficha de un proyecto vivo si pasaron estos días (por defecto 7)")
    parser.add_argument("--rehacer", action="store_true", help="volver a pedir listados y fichas ya guardados")
    parser.add_argument("--pausa", type=float, default=senado_web.PAUSA_SEGUNDOS,
                        help=f"segundos entre pedidos (por defecto {senado_web.PAUSA_SEGUNDOS})")
    parser.add_argument("--espera-corte", type=float, default=senado_web.ESPERA_TRAS_CORTE_MINUTOS,
                        help=f"minutos de espera si el Senado corta (por defecto"
                             f" {senado_web.ESPERA_TRAS_CORTE_MINUTOS})")
    parser.add_argument("--reintentos", type=int,
                        help="cuántas veces reintentar tras un corte antes de detenerse (por defecto, sin límite)")
    parser.add_argument("--estado", action="store_true",
                        help="mostrar qué hay y qué falta por año (todos, o los de --anios/--desde) sin bajar nada")
    args = parser.parse_args()

    senado_web.PAUSA_SEGUNDOS = args.pausa
    senado_web.ESPERA_TRAS_CORTE_MINUTOS = args.espera_corte
    senado_web.REINTENTOS_TRAS_CORTE = args.reintentos
    hoy = date.today()
    pedidos = list(range(args.desde, hoy.year + 1)) if args.desde else sorted(args.anios or [hoy.year])
    if args.estado:
        with conectar() as conexion:
            mostrar_estado(conexion, pedidos if args.desde or args.anios else None, args.tipos, args.dias_refresco)
        return
    if args.releer:
        with conectar() as conexion:
            releer_fichas(conexion)
        return
    with conectar() as conexion, requests.Session() as sesion:
        try:
            if not args.votados:
                cargar_listados(conexion, sesion, pedidos, args.rehacer)
            if args.sin_fichas:
                return
            if args.votados:
                pendientes = fichas_votadas(conexion)
            else:
                pendientes = fichas_pendientes(conexion, pedidos, args.tipos, args.dias_refresco, args.rehacer)
            if args.max_fichas is not None:
                pendientes = pendientes[:args.max_fichas]
            print(f"Bajando {len(pendientes)} fichas ({', '.join(args.tipos)})...", flush=True)
            inicio = time.monotonic()
            for i, (origen, num, anio, tipo) in enumerate(pendientes, 1):
                ruta = f"/parlamentario/comisiones/verExp/{num}.{anio % 100:02d}/{origen}/{tipo}"
                expediente = f"{tipo} {num}/{anio % 100:02d} ({origen})"
                try:
                    # Las votadas se piden una sola vez: la página queda guardada por si hay que volver a leerla.
                    archivo = FICHAS_VOTADAS / f"{origen}-{num}-{anio}-{tipo}.html" if args.votados else None
                    ficha = leer_ficha(pedir(sesion, ruta, archivo, True))
                except ValueError as error:
                    print(f"  [{i}/{len(pendientes)}] {expediente}: {error}; la salteo", flush=True)
                    continue
                guardar_ficha(conexion, (origen, num, anio, tipo), ficha, datetime.now().astimezone())
                restante = (time.monotonic() - inicio) / i * (len(pendientes) - i)
                print(f"  [{i}/{len(pendientes)}] {expediente}: {len(ficha.giros)} giros"
                      f"{f', ley {ficha.ley_numero}' if ficha.ley_numero else ''} · faltan {duracion(restante)}",
                      flush=True)
            with conexion.cursor() as cur:
                bajadas = cur.execute(
                    "select count(*) from tramite.expediente_senado where ficha_bajada_en is not null"
                ).fetchone()[0]
                anotar_carga(cur, "senado_fichas", "Senado de la Nación · Datos del expediente (trámite legislativo)",
                             f"{SITIO}/parlamentario/comisiones/verExp/", bajadas)
            conexion.commit()
            print(f"Listo: {bajadas} fichas guardadas en total.")
        except CorteDelSitio as corte:
            sys.exit(
                f"El Senado cortó el acceso por seguridad (en {corte}). Lo bajado quedó guardado: esperá un rato"
                " (o probá más tarde) y volvé a correr el mismo comando, que sigue desde donde quedó."
            )


if __name__ == "__main__":
    main()
