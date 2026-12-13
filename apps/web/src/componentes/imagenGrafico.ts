import type { Fuente } from "../api";
import { slugDe } from "../navegacion";

// Arma un PNG de un gráfico (su SVG) con título, leyenda, fuente y la marca del sitio, listo para compartir en redes.
// El SVG usa variables y clases del CSS del sitio, que fuera de la página no existen: antes de copiarlo se le escriben
// en cada elemento los colores y tipografías que el navegador ya calculó.

// El color va como valor CSS (var(--serie-1)) o como la clase que ya lo pinta en la leyenda de la página.
export type ItemLeyenda = { nombre: string } & ({ color: string } | { clase: string });

export interface Pieza {
  svg: SVGSVGElement;
  titulo: string;
  // Debajo del título: la sección, la vista elegida, etc.
  detalle: string;
  leyenda: ItemLeyenda[];
  fuentes: Fuente[];
}

const ESCALA = 2;
const MARGEN = 28;
const SITIO = "cule.ar";
const PROPIEDADES = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
  "visibility",
] as const;

// Un color escrito como var(--serie-1), o el fondo de una clase, pasado a rgb tal como lo ve el usuario ahora (modo claro u oscuro).
function resolverColor(valor: string | { clase: string }, dentroDe: Element): string {
  const prueba = document.createElement("span");
  if (typeof valor === "string") prueba.style.backgroundColor = valor;
  else prueba.className = valor.clase;
  dentroDe.append(prueba);
  const color = getComputedStyle(prueba).backgroundColor;
  prueba.remove();
  return color;
}

// Fondo real detrás del gráfico: el primer ancestro que no sea transparente.
function fondoDe(elemento: Element): string {
  for (let actual: Element | null = elemento; actual; actual = actual.parentElement) {
    const fondo = getComputedStyle(actual).backgroundColor;
    if (fondo !== "rgba(0, 0, 0, 0)" && fondo !== "transparent") return fondo;
  }
  return "#ffffff";
}

function svgAImagen(original: SVGSVGElement): Promise<{ imagen: HTMLImageElement; ancho: number; alto: number }> {
  const { width: ancho, height: alto } = original.getBoundingClientRect();
  const copia = original.cloneNode(true) as SVGSVGElement;
  const originales = [original, ...original.querySelectorAll("*")];
  const copias = [copia, ...copia.querySelectorAll("*")];
  originales.forEach((elemento, i) => {
    const calculado = getComputedStyle(elemento);
    const estilo = PROPIEDADES.map((propiedad) => `${propiedad}:${calculado.getPropertyValue(propiedad)}`).join(";");
    copias[i].setAttribute("style", estilo);
  });
  copia.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copia.setAttribute("width", String(ancho));
  copia.setAttribute("height", String(alto));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copia)], { type: "image/svg+xml" }));
  return new Promise((resolver, rechazar) => {
    const imagen = new Image();
    imagen.onload = () => {
      URL.revokeObjectURL(url);
      resolver({ imagen, ancho, alto });
    };
    imagen.onerror = rechazar;
    imagen.src = url;
  });
}

// Corta un texto en renglones que entren en el ancho dado.
function renglones(contexto: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const lineas: string[] = [];
  let linea = "";
  for (const palabra of texto.split(" ")) {
    const prueba = linea ? `${linea} ${palabra}` : palabra;
    if (linea && contexto.measureText(prueba).width > ancho) {
      lineas.push(linea);
      linea = palabra;
    } else linea = prueba;
  }
  if (linea) lineas.push(linea);
  return lineas;
}

const describirFuentes = (fuentes: Fuente[]) => {
  const unicas = [...new Set(fuentes.map((fuente) => `${fuente.nombre} (${fuente.organismo})`))];
  return unicas.length > 0 ? `Fuente: ${unicas.join(" · ")}` : "";
};

export async function armarImagen({ svg, titulo, detalle, leyenda, fuentes }: Pieza): Promise<Blob> {
  const { imagen, ancho: anchoSvg, alto: altoSvg } = await svgAImagen(svg);
  const ancho = Math.max(anchoSvg, 560) + MARGEN * 2;
  const familia = getComputedStyle(document.body).fontFamily;
  const colores = {
    fondo: fondoDe(svg),
    texto: resolverColor("var(--texto)", svg),
    secundario: resolverColor("var(--texto-secundario)", svg),
  };

  const lienzo = document.createElement("canvas");
  const contexto = lienzo.getContext("2d")!;
  // Primero se mide todo (con el mismo contexto) para saber el alto final.
  const tipo = (tamanio: number, peso = 400) => `${peso} ${tamanio}px ${familia}`;
  contexto.font = tipo(20, 700);
  const lineasTitulo = renglones(contexto, titulo, ancho - MARGEN * 2);
  contexto.font = tipo(13);
  const lineasDetalle = detalle ? renglones(contexto, detalle, ancho - MARGEN * 2) : [];
  const lineasFuente = renglones(contexto, describirFuentes(fuentes), ancho - MARGEN * 2 - 80);
  const altoLeyenda = leyenda.length > 0 ? 26 : 0;
  const alto = MARGEN + lineasTitulo.length * 26 + lineasDetalle.length * 18 + 12 + altoLeyenda + altoSvg + 16 + Math.max(1, lineasFuente.length) * 18 + MARGEN;

  lienzo.width = ancho * ESCALA;
  lienzo.height = alto * ESCALA;
  contexto.scale(ESCALA, ESCALA);
  contexto.fillStyle = colores.fondo;
  contexto.fillRect(0, 0, ancho, alto);
  contexto.textBaseline = "top";

  let y = MARGEN;
  contexto.fillStyle = colores.texto;
  contexto.font = tipo(20, 700);
  for (const linea of lineasTitulo) {
    contexto.fillText(linea, MARGEN, y);
    y += 26;
  }
  contexto.fillStyle = colores.secundario;
  contexto.font = tipo(13);
  for (const linea of lineasDetalle) {
    contexto.fillText(linea, MARGEN, y);
    y += 18;
  }
  y += 12;

  if (leyenda.length > 0) {
    let x = MARGEN;
    for (const item of leyenda) {
      contexto.fillStyle = resolverColor("color" in item ? item.color : { clase: item.clase }, svg);
      contexto.fillRect(x, y + 2, 12, 12);
      contexto.fillStyle = colores.texto;
      contexto.fillText(item.nombre, x + 18, y);
      x += 18 + contexto.measureText(item.nombre).width + 20;
    }
    y += altoLeyenda;
  }

  contexto.drawImage(imagen, MARGEN, y, anchoSvg, altoSvg);
  y += altoSvg + 16;

  contexto.fillStyle = colores.secundario;
  contexto.font = tipo(12);
  lineasFuente.forEach((linea, i) => contexto.fillText(linea, MARGEN, y + i * 18));
  contexto.fillStyle = resolverColor("var(--acento)", svg);
  contexto.font = tipo(15, 800);
  contexto.textAlign = "right";
  contexto.fillText(SITIO, ancho - MARGEN, y);

  return new Promise((resolver, rechazar) => lienzo.toBlob((blob) => (blob ? resolver(blob) : rechazar(new Error("No se pudo armar la imagen"))), "image/png"));
}

// "Gasto devengado por año" -> "cule-gasto-devengado-por-ano.png"
export const nombreDeArchivo = (titulo: string) => `cule-${slugDe(titulo)}.png`;
