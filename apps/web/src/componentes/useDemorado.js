import { useEffect, useState } from "react";
// El valor, pero recién cuando dejó de cambiar un rato: para no pedir al servidor con cada letra que se escribe.
export function useDemorado(valor, demoraMs = 250) {
    const [demorado, setDemorado] = useState(valor);
    useEffect(() => {
        const espera = setTimeout(() => setDemorado(valor), demoraMs);
        return () => clearTimeout(espera);
    }, [valor, demoraMs]);
    return demorado;
}
