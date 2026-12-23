import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { DescargarDatos } from "./DescargarDatos";
import { armarImagen, nombreDeArchivo } from "./imagenGrafico";
import { bajarArchivo } from "./planilla";
import { useSeccion } from "./Seccion";
// "Descargar imagen" y "Compartir" para cada gráfico. La imagen lleva el título, la fuente de los datos y cule.ar.
// Compartir usa el menú del teléfono si lo hay (con la imagen); si no, copia el link de la vista actual. Con datos, suma CSV y Excel.
export function AccionesGrafico({ lienzo, titulo, detalle, leyenda = [], datos, fuentes }) {
    const seccion = useSeccion();
    const [estado, setEstado] = useState("listo");
    const imagen = async () => {
        // El gráfico es el SVG más grande: la leyenda de Recharts también usa SVG chiquitos para sus marcas.
        const area = (elemento) => elemento.getBoundingClientRect().width * elemento.getBoundingClientRect().height;
        const svg = [...(lienzo.current?.querySelectorAll("svg") ?? [])].sort((a, b) => area(b) - area(a))[0];
        if (!svg)
            throw new Error("El gráfico no está a la vista");
        const subtitulo = [seccion.titulo !== titulo && seccion.titulo, detalle].filter(Boolean).join(" · ");
        return armarImagen({ svg, titulo, detalle: subtitulo, leyenda, fuentes: fuentes ?? seccion.fuentes });
    };
    const conAviso = (accion) => async () => {
        setEstado("armando");
        try {
            const final = await accion();
            setEstado(final ?? "listo");
            if (final === "copiado")
                setTimeout(() => setEstado("listo"), 2500);
        }
        catch (error) {
            // Cerrar el menú de compartir sin elegir nada no es un error.
            if (error instanceof DOMException && error.name === "AbortError")
                return setEstado("listo");
            console.error(error);
            setEstado("error");
        }
    };
    const descargar = conAviso(async () => bajarArchivo(await imagen(), nombreDeArchivo(titulo)));
    const compartir = conAviso(async () => {
        const url = window.location.href;
        const texto = `${titulo}. Datos públicos con su fuente en cule.ar`;
        if (navigator.share) {
            const archivo = new File([await imagen()], nombreDeArchivo(titulo), { type: "image/png" });
            const conImagen = navigator.canShare?.({ files: [archivo] }) ? { files: [archivo] } : {};
            await navigator.share({ title: titulo, text: texto, url, ...conImagen });
            return;
        }
        await navigator.clipboard.writeText(url);
        return "copiado";
    });
    return (_jsxs("span", { className: "acciones-grafico", children: [_jsx("button", { type: "button", className: "atajo", onClick: descargar, disabled: estado === "armando", children: "Descargar imagen" }), _jsx("button", { type: "button", className: "atajo", onClick: compartir, disabled: estado === "armando", children: estado === "copiado" ? "Link copiado ✓" : "Compartir" }), datos && _jsx(DescargarDatos, { titulo: titulo, detalle: detalle, datos: datos, fuentes: fuentes }), estado === "error" && (_jsx("span", { className: "nota", role: "status", children: "No se pudo. Prob\u00E1 de nuevo." }))] }));
}
