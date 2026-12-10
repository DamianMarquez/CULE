import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef } from "react";
// Filtro de años múltiple: todo el tablero reacciona a esta selección. Siempre queda al menos un año elegido.
export function SelectorAnios({ disponibles, seleccionados, anioActual, onCambio }) {
    // Los años más recientes quedan a la derecha: al cargar, la fila arranca mostrándolos.
    const chips = useRef(null);
    useEffect(() => {
        chips.current?.scrollTo({ left: chips.current.scrollWidth });
    }, [disponibles.length]);
    const alternar = (anio) => {
        const elegido = seleccionados.includes(anio);
        if (elegido && seleccionados.length === 1)
            return;
        const nuevos = elegido ? seleccionados.filter((a) => a !== anio) : [...seleccionados, anio];
        onCambio(nuevos.sort((a, b) => a - b));
    };
    const atajos = [
        { nombre: "Año en curso", anios: [anioActual] },
        { nombre: "Últimos 4 años", anios: disponibles.slice(-4) },
        { nombre: "Todos", anios: disponibles },
    ];
    return (_jsxs("nav", { className: "selector-anios", "aria-label": "Eleg\u00ED uno o varios a\u00F1os", children: [_jsx("div", { className: "selector-anios__chips", ref: chips, children: disponibles.map((anio) => (_jsxs("button", { type: "button", className: "chip", "aria-pressed": seleccionados.includes(anio), onClick: () => alternar(anio), children: [anio, anio === anioActual && _jsx("small", { children: " \u00B7 en curso" })] }, anio))) }), _jsx("div", { className: "selector-anios__atajos", children: atajos.map((atajo) => (_jsx("button", { type: "button", className: "atajo", onClick: () => onCambio(atajo.anios), children: atajo.nombre }, atajo.nombre))) })] }));
}
