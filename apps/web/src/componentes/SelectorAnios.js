import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef } from "react";
import { describirAnios } from "../formato";
const rango = (desde, hasta) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
const mismosAnios = (a, b) => a.length === b.length && a.every((anio, i) => anio === b[i]);
// Filtro de años múltiple: todo el tablero reacciona a esta selección. Siempre queda al menos un año elegido.
// Lo común es un período seguido (desde / hasta); en un panel aparte, atajos y una grilla por décadas para años sueltos.
export function SelectorAnios({ disponibles, seleccionados, anioActual, onCambio }) {
    const desde = seleccionados[0];
    const hasta = seleccionados[seleccionados.length - 1];
    const seguidos = mismosAnios(seleccionados, rango(desde, hasta));
    // Con años sueltos, desde / hasta no alcanzan para decir qué se ve: lo dice el botón que abre la grilla.
    const resumen = seguidos
        ? "Atajos y años sueltos"
        : seleccionados.length <= 3
            ? `Sueltos: ${describirAnios(seleccionados)}`
            : `${seleccionados.length} años sueltos`;
    const alternar = (anio) => {
        const elegido = seleccionados.includes(anio);
        if (elegido && seleccionados.length === 1)
            return;
        onCambio(elegido ? seleccionados.filter((a) => a !== anio) : [...seleccionados, anio].sort((a, b) => a - b));
    };
    // Una década entera se elige o se quita de una vez (si quitarla dejaría todo vacío, no hace nada).
    const alternarDecada = (anios) => {
        const todos = anios.every((anio) => seleccionados.includes(anio));
        const nuevos = todos
            ? seleccionados.filter((anio) => !anios.includes(anio))
            : [...new Set([...seleccionados, ...anios])].sort((a, b) => a - b);
        if (nuevos.length > 0)
            onCambio(nuevos);
    };
    const decadas = [...new Set(disponibles.map((anio) => anio - (anio % 10)))].map((decada) => ({
        decada,
        anios: disponibles.filter((anio) => anio - (anio % 10) === decada),
    }));
    const atajos = [
        { nombre: "Año en curso", anios: [anioActual] },
        { nombre: "Últimos 4 años", anios: disponibles.slice(-4) },
        { nombre: "Últimos 10 años", anios: disponibles.slice(-10) },
        { nombre: "Todos", anios: disponibles },
    ];
    // La grilla de años sueltos se cierra al tocar fuera de ella o con Escape.
    const sueltos = useRef(null);
    useEffect(() => {
        const cerrar = (evento) => {
            const panel = sueltos.current;
            if (!panel?.open)
                return;
            if (evento instanceof KeyboardEvent ? evento.key === "Escape" : !panel.contains(evento.target))
                panel.open = false;
        };
        document.addEventListener("pointerdown", cerrar);
        document.addEventListener("keydown", cerrar);
        return () => {
            document.removeEventListener("pointerdown", cerrar);
            document.removeEventListener("keydown", cerrar);
        };
    }, []);
    return (_jsxs("div", { className: "selector-anios", role: "group", "aria-label": "A\u00F1os a mostrar", children: [_jsxs("label", { children: ["Desde", _jsx("select", { value: desde, onChange: (evento) => onCambio(rango(Number(evento.target.value), Math.max(Number(evento.target.value), hasta))), children: disponibles.map((anio) => (_jsx("option", { value: anio, children: anio }, anio))) })] }), _jsxs("label", { children: ["hasta", _jsx("select", { value: hasta, onChange: (evento) => onCambio(rango(Math.min(desde, Number(evento.target.value)), Number(evento.target.value))), children: disponibles.map((anio) => (_jsx("option", { value: anio, children: anio }, anio))) })] }), _jsxs("details", { className: "selector-anios__sueltos", ref: sueltos, children: [_jsx("summary", { children: resumen }), _jsxs("div", { className: "selector-anios__panel", children: [_jsx("div", { className: "selector-anios__atajos", children: atajos.map((atajo) => (_jsx("button", { type: "button", className: "atajo", "aria-pressed": mismosAnios(seleccionados, atajo.anios), onClick: () => onCambio(atajo.anios), children: atajo.nombre }, atajo.nombre))) }), _jsx("p", { className: "nota", children: "O toc\u00E1 los a\u00F1os que quieras comparar, o una d\u00E9cada entera:" }), _jsx("div", { className: "decadas", children: decadas.map(({ decada, anios }) => (_jsxs("div", { className: "decadas__fila", children: [_jsxs("button", { type: "button", className: "decadas__nombre", "aria-pressed": anios.every((anio) => seleccionados.includes(anio)), onClick: () => alternarDecada(anios), children: [decada, "s"] }), anios.map((anio) => (_jsxs("button", { type: "button", className: "chip decadas__anio", 
                                            // Cada año en la columna de su último dígito (en celular, dos filas de cinco).
                                            style: { "--columna": (anio % 10) + 2, "--columna-celular": (anio % 5) + 2 }, "aria-pressed": seleccionados.includes(anio), title: anio === anioActual ? "Año en curso" : undefined, onClick: () => alternar(anio), children: [anio, anio === anioActual && _jsx("span", { className: "decadas__en-curso", "aria-label": "en curso" })] }, anio)))] }, decada))) })] })] })] }));
}
