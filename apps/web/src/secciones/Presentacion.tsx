import type { ReactNode } from "react";
import { irASeccion, rutaDe, rutaDeTema } from "../navegacion";

interface Pilar {
  numero: string;
  pregunta: string;
  icono: ReactNode;
  // A dónde lleva: la página del tema o, si no tiene, la sección del tablero.
  destino: { ruta: string } | { seccion: string };
  irA: string;
  // Lo que ya muestra el tablero y lo que todavía espera sus datos (va a "Próximamente").
  hay: string[];
  falta: string[];
}

// Íconos propios, de trazo, que toman el color del texto.
const icono = (trazos: ReactNode) => (
  <svg className="pilar__icono" viewBox="0 0 24 24" aria-hidden="true">
    {trazos}
  </svg>
);

const PILARES: Pilar[] = [
  {
    numero: "01",
    pregunta: "¿Qué votan?",
    icono: icono(<path d="M4 11h16v9H4zM8 11V4h8v7M10.5 7.5h3M4 14h16" />),
    destino: { ruta: rutaDeTema("votaciones", "diputados") },
    irA: "Ver votaciones",
    hay: [
      "Votaciones nominales de Diputados (desde 1993) y del Senado (desde 2005)",
      "Votos afirmativos, negativos, abstenciones y ausencias",
      "Cómo votó cada bloque y cada legislador",
      "Ausencias en votaciones y sesiones",
    ],
    falta: [],
  },
  {
    numero: "02",
    pregunta: "¿Qué leyes aprueban?",
    icono: icono(<path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7" />),
    destino: { ruta: rutaDeTema("leyes", "diputados") },
    irA: "Ver leyes",
    hay: ["Leyes sancionadas por año", "Cantidad de artículos de cada ley, con el link a su texto oficial"],
    falta: ["Recorrido de cada proyecto", "Estado de cada ley: promulgada o vetada", "Artículos que modifican otras leyes"],
  },
  {
    numero: "03",
    pregunta: "¿Cuánto cuesta?",
    icono: icono(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 6v12M15 9.3c-.6-.8-1.6-1.3-3-1.3-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.4-.5-3-1.3" />
      </>,
    ),
    destino: { ruta: rutaDeTema("costo", "diputados") },
    irA: "Ver gasto",
    hay: [
      "Gasto del Congreso por año, desde 2017",
      "Evolución ajustada por inflación, en dólares y frente al gasto del Estado y al PBI",
      "Costo por ley, por artículo y por sesión",
    ],
    falta: ["Sueldos y dietas de cada legislador"],
  },
  {
    numero: "04",
    pregunta: "¿Quiénes nos representan?",
    icono: icono(
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
        <circle cx="17" cy="9" r="2.5" />
        <path d="M16.5 14.1c2.6.4 4.5 2.8 4.5 5.9" />
      </>,
    ),
    destino: { seccion: "legisladores" },
    irA: "Buscar un legislador",
    hay: [
      "Ficha de cada diputado y senador, con su historial de votaciones",
      "Sus mandatos y el presentismo de cada uno",
      "Viajes de cada diputado pagados por la cámara",
      "Bloques por los que pasó cada uno",
      "Cohesión y presentismo de cada bloque",
    ],
    falta: [],
  },
];

function IrA({ destino, texto }: { destino: Pilar["destino"]; texto: string }) {
  if ("ruta" in destino) {
    return (
      <a className="pilar__ir" href={destino.ruta}>
        {texto} →
      </a>
    );
  }
  return (
    <button type="button" className="pilar__ir" onClick={() => irASeccion(destino.seccion)}>
      {texto} →
    </button>
  );
}

// Arriba de todo: qué es CULE, para qué sirve y qué se puede consultar hoy.
export function Presentacion() {
  return (
    <section className="presentacion" aria-labelledby="presentacion-titulo">
      <p className="presentacion__nombre">
        <strong>CULE.AR</strong> · Control Unificado Legislativo y Económico
      </p>
      <h1 id="presentacion-titulo">Lo que votan. Lo que cuesta.</h1>
      <p className="presentacion__bajada">
        Plataforma ciudadana de transparencia legislativa. CULE.AR te permite conocer qué hacen los diputados y senadores,
        cómo votan las leyes y cuánto cuesta mantener el Congreso argentino.
      </p>
      <p className="presentacion__cierre">
        La información es pública. Entenderla también debería serlo.{" "}
        <a href={rutaDe("acerca")}>Cómo trabajamos</a>
      </p>

      <div className="pilares">
        {PILARES.map((pilar) => (
          <article key={pilar.numero} className="pilar" aria-labelledby={`pilar-${pilar.numero}`}>
            <header className="pilar__encabezado">
              {pilar.icono}
              <span className="pilar__numero">{pilar.numero}</span>
            </header>
            <h2 id={`pilar-${pilar.numero}`}>{pilar.pregunta}</h2>
            <ul className="pilar__lista">
              {pilar.hay.map((item) => (
                <li key={item}>{item}</li>
              ))}
              {pilar.falta.map((item) => (
                <li key={item} className="pilar__falta">
                  {item}{" "}
                  <a className="etiqueta" href={rutaDe("proximamente")}>
                    Próximamente
                  </a>
                </li>
              ))}
            </ul>
            <IrA destino={pilar.destino} texto={pilar.irA} />
          </article>
        ))}
      </div>
    </section>
  );
}
