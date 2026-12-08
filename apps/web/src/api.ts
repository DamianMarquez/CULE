import { useEffect, useState } from "react";

// Tipos de las respuestas del BFF (apps/bff/src/votaciones.ts).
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
  legisladores: { nombre: string; votaciones: number; ausencias: number }[];
  fuentes: Fuente[];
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
