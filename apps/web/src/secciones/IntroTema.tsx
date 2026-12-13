import { CAMARAS, type Camara } from "../camaras";
import { PAGINAS_DE_TEMA, rutaDe, rutaDeTema, type Tema } from "../navegacion";

interface Props {
  tema: Tema;
  camara: Camara;
}

// Arriba de la página de un tema: qué se responde acá, con las palabras con que la gente lo busca, y los otros temas.
const TEXTOS: Record<Tema, (camara: Camara) => { titulo: string; bajada: string }> = {
  costo: () => ({
    titulo: "¿Cuánto cuesta el Congreso argentino?",
    bajada:
      "Lo que gastan el Senado, la Cámara de Diputados y los organismos que trabajan para las dos cámaras, año por año, y cuánto cuesta cada ley, cada artículo y cada sesión.",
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

export function IntroTema({ tema, camara }: Props) {
  const { titulo, bajada } = TEXTOS[tema](camara);
  const actual = rutaDeTema(tema, camara);
  return (
    <section className="presentacion presentacion--tema" aria-labelledby="tema-titulo">
      <p className="presentacion__nombre">
        <strong>CULE.AR</strong> · Lo que votan. Lo que cuesta.
      </p>
      <h1 id="tema-titulo">{titulo}</h1>
      <p className="presentacion__bajada">{bajada} Elegí los años y todos los números cambian.</p>
      <nav className="presentacion__cierre" aria-label="Otros temas">
        Ver también:{" "}
        {PAGINAS_DE_TEMA.filter((pagina) => pagina.ruta !== actual).map((pagina) => (
          <span key={pagina.ruta}>
            <a href={pagina.ruta}>{pagina.nombre}</a> ·{" "}
          </span>
        ))}
        <a href={rutaDe("tablero")}>Todo el tablero</a>
      </nav>
    </section>
  );
}
