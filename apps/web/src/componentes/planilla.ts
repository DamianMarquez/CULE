import type { Fuente } from "../api";
import { slugDe } from "../navegacion";

// Los datos de un gráfico o una tabla tal como se ven, para bajarlos. Las celdas vacías van como null.
export interface Planilla {
  columnas: string[];
  filas: (string | number | null)[][];
}

// Lo que acompaña a los datos para que se entiendan fuera del sitio: de qué son, con qué filtros y de dónde salen.
export interface DatosDeOrigen {
  titulo: string;
  detalle: string;
  fuentes: Fuente[];
}

export const nombreDePlanilla = (titulo: string, extension: "csv" | "xlsx") => `cule-${slugDe(titulo)}.${extension}`;

export function bajarArchivo(archivo: Blob, nombre: string) {
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Filas que explican el origen: van en una hoja aparte del Excel, para que la hoja de datos quede lista para usar.
const filasDeOrigen = ({ titulo, detalle, fuentes }: DatosDeOrigen): Planilla => ({
  columnas: ["Dato", "Valor"],
  filas: [
    ["Título", titulo],
    ["Filtros", detalle],
    ["Descargado de", window.location.href],
    ["Descargado el", new Date().toLocaleString("es-AR")],
    ...fuentes.map((fuente) => [
      fuente.esOficial ? "Fuente original" : "Fuente original (no oficial)",
      `${fuente.nombre} · ${fuente.organismo} · ${fuente.url}`,
    ]),
    ["Licencia", "CC BY 4.0: podés usar estos datos citando a cule.ar y a la fuente original."],
  ],
});

// CSV con coma y BOM, que es como Excel y Google Sheets lo abren sin romper las tildes.
export function csvDe({ columnas, filas }: Planilla): Blob {
  const celda = (valor: string | number | null) => {
    if (valor === null) return "";
    const texto = String(valor);
    return /[",\n\r]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
  };
  const lineas = [columnas, ...filas].map((fila) => fila.map(celda).join(","));
  return new Blob(["﻿", lineas.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

// --- Excel (.xlsx) ---
// Un .xlsx es un zip con unos pocos XML. Se arma a mano (sin comprimir) para no sumar una librería pesada por un botón.

const xml = (texto: string) =>
  texto
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function hojaXml({ columnas, filas }: Planilla): string {
  const celda = (valor: string | number | null) => {
    if (valor === null) return "<c/>";
    if (typeof valor === "number") return `<c><v>${valor}</v></c>`;
    return `<c t="inlineStr"><is><t xml:space="preserve">${xml(valor)}</t></is></c>`;
  };
  // La primera fila (encabezados) queda fija al bajar.
  const filasXml = [columnas, ...filas].map((fila) => `<row>${fila.map(celda).join("")}</row>`).join("");
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<sheetData>${filasXml}</sheetData></worksheet>`
  );
}

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(datos: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of datos) crc = TABLA_CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Zip "stored" (método 0): encabezado local + datos por archivo, después el directorio central y su cierre.
function zip(archivos: { nombre: string; contenido: string }[]): Blob {
  const codificador = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let desplazamiento = 0;

  for (const archivo of archivos) {
    const nombre = codificador.encode(archivo.nombre);
    const datos = codificador.encode(archivo.contenido);
    const crc = crc32(datos);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nombre.length, true);

    const entrada = new DataView(new ArrayBuffer(46));
    entrada.setUint32(0, 0x02014b50, true);
    entrada.setUint16(4, 20, true);
    entrada.setUint16(6, 20, true);
    entrada.setUint16(8, 0x0800, true);
    entrada.setUint32(16, crc, true);
    entrada.setUint32(20, datos.length, true);
    entrada.setUint32(24, datos.length, true);
    entrada.setUint16(28, nombre.length, true);
    entrada.setUint32(42, desplazamiento, true);

    partes.push(new Uint8Array(local.buffer), nombre, datos);
    central.push(new Uint8Array(entrada.buffer), nombre);
    desplazamiento += 30 + nombre.length + datos.length;
  }

  const tamanioCentral = central.reduce((total, parte) => total + parte.length, 0);
  const cierre = new DataView(new ArrayBuffer(22));
  cierre.setUint32(0, 0x06054b50, true);
  cierre.setUint16(8, archivos.length, true);
  cierre.setUint16(10, archivos.length, true);
  cierre.setUint32(12, tamanioCentral, true);
  cierre.setUint32(16, desplazamiento, true);

  return new Blob([...partes, ...central, new Uint8Array(cierre.buffer)] as BlobPart[], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

// Libro con dos hojas: "Datos" y "Fuente" (título, filtros, fuentes y licencia).
export function xlsxDe(planilla: Planilla, origen: DatosDeOrigen): Blob {
  const hojas = [
    { nombre: "Datos", contenido: hojaXml(planilla) },
    { nombre: "Fuente", contenido: hojaXml(filasDeOrigen(origen)) },
  ];
  const relacion = (n: number) =>
    `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`;
  return zip([
    {
      nombre: "[Content_Types].xml",
      contenido:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        hojas
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join("") +
        "</Types>",
    },
    {
      nombre: "_rels/.rels",
      contenido:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
    },
    {
      nombre: "xl/workbook.xml",
      contenido:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        hojas.map((hoja, i) => `<sheet name="${hoja.nombre}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        "</sheets></workbook>",
    },
    {
      nombre: "xl/_rels/workbook.xml.rels",
      contenido:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        hojas.map((_, i) => relacion(i + 1)).join("") +
        "</Relationships>",
    },
    ...hojas.map((hoja, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, contenido: hoja.contenido })),
  ]);
}
