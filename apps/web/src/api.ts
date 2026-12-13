import { useEffect, useState } from "react";

// Tipos de las respuestas del BFF (apps/bff/src).
export interface Fuente {
  nombre: string;
  organismo: string;
  url: string;
  esOficial: boolean;
  descargadoEn: string;
}

export interface ResumenAnio {
  anio: number;
  enCurso: boolean;
  votaciones: number;
  sesiones: number;
  afirmativas: number;
  negativas: number;
  fuentes: Fuente[];
}

export interface ResumenVotaciones {
  aclaracion: string;
  anios: ResumenAnio[];
}

export interface Votacion {
  actaId: number;
  fechaHora: string;
  titulo: string;
  resultado: "afirmativo" | "negativo" | null;
  tipoMayoria: string | null;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
  periodo: number;
  reunion: number;
  fuente: Fuente;
  urlActaOficial: string;
}

export interface VotacionesDelAnio {
  anio: number;
  votaciones: Votacion[];
}

// Buscador por título (/api/votaciones/buscar): total = todas las que coinciden, aunque vengan menos.
export interface VotacionesEncontradas {
  total: number;
  votaciones: (Votacion & { camara: "diputados" | "senado" })[];
}

export interface LegisladoresEncontrados {
  legisladores: {
    id: number;
    camara: "diputados" | "senado";
    nombre: string;
    votaciones: number;
    // Días (AAAA-MM-DD) de su primera y su última votación nominal.
    primeraVotacion: string;
    ultimaVotacion: string;
    ultimoBloque: string;
    distrito: string | null;
  }[];
  hayMas: boolean;
}

export interface UltimasVotaciones {
  votaciones: Pick<Votacion, "actaId" | "fechaHora" | "titulo" | "resultado" | "afirmativos" | "negativos" | "abstenciones" | "ausentes" | "fuente">[];
}

export type Voto = "afirmativo" | "negativo" | "abstencion" | "ausente" | "presidente" | "sin_votar";

// Una votación con el detalle por bloque y por legislador (vista por votación).
export interface Acta {
  votacion: Votacion & { presidente: string | null };
  bloques: ({ nombre: string } & Record<Voto, number>)[];
  votos: { id: number; nombre: string; bloque: string; distrito: string | null; voto: Voto }[];
}

export interface BloquesDeAnios {
  bloques: {
    nombre: string;
    // Personas distintas que votaron con ese bloque y bancas que tuvo en promedio en cada votación.
    integrantes: number;
    votaciones: number;
    bancasPromedio: number;
    votos: number;
    ausencias: number;
    // Votos emitidos cuando el bloque tuvo 2 o más presentes, y cuántos coincidieron con la mayoría del bloque.
    emitidos: number;
    alineados: number;
  }[];
  fuentes: Fuente[];
}

export interface IntegrantesBloque {
  nombre: string;
  integrantes: {
    id: number;
    nombre: string;
    distrito: string | null;
    votaciones: number;
    ausencias: number;
    // Votos emitidos en los que el bloque tuvo una postura clara, y cuántos coincidieron con ella.
    comparables: number;
    conSuBloque: number;
  }[];
  fuentes: Fuente[];
}

export interface ListaLegisladores {
  legisladores: { id: number; nombre: string; ultimoBloque: string; distrito: string | null; votaciones: number }[];
}

export interface FichaLegislador {
  legislador: { id: number; nombre: string };
  bloques: { nombre: string; distrito: string | null; desde: string; hasta: string; votaciones: number }[];
  historial: {
    actaId: number;
    fechaHora: string;
    titulo: string;
    resultado: Votacion["resultado"];
    voto: Voto;
    bloque: string;
    conSuBloque: boolean | null;
    urlActaOficial: string;
  }[];
  fuentes: Fuente[];
}

export interface ActividadPorDia {
  dias: { fecha: string; votaciones: number }[];
  fuentes: Fuente[];
}

