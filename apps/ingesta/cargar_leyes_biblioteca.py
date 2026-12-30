"""Carga en el Postgres local de qué proyecto salió cada ley, según la Biblioteca del Congreso.

Fuente: dossiers "Trámite Parlamentario de Leyes sancionadas" (https://bcn.gob.ar/la-biblioteca/publicaciones/dossiers),
un PDF por período legislativo, del 133 al 142 (marzo de 2015 a febrero de 2025). De cada ley se guardan el expediente,
el de la otra cámara, las Órdenes del Día y la promulgación. Los PDF quedan en apps/ingesta/.cache/bcn_leyes/ y no se
vuelven a bajar. Los pocos proyectos vetados por completo también figuran, con promulgación "VETO TOTAL": no son leyes.

Va a las tablas tramite.ley_biblioteca y tramite.ley_biblioteca_orden_del_dia (migración 0014_leyes_biblioteca.sql).
Se puede correr las veces que haga falta: reemplaza todo lo anterior.

Uso (con el Postgres local andando: docker compose up -d):
  python apps/ingesta/cargar_leyes_biblioteca.py
  python apps/ingesta/cargar_leyes_biblioteca.py --sin-guardar   # solo lee los PDF y muestra el resumen

Va a TRAMITE_DATABASE_URL, que por defecto es el Postgres local (postgresql://cule:cule@localhost:5432/cule).
"""

import argparse
import re
import time
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import requests
from pypdf import PdfReader

from tramite_comun import anotar_carga, conectar, fecha_dia_mes_anio
from votaciones_comun import USER_AGENT

PAGINA = "https://bcn.gob.ar/la-biblioteca/publicaciones/dossiers"
ADJUNTOS = "https://bcn.gob.ar/uploads/adjuntos/"


@dataclass(frozen=True)
class Dossier:
    archivo: str
    primera_ley: int
    ultima_ley: int

    @property
    def url(self) -> str:
        return ADJUNTOS + self.archivo


DOSSIERS = {
    133: Dossier("DOSSIER-Leg-N106-LEYES-SANCIONADAS-PERIODO-133.pdf", 27127, 27247),
    134: Dossier("DOSSIER-LEG-N123-Tramite-Parlamentario-de-Leyes-sancionadas-pl-134--2016.pdf", 27248, 27348),
    135: Dossier("DOSSIER-LEGISLATIVO-Nro-148.pdf", 27349, 27434),
    136: Dossier("DOSSIERLEGISLATIVOn179TRAMILEGLEYES-SANCIONADAS-2018.docx.pdf", 27435, 27500),
    137: Dossier("DOSSIERLEGISLATIVON199TRAMITEPARLAMENTARIODELASLEYES-SANCIONADASPERIODO137-2019-20-2.pdf", 27501, 27545),
    138: Dossier("dossier-legislativo-n-217.pdf", 27546, 27615),
    139: Dossier("Dossier-243-legis-tramite-parlamentarios-abr-2023.pdf", 27616, 27667),
    140: Dossier("Dossier-246-legis-tramite-parlamentarios-abr-2023.pdf", 27668, 27706),
    141: Dossier("Dossier-298-legis-tramite-parlamentarios-jul-2024.pdf", 27707, 27738),
    142: Dossier("Dossier-315-legis-tramite-parlamentarios-jul-2025.pdf", 27739, 27786),
}
CACHE = Path(__file__).parent / ".cache" / "bcn_leyes"
PAUSA_SEGUNDOS = 2

# Encabezado y pie de cada página, que caen en cualquier parte de una ficha.
MEMBRETE = re.compile(
    r"^.*(?:Tr[áa]mite Parlamentario de Leyes sancionadas durante|Departamento Gesti[óo]n Legislativa"
    r"|Las Islas Malvinas, Georgias del Sur|^\s*\d+\s+VT: Versi[óo]n Taquigr[áa]fica|^\s*\d+\s+Versi[óo]n provisoria del Diario).*$"
    r"|^\s*(?:\d{1,3}|Dossier Legislativo)\s*$", re.I | re.M)

# La ficha de cada ley va de un "Proyecto de: ..." seguido de "Número:" al siguiente. El número de ley está en el título
# y en el cierre ("PODER EJECUTIVO LEY Nº 27563"), y uno verifica al otro. El título va antes de la ficha, salvo en el
# dossier 133, donde el texto del PDF lo deja en el medio. Algún título viene sin los dos puntos: se lo reconoce por el
# "TRÁMITE PARLAMENTARIO" que lleva arriba, para no confundirlo con el índice.
COMIENZO = re.compile(r"^[ \t]*Proyecto\s+de:[^\n]*\n\s*Número:\s*\d", re.I | re.M)
NUMERO_DE_LEY = r"(\d{2}\.?\d{3})\b"
CIERRE = re.compile(
    rf"PODER\s+EJECUTIVO\s+(?:PROYECTO\s+DE\s+)?LEY\s+N[º°]\s*{NUMERO_DE_LEY}[^\n]*\n\s*([^\n]*)", re.I)
