import { CAMARAS, type Camara } from "../camaras";

interface Props {
  camara: Camara;
  onCambio: (camara: Camara) => void;
}

// Qué cámara mirar: votaciones, bloques, legisladores y costo por sesión cambian con esta elección.
export function SelectorCamara({ camara, onCambio }: Props) {
  return (
    <div className="selector-camara" role="group" aria-label="Elegí la cámara">
      {(Object.keys(CAMARAS) as Camara[]).map((opcion) => (
        <button key={opcion} type="button" className="chip" aria-pressed={opcion === camara} onClick={() => onCambio(opcion)}>
          {CAMARAS[opcion].nombre}
        </button>
      ))}
    </div>
  );
}
