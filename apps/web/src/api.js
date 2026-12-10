import { useEffect, useState } from "react";
// Pide una ruta del BFF y vuelve a pedir cuando cambia. Descarta respuestas viejas si la ruta cambió en el medio.
export function usePedido(ruta) {
    const [pedido, setPedido] = useState({ estado: "cargando" });
    useEffect(() => {
        const control = new AbortController();
        setPedido({ estado: "cargando" });
        fetch(ruta, { signal: control.signal })
            .then((respuesta) => {
            if (!respuesta.ok)
                throw new Error(`HTTP ${respuesta.status}`);
            return respuesta.json();
        })
            .then((datos) => setPedido({ estado: "listo", datos }))
            .catch((error) => {
            if (!control.signal.aborted) {
                console.error(error);
                setPedido({ estado: "error" });
            }
        });
        return () => control.abort();
    }, [ruta]);
    return pedido;
}
