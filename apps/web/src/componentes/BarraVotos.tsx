import type { Voto } from "../api";
import { formatearNumero } from "../formato";

export const NOMBRE_VOTO: Record<Voto, string> = {
  afirmativo: "Afirmativo",
  negativo: "Negativo",
  abstencion: "Abstención",
  ausente: "Ausente",
  presidente: "Presidente",
  sin_votar: "Sin votar",
};

// Orden fijo en la barra: primero lo que se votó, después quienes no votaron.
export const ORDEN_VOTOS: Voto[] = ["afirmativo", "negativo", "abstencion", "ausente", "presidente", "sin_votar"];

// Una fila de votos (de un bloque o de toda la cámara) partida por opción, con texto alternativo para lectores de pantalla.
// `proporcion` (0 a 1) achica la barra según el tamaño del bloque frente al más grande, para que se vea cuánto pesa cada uno.
export function BarraVotos({ conteo, proporcion = 1 }: { conteo: Record<Voto, number>; proporcion?: number }) {
  const partes = ORDEN_VOTOS.filter((voto) => conteo[voto] > 0);
  return (
    <div
      className="barra-votos"
      style={{ width: `${proporcion * 100}%` }}
      role="img"
      aria-label={partes.map((voto) => `${NOMBRE_VOTO[voto]}: ${formatearNumero(conteo[voto])}`).join(", ")}
    >
      {partes.map((voto) => (
        <span key={voto} className={`barra-votos__parte voto--${voto}`} style={{ flexGrow: conteo[voto] }} title={`${NOMBRE_VOTO[voto]}: ${formatearNumero(conteo[voto])}`} />
      ))}
    </div>
  );
}

export function LeyendaVotos() {
  return (
    <ul className="leyenda leyenda--envolver">
      {ORDEN_VOTOS.slice(0, 4).map((voto) => (
        <li key={voto}><span className={`leyenda__marca voto--${voto}`} />{NOMBRE_VOTO[voto]}</li>
      ))}
      <li><span className="leyenda__marca voto--presidente" />Presidente o sin votar</li>
    </ul>
  );
}
