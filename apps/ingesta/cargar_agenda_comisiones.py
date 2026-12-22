"""Guarda en el Postgres local la agenda de comisiones de las dos cámaras (tabla tramite.reunion_comision): qué
comisiones se reúnen, cuándo, con qué temario, y las sesiones ya convocadas. Es la base del "pre sesiones".

Fuentes (oficiales):
  - Diputados: www.hcdn.gob.ar/comisiones/agenda/ (reuniones de comisión, Labor Parlamentaria y sesiones citadas, con
    link al PDF de la citación).
  - Senado: www.senado.gob.ar/parlamentario/comisiones/?active=agenda (reuniones de comisión con su temario).
Las dos páginas muestran solo lo que viene: correlo todos los días para ir armando el histórico. Una reunión que ya
estaba guardada se actualiza (temario, suspensión) y queda la fecha en que se vio por última vez.

Los sitios .gob.ar suelen bloquear pedidos desde la nube: correlo desde tu computadora.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_agenda_comisiones.py
  python apps/ingesta/cargar_agenda_comisiones.py --camara diputados
  python apps/ingesta/cargar_agenda_comisiones.py --sin-guardar     # solo muestra lo que encontró

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import html
import re
import sys
from dataclasses import dataclass
from datetime import date, time
from urllib.parse import urljoin

import psycopg
import requests

from cargar_mandatos import bajar
from senado_web import SITIO, pedir
from tramite_comun import (
    anotar_carga,
    conectar,
    expedientes_nombrados,
    fecha_dia_mes_anio,
    fecha_en_palabras,
    ordenes_del_dia_nombradas,
    texto_plano,
)
from votaciones_comun import clave

AGENDA_DIPUTADOS = "https://www.hcdn.gob.ar/comisiones/agenda/"
AGENDA_SENADO = "/parlamentario/comisiones/?active=agenda"
# Cada comisión de la reunión es un link en negrita a su página; la citación es un link sin negrita.
LINK_COMISION = re.compile(r'<a href="[^"]*"[^>]*>\s*<strong>(.*?)</strong>\s*</a>', re.S)
SIN_REUNIONES_SENADO = "No hay reuniones comunicadas"


@dataclass
class Reunion:
    camara: str
    id_fuente: str
    fecha: date
    hora: time | None
    lugar: str | None
    suspendida: bool
    titulo: str
    temario: str | None
    citacion_url: str | None

    def fila(self) -> tuple:
        texto = f"{self.titulo}\n{self.temario or ''}"
        return (self.camara, self.id_fuente, self.fecha, self.hora, self.lugar, self.suspendida, self.titulo,
                self.temario, self.citacion_url, expedientes_nombrados(texto), ordenes_del_dia_nombradas(texto))


def hora(texto: str) -> time | None:
    encontrada = re.search(r"(\d{1,2})[:.](\d{2})", texto)
    return time(int(encontrada[1]), int(encontrada[2])) if encontrada else None


def leer_agenda_diputados(pagina: str) -> list[Reunion]:
    """La agenda es la tabla #agendaComisiones (ver leer_reuniones_diputados)."""
    tabla = re.search(r'<table id="agendaComisiones".*?</table>', pagina, re.S)
    if not tabla:
        raise ValueError("Diputados: la agenda no tiene el formato esperado (falta la tabla agendaComisiones)")
    return leer_reuniones_diputados(tabla[0], AGENDA_DIPUTADOS)


def leer_reuniones_diputados(tabla: str, url: str) -> list[Reunion]:
    """Una tabla de reuniones de Diputados, como la de la agenda o la del historial de cada comisión: un encabezado por
    día ('martes 22 de diciembre del 2026' o 'REUNIONES DEL DIA 21/12/2026') y una fila por reunión (hora y sala |
    comisiones, temario y citación). El id de la reunión está en un comentario (reunion.html?reun=1429&prosecretaria=
    comisiones) o en la ruta del PDF de la citación (/comisiones/reuniones/1429/archivo/...), que es el mismo número."""
    reuniones, dia = [], None
    for encabezado, fila in re.findall(r"<th(?:\s[^>]*)?>(.*?)</th>|<tr[^>]*>\s*(<td.*?)</tr>", tabla, re.S):
        if encabezado:
            texto = texto_plano(encabezado)
            dia = fecha_en_palabras(texto) or fecha_dia_mes_anio(texto)
            continue
        celdas = re.findall(r"<td[^>]*>(.*?)</td>", fila, re.S)
        if dia is None or len(celdas) != 2:
            continue
        cuando, que = celdas
        lineas_cuando = texto_plano(cuando).split("\n")
        lugar = "\n".join(lineas_cuando[1:]) or None
        reun = re.search(r"reun=(\d+)&(?:amp;)?prosecretaria=(\w+)", fila)
        archivo = re.search(r"/comisiones/reuniones/(\d+)/archivo/", fila)
        if reun:
            id_fuente = f"{reun[2]}-{reun[1]}"
        elif archivo:
            id_fuente = f"comisiones-{archivo[1]}"
        else:  # sin citación publicada: se identifica por día, hora y sala
            id_fuente = f"sin-id-{dia.isoformat()}-{lineas_cuando[0]}-{clave(lugar or '')}"
        # Comisiones: los links en negrita a sus páginas; si no hay, el título de la reunión (<h5>).
        comisiones = [texto_plano(c) for c in LINK_COMISION.findall(que)]
        h5 = texto_plano(re.search(r"<h5>(.*?)</h5>", re.sub(r"<!--.*?-->", "", que, flags=re.S), re.S)[1]
                         if "<h5>" in que else "")
        conjunta = "REUNIÓN CONJUNTA" in texto_plano(cuando + que)
        titulo = (("REUNIÓN CONJUNTA: " if conjunta else "") + " · ".join(comisiones)) if comisiones else h5
        citacion = re.search(r'<a href="([^"]+\.pdf)"', que)
        temario = re.sub(r"<!--.*?-->|<h5>.*?</h5>|<a [^>]*>[^<]*</a>|<strong>\s*REUNIÓN CONJUNTA\s*</strong>", "",
                         LINK_COMISION.sub("", que), flags=re.S)
        reuniones.append(Reunion(
            "diputados", id_fuente, dia, hora(lineas_cuando[0]), lugar,
            "SUSPENDIDA" in (lugar or "").upper(), titulo or "(sin título)", texto_plano(temario) or None,
            html.unescape(urljoin(url, citacion[1])) if citacion else None,
        ))
    return reuniones


