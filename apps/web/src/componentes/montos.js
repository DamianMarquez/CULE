import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext, useState } from "react";
import { formatearMonto } from "../formato";
import { sonarCambioDeEscala } from "./sonidoEscala";
import { prefiereSinMovimiento } from "./useNumeroAnimado";
// Lo que tarda el paso de montos resumidos a completos (y al revés): largo a propósito, para que se sienta la escala.
export const DURACION_CAMBIO_DE_ESCALA_MS = 2400;
const CLAVE_COMPLETOS = "cule.montosCompletos";
const CLAVE_SONIDO = "cule.montosConSonido";
const leer = (clave, porDefecto) => {
    const guardado = localStorage.getItem(clave);
    return guardado === null ? porDefecto : guardado === "si";
};
const guardar = (clave, valor) => localStorage.setItem(clave, valor ? "si" : "no");
const ContextoMontos = createContext(null);
// Cómo se escriben los montos en todo el sitio: resumidos en millones o con todos sus dígitos. La elección se recuerda.
export function ProveedorMontos({ children }) {
    const [completos, setCompletos] = useState(() => leer(CLAVE_COMPLETOS, false));
    const [conSonido, setConSonido] = useState(() => leer(CLAVE_SONIDO, true));
    const montos = {
        completos,
        conSonido,
        cambiarCompletos: (nuevo) => {
            // El sonido sale del clic del usuario, que es lo que el navegador pide para reproducir audio.
            if (conSonido && !prefiereSinMovimiento())
                sonarCambioDeEscala(nuevo ? "sube" : "baja", DURACION_CAMBIO_DE_ESCALA_MS);
            guardar(CLAVE_COMPLETOS, nuevo);
            setCompletos(nuevo);
        },
        cambiarSonido: (nuevo) => {
            guardar(CLAVE_SONIDO, nuevo);
            setConSonido(nuevo);
        },
        formatoDe: (moneda) => (monto) => formatearMonto(monto, moneda, completos),
    };
    return _jsx(ContextoMontos.Provider, { value: montos, children: children });
}
export function useMontos() {
    const montos = useContext(ContextoMontos);
    if (!montos)
        throw new Error("useMontos necesita estar dentro de ProveedorMontos");
    return montos;
}