TITULO = re.compile(
    rf"LEY\s+(?:N[º°]|N[ÚU]\s*MERO)\s*:\s*{NUMERO_DE_LEY}"
    rf"|TR[ÁA]MITE\s+PARLAMENTARIO\s+LEY\s+N[º°]\s*{NUMERO_DE_LEY}\s*\Z", re.I)

EXPEDIENTE = re.compile(r"Número:\s*(\d+).{0,400}?Ingresado por:\s*([^\n]+).{0,300}?Año:\s*(\d{4})", re.I | re.S)
FECHA_ENTRADA = re.compile(r"Fecha de entrada:\s*(\S+)", re.I)
OTRA_CAMARA = re.compile(r"Expediente\s+(?:secundario|en\s+[^\n:]+):\s*(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4})", re.I)
DECRETO = re.compile(r"Decreto\s*:?\s*(?:N[º°*`´]\s*:?)?\s*(\d[\d.]*(?:/\d+)?)", re.I)
LARGO_DEL_CIERRE = 400  # caracteres en los que entran la promulgación, el decreto y su publicación
SOBRA_EN_PROMULGACION = re.compile(r"^ITERACI[ÓO]N\s+\d+:\s*|[,\s]*\d{1,2}[-/].*$", re.I)
# Encabezado de cada cámara ("ITERACIÓN 1: CÁMARA DE DIPUTADOS", "CÁMARA REVISORA: H. SENADO DE LA NACIÓN") o la línea
# de Órdenes del Día, que es de la última cámara nombrada.
CAMARA_U_ORDENES = re.compile(
    r"(?:ITERACI[ÓO]N\s+\d+|C[ÁA]MARA\s+(?:DE\s+OR[IÍ]GEN|REVISORA))\s*:[^\n]*?(DIPUTADOS|SENADO)"
    r"|[ÓO]RDEN(?:ES)?\s+DEL\s+D[ÍI]A\s*:([^\n]*)", re.I)
MESES_CORTOS = ("ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC")


@dataclass
class Ficha:
    ley: int
    camara: str
    origen: str
    numero: int
    anio: int
    expediente_otra_camara: str | None
    fecha_entrada: date | None
    promulgacion: str | None
    decreto: str | None
    ordenes: set[tuple[str, int, int]]  # cámara, número y año


def bajar(periodo: int) -> Path:
    archivo = CACHE / f"periodo-{periodo}.pdf"
    if not archivo.exists():
        respuesta = requests.get(DOSSIERS[periodo].url, timeout=120, headers=USER_AGENT)
        respuesta.raise_for_status()
        if not respuesta.content.startswith(b"%PDF"):
            raise SystemExit(f"El dossier del período {periodo} no vino como PDF: {respuesta.url}")
        CACHE.mkdir(parents=True, exist_ok=True)
        archivo.write_bytes(respuesta.content)
        time.sleep(PAUSA_SEGUNDOS)
    return archivo


def leer_texto(archivo: Path) -> str:
    return MEMBRETE.sub("", "\n".join(pagina.extract_text() for pagina in PdfReader(archivo).pages))


def ley_del_titulo(texto: str) -> int | None:
    """La del último título del texto."""
    titulos = TITULO.findall(texto)
    return int("".join(titulos[-1]).replace(".", "")) if titulos else None


def camara_y_origen(ingresado_por: str) -> tuple[str, str]:
    """'CÁMARA DE SENADORES' -> senado, S; 'DIPUTADOS P.E.' -> diputados, PE; 'SENADO VARIOS' -> senado, OV."""
    texto = ingresado_por.upper()
    camara = "diputados" if "DIPUTADOS" in texto else "senado"
    if "GABINETE" in texto:
        return camara, "JGM"
    if "P.E" in texto or "EJECUTIVO" in texto:
        return camara, "PE"
    if "VARIOS" in texto:
        return camara, "OV"
    return camara, "D" if camara == "diputados" else "S"


def fecha_de(texto: str) -> date | None:
    """'18-JUN-14' o '12/03/2020' -> fecha."""
    corta = re.match(r"(\d{1,2})-([A-Z]{3})-(\d{2}|\d{4})$", texto.upper())
    if corta and corta[2] in MESES_CORTOS:
        return date(int(corta[3]) + (2000 if len(corta[3]) == 2 else 0), MESES_CORTOS.index(corta[2]) + 1, int(corta[1]))
    return fecha_dia_mes_anio(texto)


def ordenes_de(texto: str) -> set[tuple[str, int, int]]:
    ordenes, camara = set(), None
    for encontrada in CAMARA_U_ORDENES.finditer(texto):
        if encontrada[1]:
            camara = encontrada[1].lower()
        elif camara:
            ordenes |= {(camara, int(n), int(a)) for n, a in re.findall(r"(\d+)\s*/\s*(\d{4})", encontrada[2])}
    return ordenes


