"""Carga en el Postgres local de qué proyecto salió cada ley, según la Biblioteca del Congreso.

Fuente: dossiers "Trámite Parlamentario de Leyes sancionadas" (https://bcn.gob.ar/la-biblioteca/publicaciones/dossiers),
un PDF por período legislativo, del 133 al 142 (marzo de 2015 a febrero de 2025). De cada ley se guardan el expediente,
el de la otra cámara, las Órdenes del Día y la promulgación. Los PDF quedan en apps/ingesta/.cache/bcn_leyes/ y no se
vuelven a bajar.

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
DOSSIERS = {
    133: "DOSSIER-Leg-N106-LEYES-SANCIONADAS-PERIODO-133.pdf",
    134: "DOSSIER-LEG-N123-Tramite-Parlamentario-de-Leyes-sancionadas-pl-134--2016.pdf",
    135: "DOSSIER-LEGISLATIVO-Nro-148.pdf",
    136: "DOSSIERLEGISLATIVOn179TRAMILEGLEYES-SANCIONADAS-2018.docx.pdf",
    137: "DOSSIERLEGISLATIVON199TRAMITEPARLAMENTARIODELASLEYES-SANCIONADASPERIODO137-2019-20-2.pdf",
    138: "dossier-legislativo-n-217.pdf",
    139: "Dossier-243-legis-tramite-parlamentarios-abr-2023.pdf",
    140: "Dossier-246-legis-tramite-parlamentarios-abr-2023.pdf",
    141: "Dossier-298-legis-tramite-parlamentarios-jul-2024.pdf",
    142: "Dossier-315-legis-tramite-parlamentarios-jul-2025.pdf",
}
CACHE = Path(__file__).parent / ".cache" / "bcn_leyes"
PAUSA_SEGUNDOS = 2

# La ficha de cada ley va de un "Proyecto de: LEY" al siguiente. Su número está en el cierre ("PODER EJECUTIVO LEY Nº
# 27563") y se verifica con el del título, que según el año aparece justo antes de la ficha ("LEY Nº: 27563") o, por
# cómo sale el texto del PDF, en el medio ("LEY NÚMERO: 27158").
COMIENZO = re.compile(r"Proyecto\s+de:\s*LEY\b", re.I)
NUMERO_DE_LEY = r"(\d{2}\.?\d{3})\b"
CIERRE = re.compile(rf"PODER\s+EJECUTIVO\s+LEY\s+N[º°]\s*{NUMERO_DE_LEY}[^\n]*\n\s*([^\n]*)", re.I)
TITULO_ANTES = re.compile(rf"LEY\s+N[º°]\s*:\s*{NUMERO_DE_LEY}", re.I)
TITULO_EN_EL_MEDIO = re.compile(rf"LEY\s+N[ÚU]MERO\s*:\s*{NUMERO_DE_LEY}", re.I)

EXPEDIENTE = re.compile(r"Número:\s*(\d+)\s+Ingresado por:\s*([^\n]+?)\s*\n\s*Año:\s*(\d{4})", re.I)
FECHA_ENTRADA = re.compile(r"Fecha de entrada:\s*(\S+)", re.I)
SECUNDARIO = re.compile(r"Expediente secundario:\s*(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4})", re.I)
DECRETO = re.compile(r"DECRETO:\s*N[º°]\s*([\d.]+(?:/\d+)?)", re.I)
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
        respuesta = requests.get(ADJUNTOS + DOSSIERS[periodo], timeout=120, headers=USER_AGENT)
        respuesta.raise_for_status()
        if not respuesta.content.startswith(b"%PDF"):
            raise SystemExit(f"El dossier del período {periodo} no vino como PDF: {respuesta.url}")
        CACHE.mkdir(parents=True, exist_ok=True)
        archivo.write_bytes(respuesta.content)
        time.sleep(PAUSA_SEGUNDOS)
    return archivo


def ley_de(encontrada: re.Match | None) -> int | None:
    return int(encontrada[1].replace(".", "")) if encontrada else None


def camara_y_origen(ingresado_por: str) -> tuple[str, str]:
    """'CÁMARA DE SENADORES' -> senado, S; 'DIPUTADOS P.E.' -> diputados, PE; 'DIPUTADOS JEFE DE GABINETE' -> diputados, JGM."""
    texto = ingresado_por.upper()
    camara = "diputados" if "DIPUTADOS" in texto else "senado"
    if "GABINETE" in texto:
        return camara, "JGM"
    if "P.E" in texto or "EJECUTIVO" in texto:
        return camara, "PE"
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
        cierre = CIERRE.search(cuerpo)
        titulos_antes = list(TITULO_ANTES.finditer(texto, fin_anterior, desde))
        titulo = ley_de(titulos_antes[-1] if titulos_antes else TITULO_EN_EL_MEDIO.search(cuerpo))
        ley = ley_de(cierre) or titulo
        expediente = EXPEDIENTE.search(cuerpo)
        fin_anterior = desde + cierre.end() if cierre else desde
        if not ley or not expediente:
            problemas.append(f"ficha sin {'expediente' if ley else 'número de ley'}: {' '.join(cuerpo[:120].split())}")
            continue
        if titulo and titulo != ley:
            problemas.append(f"el título dice ley {titulo} y el cierre dice {ley}")
            continue
        secundario = SECUNDARIO.search(cuerpo)
        entrada = FECHA_ENTRADA.search(cuerpo)
        final = cuerpo[cierre.start():] if cierre else ""
        decreto = DECRETO.search(final)
        camara, origen = camara_y_origen(expediente[2])
        fichas.append(Ficha(
            ley=ley, camara=camara, origen=origen, numero=int(expediente[1]), anio=int(expediente[3]),
            expediente_otra_camara=f"{int(secundario[1])}-{secundario[2].upper()}-{secundario[3]}" if secundario else None,
            fecha_entrada=fecha_de(entrada[1]) if entrada else None,
            promulgacion=cierre[2].strip() or None if cierre else None,
            decreto=decreto[1] if decreto else None,
            ordenes=ordenes_de(cuerpo),
        ))
    return fichas, problemas


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sin-guardar", action="store_true", help="solo leer los PDF y mostrar el resumen")
    args = parser.parse_args()

    por_ley: dict[int, tuple[int, Ficha]] = {}
    for periodo in DOSSIERS:
        texto = "\n".join(pagina.extract_text() for pagina in PdfReader(bajar(periodo)).pages)
        fichas, problemas = leer_fichas(texto)
        print(f"Período {periodo}: {len(fichas)} leyes, {sum(bool(f.ordenes) for f in fichas)} con Orden del Día")
        for ficha in fichas:
            if ficha.ley in por_ley:
                problemas.append(f"la ley {ficha.ley} está repetida: queda la primera ficha")
            else:
                por_ley[ficha.ley] = periodo, ficha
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
              f.promulgacion, f.decreto, ADJUNTOS + DOSSIERS[periodo]) for periodo, f in por_ley.values()],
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
