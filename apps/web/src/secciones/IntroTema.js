import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { CAMARAS } from "../camaras";
import { PAGINAS_DE_TEMA, rutaDe, rutaDeTema } from "../navegacion";
// Arriba de la página de un tema: qué se responde acá, con las palabras con que la gente lo busca, y los otros temas.
const TEXTOS = {
    costo: () => ({
        titulo: "¿Cuánto cuesta el Congreso argentino?",
        bajada: "Lo que gastan el Senado, la Cámara de Diputados y los organismos que trabajan para las dos cámaras, año por año, y cuánto cuesta cada ley, cada artículo y cada sesión.",
    }),
    leyes: () => ({
        titulo: "Leyes sancionadas por el Congreso argentino",
        bajada: "Cuántas leyes sanciona el Congreso de la Nación cada año, cuántos artículos tienen y el link al texto oficial de cada una.",
    }),
    votaciones: (camara) => ({
        titulo: `Cómo votaron los ${CAMARAS[camara].legisladores}`,
        bajada: `Cada votación nominal ${CAMARAS[camara].deLaCamara}: el resultado, cómo votó cada bloque y cada ${CAMARAS[camara].legislador}, y el link al acta oficial.`,
    }),
};
export function IntroTema({ tema, camara }) {
    const { titulo, bajada } = TEXTOS[tema](camara);
    const actual = rutaDeTema(tema, camara);
    return (_jsxs("section", { className: "presentacion presentacion--tema", "aria-labelledby": "tema-titulo", children: [_jsxs("p", { className: "presentacion__nombre", children: [_jsx("strong", { children: "CULE.AR" }), " \u00B7 Lo que votan. Lo que cuesta."] }), _jsx("h1", { id: "tema-titulo", children: titulo }), _jsxs("p", { className: "presentacion__bajada", children: [bajada, " Eleg\u00ED los a\u00F1os y todos los n\u00FAmeros cambian."] }), _jsxs("nav", { className: "presentacion__cierre", "aria-label": "Otros temas", children: ["Ver tambi\u00E9n:", " ", PAGINAS_DE_TEMA.filter((pagina) => pagina.ruta !== actual).map((pagina) => (_jsxs("span", { children: [_jsx("a", { href: pagina.ruta, children: pagina.nombre }), " \u00B7", " "] }, pagina.ruta))), _jsx("a", { href: rutaDe("tablero"), children: "Todo el tablero" })] })] }));
}