def leer_fichas(texto: str) -> tuple[list[Ficha], list[str]]:
    """Las fichas del texto de un dossier y los problemas encontrados. Una ficha dudosa no se carga: se informa."""
    fichas, problemas = [], []
    comienzos = [c.start() for c in COMIENZO.finditer(texto)]
    fin_anterior = 0
    for desde, hasta in zip(comienzos, [*comienzos[1:], len(texto)]):
        cuerpo = texto[desde:hasta]
        cierres = list(CIERRE.finditer(cuerpo))
        titulo_antes = ley_del_titulo(texto[fin_anterior:desde])
        fin_anterior = desde + (cierres[-1].end() if cierres else 0)
        if len(cierres) != 1:
            problemas.append(f"ficha con {len(cierres)} cierres (ley {titulo_antes}): {' '.join(cuerpo[:120].split())}")
            continue
        cierre = cierres[0]
        ley_del_cierre = int(cierre[1].replace(".", ""))
        titulo = titulo_antes or ley_del_titulo(cuerpo[:cierre.start()])
        expediente = EXPEDIENTE.search(cuerpo[:cierre.start()])
        if not expediente:
            problemas.append(f"ley {ley_del_cierre} sin expediente: {' '.join(cuerpo[:120].split())}")
            continue
        if titulo and titulo != ley_del_cierre:
            problemas.append(f"el título dice ley {titulo} y el cierre dice {ley_del_cierre}: "
                             + ("queda la del título" if titulo_antes else "no se carga"))
            if not titulo_antes:
                continue
        otra_camara = OTRA_CAMARA.search(cuerpo)
        entrada = FECHA_ENTRADA.search(cuerpo)
        decreto = DECRETO.search(cuerpo[cierre.end(1):][:LARGO_DEL_CIERRE])
        camara, origen = camara_y_origen(expediente[2])
        fichas.append(Ficha(
            ley=titulo or ley_del_cierre, camara=camara, origen=origen, numero=int(expediente[1]), anio=int(expediente[3]),
            expediente_otra_camara=(
                f"{int(otra_camara[1])}-{otra_camara[2].upper()}-{otra_camara[3]}" if otra_camara else None),
            fecha_entrada=fecha_de(entrada[1]) if entrada else None,
            promulgacion=SOBRA_EN_PROMULGACION.sub("", cierre[2]).strip() or None,
            decreto=decreto[1].rstrip(".") if decreto else None,
            ordenes=ordenes_de(cuerpo[:cierre.start()]),
        ))
    return fichas, problemas


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sin-guardar", action="store_true", help="solo leer los PDF y mostrar el resumen")
    args = parser.parse_args()

    por_ley: dict[int, tuple[int, Ficha]] = {}
    for periodo, dossier in DOSSIERS.items():
        fichas, problemas = leer_fichas(leer_texto(bajar(periodo)))
        print(f"Período {periodo}: {len(fichas)} leyes, {sum(bool(f.ordenes) for f in fichas)} con Orden del Día,"
              f" {sum(bool(f.expediente_otra_camara) for f in fichas)} con expediente de la otra cámara,"
              f" {sum(bool(f.decreto) for f in fichas)} con decreto")
        esperadas = range(dossier.primera_ley, dossier.ultima_ley + 1)
        for ficha in fichas:
            if ficha.ley not in esperadas:
                problemas.append(f"la ley {ficha.ley} no es de este período: no se carga")
            elif ficha.ley in por_ley:
                problemas.append(f"la ley {ficha.ley} está repetida: queda la primera ficha")
            else:
                por_ley[ficha.ley] = periodo, ficha
        problemas += [f"falta la ley {ley}" for ley in esperadas if ley not in por_ley]
        for problema in problemas:
            print(f"  Revisar: {problema}")
    print(f"{len(por_ley)} leyes en total")
    if args.sin_guardar:
        return

    with conectar() as conexion, conexion.cursor() as cur:
        cur.execute("truncate tramite.ley_biblioteca cascade")
        cur.executemany(
            """
            insert into tramite.ley_biblioteca (ley_numero, periodo, camara, origen, numero, anio, expediente_otra_camara,
                                                fecha_entrada, promulgacion, decreto, url)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [(f.ley, periodo, f.camara, f.origen, f.numero, f.anio, f.expediente_otra_camara, f.fecha_entrada,
              f.promulgacion, f.decreto, DOSSIERS[periodo].url) for periodo, f in por_ley.values()],
        )
        cur.executemany(
            "insert into tramite.ley_biblioteca_orden_del_dia (ley_numero, camara, od_numero, od_anio) values (%s, %s, %s, %s)",
            [(f.ley, *orden) for _, f in por_ley.values() for orden in f.ordenes],
        )
        anotar_carga(cur, "leyes_biblioteca", "Biblioteca del Congreso · Trámite Parlamentario de Leyes sancionadas",
                     PAGINA, len(por_ley))
    print("Guardado en el esquema tramite.")


if __name__ == "__main__":
    main()
