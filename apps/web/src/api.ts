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
  urlActaOficial: string | null;
}

export interface VotacionesDelAnio {
  anio: number;
  votaciones: Votacion[];
}

export interface ActividadPorDia {
  dias: { fecha: string; votaciones: number }[];
  fuentes: Fuente[];
}

export interface PresentismoLegisladores {
  legisladores: {
    nombre: string;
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

export type Pedido<T> = { estado: "cargando" } | { estado: "error" } | { estado: "listo"; datos: T };

// Pide una ruta del BFF y vuelve a pedir cuando cambia. Descarta respuestas viejas si la ruta cambió en el medio.
export function usePedido<T>(ruta: string): Pedido<T> {
  const [pedido, setPedido] = useState<Pedido<T>>({ estado: "cargando" });

  useEffect(() => {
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
