import type { ResumenAnio } from "./api";
import { describirAnios, formatearNumero, mediana } from "./formato";

export type Camara = "diputados" | "senado";

// Textos de cada cámara, para que las mismas vistas hablen bien de una u otra.
export const CAMARAS: Record<Camara, { nombre: string; enLaCamara: string; deLaCamara: string; legislador: string; legisladores: string; columna: string; columnaPlural: string }> = {
  diputados: { nombre: "Diputados", enLaCamara: "en Diputados", deLaCamara: "de Diputados", legislador: "diputado", legisladores: "diputados", columna: "Diputado", columnaPlural: "Diputados" },
  senado: { nombre: "Senado", enLaCamara: "en el Senado", deLaCamara: "del Senado", legislador: "senador", legisladores: "senadores", columna: "Senador", columnaPlural: "Senadores" },
};

// Aviso para los años elegidos con muy pocas votaciones nominales frente a un año típico de la cámara (menos de un cuarto
// de la mediana, sin contar el año en curso). Pasa en los primeros años de la fuente: que haya pocas actas no es que se votó poco.
export function avisoCoberturaVotaciones(camara: Camara, todos: ResumenAnio[], anios: number[]): string | null {
  const cerrados = todos.filter((fila) => !fila.enCurso);
  if (cerrados.length < 4) return null;
  const tipico = mediana(cerrados.map((fila) => fila.votaciones));
  const pocos = cerrados.filter((fila) => anios.includes(fila.anio) && fila.votaciones < tipico / 4);
  if (pocos.length === 0) return null;
  const cantidades = pocos.map((fila) => fila.votaciones);
  const rango = pocos.length === 1 ? formatearNumero(cantidades[0]) : `entre ${Math.min(...cantidades)} y ${Math.max(...cantidades)}`;
  return (
    `${describirAnios(pocos.map((fila) => fila.anio))}: pocas votaciones nominales registradas (${rango} por año, contra unas ` +
    `${formatearNumero(Math.round(tipico))} en un año típico). En esos años la mayoría de las votaciones se hacía a mano alzada ` +
    `("por signos"), sin registro de cómo votó cada ${CAMARAS[camara].legislador}, y la Cámara publica pocas actas nominales. ` +
    "Que haya pocas no quiere decir que se haya votado poco."
  );
}

// Años elegidos sin votaciones: antes del primer año con datos de la cámara, o simplemente sin actas cargadas.
export function avisoAniosSinVotaciones(camara: Camara, todos: ResumenAnio[], anios: number[]): string | null {
  const sinDatos = anios.filter((anio) => !todos.some((fila) => fila.anio === anio));
  if (sinDatos.length === 0 || todos.length === 0) return null;
  const primero = todos[0].anio;
  const anteriores = sinDatos.filter((anio) => anio < primero);
  const otros = sinDatos.filter((anio) => anio >= primero);
  return [
    anteriores.length > 0 && `Sin votaciones nominales ${CAMARAS[camara].deLaCamara} para ${describirAnios(anteriores)}: los datos que publica la Cámara empiezan en ${primero}.`,
    otros.length > 0 && `Sin votaciones cargadas para ${describirAnios(otros)}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