export interface PresentismoLegisladores {
  legisladores: {
    id: number;
    nombre: string;
    ultimoBloque: string;
    distrito: string | null;
    votaciones: number;
    ausencias: number;
    // Sesiones con votación nominal en las que figuraba; ausente = faltó a todas sus votaciones; parcial = solo a algunas.
    sesiones: number;
    sesionesAusente: number;
    sesionesParcial: number;
  }[];
  fuentes: Fuente[];
}

export type GrupoGasto = "camara" | "servicio_comun" | "organismo_externo";

export interface GastoAnio {
  anio: number;
  enCurso: boolean;
  congreso: { vigente: number; devengado: number };
  porCamara: { diputados: number; senado: number; serviciosComunes: number };
  organismosExternos: number;
  porInciso: { nombre: string; devengado: number }[];
  porServicio: { nombre: string; grupo: GrupoGasto; devengado: number }[];
  factorPesosConstantes: number | null;
  referencias: { dolar: number | null; pbi: number | null; gastoEstado: number | null };
}

export interface ResumenGasto {
  aclaracion: string;
  pesosConstantesDe: { anio: number; meses: number } | null;
  anios: GastoAnio[];
  fuentes: Fuente[];
  fuentesIndicadores: Record<"ipc" | "dolar" | "pbi" | "gastoEstado", Fuente[]>;
}

export interface ResumenLeyesAnio {
  anio: number;
  enCurso: boolean;
  leyes: number;
  articulos: number;
  sinConteo: number;
  sinPublicar: number[];
}

export interface ResumenLeyes {
  aclaracion: string;
  anios: ResumenLeyesAnio[];
  fuentes: Fuente[];
}

export interface Ley {
  numero: number;
  fechaSancion: string;
  fechaBoletin: string | null;
  titulo: string;
  resumen: string | null;
  articulos: number | null;
  terminaEnComuniquese: boolean | null;
  urlTexto: string;
  fuente: Fuente;
}

export interface LeyesDelAnio {
  anio: number;
  leyes: Ley[];
}

// Catálogo de datos abiertos (/api/datos): cada conjunto con sus archivos (CSV y JSON en /datos/{nombre}.csv|json).
export interface ArchivoDeDatos {
  nombre: string;
  camara: "diputados" | "senado" | null;
  anio: number | null;
}

export interface CatalogoDeDatos {
  licencia: { nombre: string; url: string; cita: string };
  conjuntos: { id: string; titulo: string; descripcion: string; columnas: { nombre: string; descripcion: string }[]; archivos: ArchivoDeDatos[] }[];
}

export type Pedido<T> = { estado: "cargando" } | { estado: "error" } | { estado: "listo"; datos: T };

// Pide una ruta del BFF y vuelve a pedir cuando cambia. Descarta respuestas viejas si la ruta cambió en el medio.
// Sin ruta (null) no pide nada y queda "inactivo": por ejemplo, un buscador con menos de 2 letras.
export function usePedido<T>(ruta: string): Pedido<T>;
export function usePedido<T>(ruta: string | null): Pedido<T> | { estado: "inactivo" };
export function usePedido<T>(ruta: string | null): Pedido<T> | { estado: "inactivo" } {
  const [pedido, setPedido] = useState<Pedido<T> | { estado: "inactivo" }>({ estado: ruta === null ? "inactivo" : "cargando" });

  useEffect(() => {
    if (ruta === null) {
      setPedido({ estado: "inactivo" });
      return;
    }
    const control = new AbortController();
    setPedido({ estado: "cargando" });
    fetch(ruta, { signal: control.signal })
      .then((respuesta) => {
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        return respuesta.json() as Promise<T>;
      })
      .then((datos) => setPedido({ estado: "listo", datos }))
      .catch((error: unknown) => {
        if (!control.signal.aborted) {
          console.error(error);
          setPedido({ estado: "error" });
        }
      });
    return () => control.abort();
  }, [ruta]);

  return pedido;
}
