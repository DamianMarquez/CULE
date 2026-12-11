import { useEffect, useRef, type CSSProperties } from "react";
import { describirAnios } from "../formato";

interface Props {
  disponibles: number[];
  seleccionados: number[];
  anioActual: number;
  onCambio: (anios: number[]) => void;
}

const rango = (desde: number, hasta: number) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
const mismosAnios = (a: number[], b: number[]) => a.length === b.length && a.every((anio, i) => anio === b[i]);

// Filtro de años múltiple: todo el tablero reacciona a esta selección. Siempre queda al menos un año elegido.
// Lo común es un período seguido (desde / hasta); en un panel aparte, atajos y una grilla por décadas para años sueltos.
export function SelectorAnios({ disponibles, seleccionados, anioActual, onCambio }: Props) {
  const desde = seleccionados[0];
  const hasta = seleccionados[seleccionados.length - 1];
  const seguidos = mismosAnios(seleccionados, rango(desde, hasta));
  // Con años sueltos, desde / hasta no alcanzan para decir qué se ve: lo dice el botón que abre la grilla.
  const resumen = seguidos
    ? "Atajos y años sueltos"
    : seleccionados.length <= 3
      ? `Sueltos: ${describirAnios(seleccionados)}`
      : `${seleccionados.length} años sueltos`;

  const alternar = (anio: number) => {
    const elegido = seleccionados.includes(anio);
    if (elegido && seleccionados.length === 1) return;
    onCambio(elegido ? seleccionados.filter((a) => a !== anio) : [...seleccionados, anio].sort((a, b) => a - b));
  };

  // Una década entera se elige o se quita de una vez (si quitarla dejaría todo vacío, no hace nada).
  const alternarDecada = (anios: number[]) => {
    const todos = anios.every((anio) => seleccionados.includes(anio));
    const nuevos = todos
      ? seleccionados.filter((anio) => !anios.includes(anio))
      : [...new Set([...seleccionados, ...anios])].sort((a, b) => a - b);
    if (nuevos.length > 0) onCambio(nuevos);
  };

  const decadas = [...new Set(disponibles.map((anio) => anio - (anio % 10)))].map((decada) => ({
    decada,
    anios: disponibles.filter((anio) => anio - (anio % 10) === decada),
  }));

  const atajos = [
    { nombre: "Año en curso", anios: [anioActual] },
    { nombre: "Últimos 4 años", anios: disponibles.slice(-4) },
    { nombre: "Últimos 10 años", anios: disponibles.slice(-10) },
    { nombre: "Todos", anios: disponibles },
  ];

  // La grilla de años sueltos se cierra al tocar fuera de ella o con Escape.
  const sueltos = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const cerrar = (evento: Event) => {
      const panel = sueltos.current;
      if (!panel?.open) return;
      if (evento instanceof KeyboardEvent ? evento.key === "Escape" : !panel.contains(evento.target as Node)) panel.open = false;
    };
    document.addEventListener("pointerdown", cerrar);
    document.addEventListener("keydown", cerrar);
    return () => {
      document.removeEventListener("pointerdown", cerrar);
      document.removeEventListener("keydown", cerrar);
    };
  }, []);

  return (
    <div className="selector-anios" role="group" aria-label="Años a mostrar">
      <label>
        Desde
        <select value={desde} onChange={(evento) => onCambio(rango(Number(evento.target.value), Math.max(Number(evento.target.value), hasta)))}>
          {disponibles.map((anio) => (
            <option key={anio} value={anio}>
              {anio}
            </option>
          ))}
        </select>
      </label>
      <label>
        hasta
        <select value={hasta} onChange={(evento) => onCambio(rango(Math.min(desde, Number(evento.target.value)), Number(evento.target.value)))}>
          {disponibles.map((anio) => (
            <option key={anio} value={anio}>
              {anio}
            </option>
          ))}
        </select>
      </label>

      <details className="selector-anios__sueltos" ref={sueltos}>
        <summary>{resumen}</summary>
        <div className="selector-anios__panel">
          <div className="selector-anios__atajos">
            {atajos.map((atajo) => (
              <button
                key={atajo.nombre}
                type="button"
                className="atajo"
                aria-pressed={mismosAnios(seleccionados, atajo.anios)}
                onClick={() => onCambio(atajo.anios)}
              >
                {atajo.nombre}
              </button>
            ))}
          </div>
          <p className="nota">O tocá los años que quieras comparar, o una década entera:</p>
          <div className="decadas">
            {decadas.map(({ decada, anios }) => (
              <div key={decada} className="decadas__fila">
                <button
                  type="button"
                  className="decadas__nombre"
                  aria-pressed={anios.every((anio) => seleccionados.includes(anio))}
                  onClick={() => alternarDecada(anios)}
                >
                  {decada}s
                </button>
                {anios.map((anio) => (
                  <button
                    key={anio}
                    type="button"
                    className="chip decadas__anio"
                    // Cada año en la columna de su último dígito (en celular, dos filas de cinco).
                    style={{ "--columna": (anio % 10) + 2, "--columna-celular": (anio % 5) + 2 } as CSSProperties}
                    aria-pressed={seleccionados.includes(anio)}
                    title={anio === anioActual ? "Año en curso" : undefined}
                    onClick={() => alternar(anio)}
                  >
                    {anio}
                    {anio === anioActual && <span className="decadas__en-curso" aria-label="en curso" />}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}
