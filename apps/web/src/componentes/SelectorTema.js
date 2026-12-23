import { jsx as _jsx } from "react/jsx-runtime";
import { useEffect, useState } from "react";
const CLAVE = "cule.tema";
const sistema = window.matchMedia("(prefers-color-scheme: dark)");
const guardado = () => {
    const valor = localStorage.getItem(CLAVE);
    return valor === "claro" || valor === "oscuro" ? valor : null;
};
export function SelectorTema() {
    const [tema, setTema] = useState(() => guardado() ?? (sistema.matches ? "oscuro" : "claro"));
    // Mientras el usuario no elija, si cambia el sistema (por ejemplo, de noche) el botón lo acompaña.
    useEffect(() => {
        const seguirAlSistema = () => {
            if (!guardado())
                setTema(sistema.matches ? "oscuro" : "claro");
        };
        sistema.addEventListener("change", seguirAlSistema);
        return () => sistema.removeEventListener("change", seguirAlSistema);
    }, []);
    const cambiar = () => {
        const nuevo = tema === "oscuro" ? "claro" : "oscuro";
        localStorage.setItem(CLAVE, nuevo);
        document.documentElement.dataset.tema = nuevo;
        setTema(nuevo);
    };
    return (_jsx("button", { type: "button", className: "atajo selector-tema", onClick: cambiar, "aria-label": tema === "oscuro" ? "Pasar a modo claro" : "Pasar a modo oscuro", children: tema === "oscuro" ? "☀️ Claro" : "🌙 Oscuro" }));
}
