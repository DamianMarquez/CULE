import { useEffect, useRef, useState } from "react";
import { DURACION_CAMBIO_DE_ESCALA_MS } from "./montos";
import { prefiereSinMovimiento } from "./useNumeroAnimado";
const suavizar = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
// Al pasar a montos completos, el número va de lo que se leía en millones (836.800) a todos sus dígitos
// (836.800.000.000), sumando dígitos a ritmo parejo; al volver, hace el camino inverso. Devuelve el valor intermedio
// mientras dura el cambio, o null si no hay cambio en curso (ni lo hay con movimiento reducido).
export function useCambioDeEscala(monto, completos) {
    const [avance, setAvance] = useState(null);
    const anterior = useRef(completos);
    useEffect(() => {
        if (anterior.current === completos)
            return;
        anterior.current = completos;
        if (prefiereSinMovimiento())
            return;
        let cuadro = 0;
        const comienzo = performance.now();
        const avanzar = (ahora) => {
            const progreso = Math.min((ahora - comienzo) / DURACION_CAMBIO_DE_ESCALA_MS, 1);
            setAvance(progreso < 1 ? progreso : null);
            if (progreso < 1)
                cuadro = requestAnimationFrame(avanzar);
        };
        cuadro = requestAnimationFrame(avanzar);
        return () => {
            cancelAnimationFrame(cuadro);
            setAvance(null);
        };
    }, [completos]);
    if (avance === null)
        return null;
    const resumido = Math.log(Math.max(monto / 1e6, 1));
    const completo = Math.log(Math.max(monto, 1));
    const [desde, hasta] = completos ? [resumido, completo] : [completo, resumido];
    return Math.exp(desde + (hasta - desde) * suavizar(avance));
}
