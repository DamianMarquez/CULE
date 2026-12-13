import type { Voto } from "../api";
import { formatearNumero, formatearPorcentaje } from "../formato";
import { BarraVotos } from "./BarraVotos";

// De todas las bancas a cómo votaron: primero quiénes estaban y quiénes no; debajo, los presentes partidos por su voto.
// La segunda barra mide lo mismo que la parte de presentes de la primera, para que se lea como un solo recorrido.
export function FlujoVotacion({ conteo }: { conteo: Record<Voto, number> }) {
  const total = Object.values(conteo).reduce((suma, valor) => suma + valor, 0);
  const presentes = total - conteo.ausente;
  if (total === 0) return null;

  return (
    <div className="flujo">
      <p className="flujo__etiqueta">
        <strong>{formatearNumero(total)} bancas:</strong> {formatearNumero(presentes)} presentes ({formatearPorcentaje(presentes, total)}) y{" "}
        {formatearNumero(conteo.ausente)} ausentes
      </p>
      <div className="flujo__barra" role="img" aria-label={`${presentes} presentes y ${conteo.ausente} ausentes de ${total} bancas`}>
        <span className="flujo__presentes" style={{ flexGrow: presentes }} />
        {conteo.ausente > 0 && <span className="voto--ausente" style={{ flexGrow: conteo.ausente }} />}
      </div>
      <div className="flujo__guia" style={{ width: `${(presentes / total) * 100}%` }} aria-hidden="true" />
      <BarraVotos conteo={{ ...conteo, ausente: 0 }} proporcion={presentes / total} />
      <p className="flujo__etiqueta">
        <strong>De los {formatearNumero(presentes)} presentes:</strong> {formatearNumero(conteo.afirmativo)} a favor (
        {formatearPorcentaje(conteo.afirmativo, presentes)}), {formatearNumero(conteo.negativo)} en contra (
        {formatearPorcentaje(conteo.negativo, presentes)}) y {formatearNumero(conteo.abstencion)} abstenciones
        {conteo.presidente + conteo.sin_votar > 0 && `; ${formatearNumero(conteo.presidente + conteo.sin_votar)} presidió o no votó`}.
      </p>
    </div>
  );
}
