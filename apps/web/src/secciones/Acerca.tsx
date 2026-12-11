import { rutaDe } from "../navegacion";

// Cómo se comunica CULE: cada principio con lo que significa en la práctica.
const PRINCIPIOS = [
  { nombre: "Neutralidad", aplicacion: "No opinamos sobre cómo debería votarse ni valoramos el contenido de las leyes." },
  { nombre: "Transparencia", aplicacion: "Mostramos las fuentes y los datos originales." },
  { nombre: "Claridad", aplicacion: "Explicamos los términos legislativos complejos." },
  { nombre: "Contexto", aplicacion: "No mostramos un número sin explicar qué representa." },
  { nombre: "Trazabilidad", aplicacion: "Desde cada estadística se puede llegar al documento original." },
];

export function Acerca() {
  return (
    <section className="pagina pagina--texto" aria-labelledby="acerca-titulo">
      <h1 id="acerca-titulo">Acerca de CULE</h1>
      <p className="pagina__bajada">Control Unificado Legislativo y Económico. Lo que votan. Lo que cuesta.</p>

      <h2>Qué es</h2>
      <p>
        CULE.AR es una plataforma ciudadana de transparencia legislativa que permite conocer, consultar y analizar la
        actividad del Congreso Nacional argentino y los recursos públicos que demanda su funcionamiento.
      </p>
      <p>
        Reunimos información pública sobre votaciones, leyes, artículos, legisladores y gasto del Congreso para
        transformarla en información fácil de entender. Los proyectos, su recorrido y las remuneraciones de cada
        legislador se suman a medida que tengamos sus datos de la fuente oficial: están en{" "}
        <a href={rutaDe("proximamente")}>Próximamente</a>.
      </p>

      <h2>Independiente</h2>
      <p>
        CULE.AR es independiente de cualquier partido político y de cualquier organismo público. No habla en nombre del
        Congreso ni de sus Cámaras. Más detalle en el <a href={rutaDe("aviso-legal")}>Aviso legal</a>.
      </p>

      <h2>Nuestros principios</h2>
      <dl className="principios">
        {PRINCIPIOS.map((principio) => (
          <div key={principio.nombre} className="principios__item">
            <dt>{principio.nombre}</dt>
            <dd>{principio.aplicacion}</dd>
          </div>
        ))}
      </dl>

      <h2>¿Encontraste un error?</h2>
      <p>
        Si un dato no coincide con su fuente original, vale la fuente original. Avisanos desde{" "}
        <a href={rutaDe("contacto")}>Contacto</a> y lo revisamos.
      </p>
    </section>
  );
}