def leer_agenda_senado(pagina: str) -> list[Reunion]:
    """Cada reunión tiene un botón "VER TEMARIO" (clase ver-temario-sgr, data-id) y el temario en un campo oculto
    temario-content-{id}; los datos de la reunión (comisión, día, hora, sala) están en temario-meta-{id}.
    Formato visto sin reuniones anunciadas: si el sitio lo cambia, el script avisa en vez de guardar mal."""
    seccion = pagina[pagina.find("REUNIONES DE COMISIONES"):pagina.find("REUNIONES DE ASESORES")]
    ids = re.findall(r'class="[^"]*ver-temario-sgr[^"]*"[^>]*data-id="(\d+)"|data-id="(\d+)"[^>]*class="[^"]*'
                     r'ver-temario-sgr', seccion)
    if not ids:
        if SIN_REUNIONES_SENADO in seccion:
            return []
        raise ValueError("Senado: la agenda no tiene el formato esperado (no encontré reuniones ni el aviso de que no"
                         " hay)")
    reuniones = []
    for id_ in (a or b for a, b in ids):
        meta = re.search(rf'id="temario-meta-{id_}"[^>]*>(.*?)</div>', pagina, re.S)
        contenido = re.search(rf'id="temario-content-{id_}"[^>]*value="([^"]*)"', pagina, re.S)
        datos = texto_plano(meta[1]) if meta else ""
        fecha = fecha_en_palabras(datos, date.today().year)
        if fecha is None:
            raise ValueError(f"Senado: no encontré la fecha de la reunión {id_} en {datos!r}")
        lineas = datos.split("\n")
        reuniones.append(Reunion(
            "senado", id_, fecha, hora(datos), None, "SUSPENDIDA" in datos.upper(), lineas[0],
            texto_plano(html.unescape(contenido[1])) if contenido else None, None,
        ))
    return reuniones


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--camara", choices=["diputados", "senado"], help="solo esa cámara (por defecto, las dos)")
    parser.add_argument("--sin-guardar", action="store_true", help="solo mostrar lo que encontró")
    args = parser.parse_args()

    lectores = {
        "diputados": ("agenda_diputados", "HCDN · Agenda de comisiones", AGENDA_DIPUTADOS,
                      lambda: leer_agenda_diputados(bajar(AGENDA_DIPUTADOS).text)),
        "senado": ("agenda_senado", "Senado de la Nación · Agenda de comisiones", f"{SITIO}{AGENDA_SENADO}",
                   lambda: leer_agenda_senado(pedir(requests.Session(), AGENDA_SENADO, None, False))),
    }
    # Si una cámara cambió el formato, se avisa y se guarda igual la otra.
    agendas, fallas = [], []
    for camara, (fuente, nombre, url, leer) in lectores.items():
        if args.camara in (None, camara):
            try:
                agendas.append((fuente, nombre, url, leer()))
            except ValueError as error:
                fallas.append(str(error))

    for _, nombre, _, reuniones in agendas:
        print(f"{nombre}: {len(reuniones)} reuniones")
        for r in reuniones:
            print(f"  {r.fecha} {r.hora or ''} {'(SUSPENDIDA) ' if r.suspendida else ''}{r.titulo[:90]}")
    if not args.sin_guardar:
        guardar(agendas)
    if fallas:
        sys.exit("\n".join(fallas))


def guardar_reuniones(cur: psycopg.Cursor, reuniones: list[Reunion]) -> None:
    """Una reunión ya guardada se actualiza (temario, suspensión) y queda cuándo se vio por última vez."""
    cur.executemany(
        """
        insert into tramite.reunion_comision (camara, id_fuente, fecha, hora, lugar, suspendida, titulo,
                                              temario, citacion_url, expedientes, ordenes_del_dia)
        values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        on conflict (camara, id_fuente) do update set
          fecha = excluded.fecha, hora = excluded.hora, lugar = excluded.lugar,
          suspendida = excluded.suspendida, titulo = excluded.titulo, temario = excluded.temario,
          citacion_url = excluded.citacion_url, expedientes = excluded.expedientes,
          ordenes_del_dia = excluded.ordenes_del_dia, visto_ultimo = now()
        """,
        [r.fila() for r in reuniones],
    )


def guardar(agendas: list[tuple[str, str, str, list[Reunion]]]) -> None:
    with conectar() as conexion, conexion.cursor() as cur:
        for fuente, nombre, url, reuniones in agendas:
            guardar_reuniones(cur, reuniones)
            anotar_carga(cur, fuente, nombre, url, len(reuniones))
    print("Guardado en tramite.reunion_comision.")


if __name__ == "__main__":
    main()
