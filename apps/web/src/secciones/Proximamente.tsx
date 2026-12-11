import { DatosPendientes } from "../componentes/DatosPendientes";

// Gasto, leyes y costo por ley ya están en el tablero; estas medidas esperan sus datos.
const MEDIDAS = [
  {
    titulo: "Recorrido de los proyectos",
    queMuestra: "Qué pasa con cada proyecto: ingresa, pasa a comisión, se vota, se aprueba o se rechaza, o queda sin tratar.",
    fuenteEsperada: "Datos abiertos de Diputados (proyectos) y sitio del Senado.",
  },
  {
    titulo: "Estado de las leyes sancionadas",
    queMuestra: "Promulgada, promulgada de forma tácita (10 días hábiles sin veto), vetada en parte o en su totalidad, y si el Congreso insistió y rechazó el veto.",
    fuenteEsperada: "Boletín Oficial, que confirma promulgaciones, vetos y fechas.",
  },
  {
    titulo: "Artículos que modifican otras leyes",
    queMuestra: "Qué leyes anteriores cambia cada ley sancionada y cuántos de sus artículos son modificaciones.",
    fuenteEsperada: "InfoLEG, que registra las normas que modifica o complementa cada ley.",
  },
  {
    titulo: "Sueldos y dietas de cada legislador",
    queMuestra: "Cuánto cobra cada diputado y senador (dieta, gastos de representación y desarraigo), y ese costo cruzado con su presentismo.",
    fuenteEsperada: "Datos abiertos de Diputados (dietas y escala salarial) y sitio del Senado (dietas).",
  },
  {
    titulo: "Datos de los mandatos",
    queMuestra: "Cuándo empieza y termina el mandato de cada legislador, por qué distrito y en qué elección fue elegido.",
    fuenteEsperada: "Nóminas oficiales de Diputados y del Senado.",
  },
];

export function Proximamente() {
  return (
    <section className="pagina" aria-labelledby="proximamente-titulo">
      <h1 id="proximamente-titulo">Próximamente</h1>
      <p className="pagina__bajada">
        Estas medidas se suman al tablero cuando tengamos los datos de la fuente oficial. No publicamos números estimados.
      </p>
      <div className="pendientes">
        {MEDIDAS.map((medida) => (
          <DatosPendientes key={medida.titulo} {...medida} />
        ))}
      </div>
    </section>
  );
}
