import { DatosPendientes } from "../componentes/DatosPendientes";

// El gasto ya está en el tablero (Presupuesto Abierto); estas medidas esperan sus datos.
const MEDIDAS = [
  {
    titulo: "Leyes sancionadas y artículos por ley",
    queMuestra: "Cuántas leyes se sancionaron y cuántos artículos tiene cada una.",
    fuenteEsperada: "Datos abiertos de Diputados (leyes) y Boletín Oficial.",
  },
  {
    titulo: "Costo por ley, por artículo y por sesión",
    queMuestra: "El gasto total dividido por leyes, por artículos y por sesiones, siempre los tres juntos para no contar una historia engañosa.",
    fuenteEsperada: "Cálculo propio a partir del gasto total, las leyes sancionadas y las sesiones, con las fuentes de cada parte.",
  },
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
