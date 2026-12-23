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

// Votaciones y leyes durante cada mandato presidencial, con las más ajustadas según una regla automática.
export interface LineaDeTiempo {
  votacionesDesde: string | null;
  leyesDesde: string | null;
  presidencias: {
    nombre: string;
    desde: string;
    // Inicio de la siguiente; null = en curso.
    hasta: string | null;
    interino: boolean;
    votaciones: number;
    afirmativas: number;
    negativas: number;
    leyes: number;
    masAjustadas: (Pick<Votacion, "actaId" | "fechaHora" | "titulo" | "resultado" | "afirmativos" | "negativos" | "abstenciones" | "ausentes" | "urlActaOficial">)[];
  }[];
  criterio: string;
  fuentes: Fuente[];
}

// Bancas de hoy para el poroteo: de la nómina oficial o, si no está cargada, de la última votación.
export interface Composicion {
  bancas: number;
  origen: "nomina" | "ultima_votacion";
  miembros: { id: string; nombre: string; distrito: string | null; bloque: string; legisladorId: number | null }[];
  fuentes: Fuente[];
}

export type Voto = "afirmativo" | "negativo" | "abstencion" | "ausente" | "presidente" | "sin_votar";
type VotoEmitido = Extract<Voto, "afirmativo" | "negativo" | "abstencion">;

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
    // Votaciones con 2 o más presentes del bloque, en cuántas votó todo junto e índice de Rice promedio (0 a 1, null sin datos).
    votacionesComparables: number;
    unanimes: number;
    rice: number | null;
  }[];
  fuentes: Fuente[];
}

// Postura de un bloque en una votación: lo que votó su mayoría, "partido" si empató y "ausente" si no hubo nadie presente.
export type PosturaDeBloque = VotoEmitido | "partido" | "ausente";

// Pares de bloques y en cuántas votaciones (en que los dos tuvieron postura) votaron lo mismo.
export interface CoincidenciaBloques {
  pares: { bloqueA: string; bloqueB: string; votaciones: number; coinciden: number }[];
  fuentes: Fuente[];
}

export interface VotacionesDePar {
  // Solo votaciones en que los dos tuvieron postura: lo que votó la mayoría de cada uno.
  votaciones: (Pick<Votacion, "actaId" | "fechaHora" | "titulo" | "resultado"> & { votoA: VotoEmitido; votoB: VotoEmitido })[];
}

// Votaciones en que un bloque no votó todo junto, con el reparto de sus votos.
export interface VotacionesPartidas {
  votaciones: (Pick<Votacion, "actaId" | "fechaHora" | "titulo" | "resultado" | "afirmativos" | "negativos" | "abstenciones"> & {
    ausencias: number;
  })[];
}

export interface BloquesPorProvincia {
  provincias: { provincia: string; bloques: { nombre: string; legisladores: number }[] }[];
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
  // Los bloques con más votos en esas votaciones, de mayor a menor: sus posturas van en cada fila del historial.
  bloquesGrandes: string[];
  // Según la nómina oficial (Diputados desde 2007), con votaciones y ausencias desde que asumió hasta que dejó la banca.
  mandatos: {
    idOficial: string;
    distrito: string | null;
    inicio: string;
    fin: string;
    asumio: string | null;
    cese: string | null;
    partido: string | null;
    bloques: { nombre: string; desde: string; hasta: string }[];
    observaciones: string | null;
    votaciones: number;
    ausencias: number;
    urlOficial: string | null;
  }[];
  // Viajes pagados por la cámara (solo Diputados los publica), con lugares y viáticos tal como los publica cada archivo.
  misiones: {
    inicio: string;
    fin: string;
    lugar: string | null;
    motivo: string;
    invita: string | null;
    bloque: string | null;
    viaticosOtorgados: string | null;
    viaticosConsumidos: string | null;
    archivo: string;
  }[];
  // Pasajes agrupados por mes (en 2018-2019, por semestre), tipo, origen y destino.
  viajesNacionales: {
    desde: string;
    hasta: string;
    tipo: "aereo" | "terrestre" | null;
    origen: string | null;
    destino: string | null;
    tramos: number;
    archivo: string;
  }[];
  historial: {
    actaId: number;
    fechaHora: string;
    titulo: string;
    resultado: Votacion["resultado"];
    voto: Voto;
    bloque: string;
    conSuBloque: boolean | null;
    posturas: Partial<Record<string, PosturaDeBloque>>;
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

// Comisiones (/api/comisiones): esquema tramite, por ahora solo en el Postgres local.
// Cobertura: desde y hasta qué fecha hay datos de cada carga (null = sin fechas, como la composición actual).
export interface CoberturaDeFuente {
  fuente: string;
  desde: string | null;
  hasta: string | null;
}

export interface ReunionDeComision {
  camara: "diputados" | "senado";
  id: string;
  fecha: string;
  hora: string | null;
  lugar: string | null;
  suspendida: boolean;
  titulo: string;
  temario: string | null;
  citacionUrl: string | null;
  expedientes: string[];
}

export interface AgendaDeComisiones {
  reuniones: ReunionDeComision[];
  cobertura: CoberturaDeFuente[];
  fuentes: Fuente[];
}

// Actividad en los años pedidos: reuniones con parte, proyectos estudiados y dictaminados, y proyectos que le giraron.
export interface ActividadDeComision {
  reuniones: number;
  estudiados: number;
  dictaminados: number;
  girados: number;
}

export interface ComisionEnLista extends ActividadDeComision {
  slug: string;
  nombre: string;
  tipo: "permanente" | "especial";
  integrantes: number;
  presidente: string | null;
}

export interface ListaDeComisiones {
  anios: number[];
  comisiones: ComisionEnLista[];
  cobertura: CoberturaDeFuente[];
  fuentes: Fuente[];
}

export interface ParteDeComision {
  id: string;
  fecha: string;
  conjunta: boolean;
  comisiones: string[];
  varios: string | null;
  iniciados: number;
  continuados: number;
  mixtos: number;
  dictamenes: { expediente: string; titulo: string | null; resultado: string | null }[];
}

export interface FichaDeComision {
  anios: number[];
  comision: Omit<ComisionEnLista, keyof ActividadDeComision> & { url: string };
  autoridades: { cargo: string; nombre: string; bloque: string | null; distrito: string | null }[];
  integrantes: { nombre: string; bloque: string | null; distrito: string | null }[];
  actividad: (ActividadDeComision & { anio: number; ultima: string | null })[];
  partes: ParteDeComision[];
  citaciones: ReunionDeComision[];
  cobertura: CoberturaDeFuente[];
  fuentes: Fuente[];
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
