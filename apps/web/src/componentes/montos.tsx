import { createContext, useContext, useState, type ReactNode } from "react";
import { formatearMonto, type Moneda } from "../formato";
import { sonarCambioDeEscala } from "./sonidoEscala";
import { prefiereSinMovimiento } from "./useNumeroAnimado";

// Lo que tarda el paso de montos resumidos a completos (y al revés): largo a propósito, para que se sienta la escala.
export const DURACION_CAMBIO_DE_ESCALA_MS = 2400;

interface Montos {
  completos: boolean;
  conSonido: boolean;
  cambiarCompletos: (completos: boolean) => void;
  cambiarSonido: (conSonido: boolean) => void;
  formatoDe: (moneda: Moneda) => (monto: number) => string;
}

const CLAVE_COMPLETOS = "cule.montosCompletos";
const CLAVE_SONIDO = "cule.montosConSonido";
const leer = (clave: string, porDefecto: boolean) => {
  const guardado = localStorage.getItem(clave);
  return guardado === null ? porDefecto : guardado === "si";
};
const guardar = (clave: string, valor: boolean) => localStorage.setItem(clave, valor ? "si" : "no");

const ContextoMontos = createContext<Montos | null>(null);

// Cómo se escriben los montos en todo el sitio: resumidos en millones o con todos sus dígitos. La elección se recuerda.
export function ProveedorMontos({ children }: { children: ReactNode }) {
  const [completos, setCompletos] = useState(() => leer(CLAVE_COMPLETOS, false));
  const [conSonido, setConSonido] = useState(() => leer(CLAVE_SONIDO, true));

  const montos: Montos = {
    completos,
    conSonido,
    cambiarCompletos: (nuevo) => {
      // El sonido sale del clic del usuario, que es lo que el navegador pide para reproducir audio.
      if (conSonido && !prefiereSinMovimiento()) sonarCambioDeEscala(nuevo ? "sube" : "baja", DURACION_CAMBIO_DE_ESCALA_MS);
      guardar(CLAVE_COMPLETOS, nuevo);
      setCompletos(nuevo);
    },
    cambiarSonido: (nuevo) => {
      guardar(CLAVE_SONIDO, nuevo);
      setConSonido(nuevo);
    },
    formatoDe: (moneda) => (monto) => formatearMonto(monto, moneda, completos),
  };

  return <ContextoMontos.Provider value={montos}>{children}</ContextoMontos.Provider>;
}

export function useMontos(): Montos {
  const montos = useContext(ContextoMontos);
  if (!montos) throw new Error("useMontos necesita estar dentro de ProveedorMontos");
  return montos;
}
