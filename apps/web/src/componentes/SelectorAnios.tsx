import { useEffect, useRef } from "react";

interface Props {
  disponibles: number[];
  seleccionados: number[];
  anioActual: number;
  onCambio: (anios: number[]) => void;
}

// Filtro de años múltiple: todo el tablero reacciona a esta selección. Siempre queda al menos un año elegido.
export function SelectorAnios({ disponibles, seleccionados, anioActual, onCambio }: Props) {
  // Los años más recientes quedan a la derecha: al cargar, la fila arranca mostrándolos.
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chips.current?.scrollTo({ left: chips.current.scrollWidth });
  }, [disponibles.length]);

  const alternar = (anio: number) => {
    const elegido = seleccionados.includes(anio);
    if (elegido && seleccionados.length === 1) return;
    const nuevos = elegido ? seleccionados.filter((a) => a !== anio) : [...seleccionados, anio];
    onCambio(nuevos.sort((a, b) => a - b));
  };

  const atajos = [
    { nombre: "Año en curso", anios: [anioActual] },
    { nombre: "Últimos 4 años", anios: disponibles.slice(-4) },
    { nombre: "Todos", anios: disponibles },
  ];

  return (
    <nav className="selector-anios" aria-label="Elegí uno o varios años">
      <div className="selector-anios__chips" ref={chips}>
        {disponibles.map((anio) => (
          <button
            key={anio}
            type="button"
            className="chip"
            aria-pressed={seleccionados.includes(anio)}
            onClick={() => alternar(anio)}
          >
            {anio}
            {anio === anioActual && <small> · en curso</small>}
          </button>
        ))}
      </div>
      <div className="selector-anios__atajos">
        {atajos.map((atajo) => (
          <button key={atajo.nombre} type="button" className="atajo" onClick={() => onCambio(atajo.anios)}>
            {atajo.nombre}
          </button>
        ))}
      </div>
    </nav>
  );
}
