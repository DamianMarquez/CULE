import { useEffect, useState } from "react";

// El valor, pero recién cuando dejó de cambiar un rato: para no pedir al servidor con cada letra que se escribe.
export function useDemorado<T>(valor: T, demoraMs = 250): T {
  const [demorado, setDemorado] = useState(valor);
  useEffect(() => {
    const espera = setTimeout(() => setDemorado(valor), demoraMs);
    return () => clearTimeout(espera);
  }, [valor, demoraMs]);
  return demorado;
}
