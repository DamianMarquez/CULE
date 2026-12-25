import { useEffect, useRef, useState } from "react";

const DURACION_MS = 600;
export const prefiereSinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Avance de una animación, de 0 a 1. El primer cuadro puede traer una hora anterior al comienzo: sin el piso en 0, el número arrancaría para atrás.
export const progresoDe = (comienzo: number, ahora: number, duracionMs: number) => Math.min(Math.max((ahora - comienzo) / duracionMs, 0), 1);

// Lleva el número desde el valor anterior al nuevo en una transición corta. Sin animación si el sistema la pide reducida.
export function useNumeroAnimado(valor: number): number {
  const [mostrado, setMostrado] = useState(valor);
  const desde = useRef(valor);

  useEffect(() => {
    const inicio = desde.current;
    if (inicio === valor || prefiereSinMovimiento()) {
      desde.current = valor;
      setMostrado(valor);
      return;
    }

    let cuadro = 0;
    const comienzo = performance.now();
    const avanzar = (ahora: number) => {
      const progreso = progresoDe(comienzo, ahora, DURACION_MS);
      const suavizado = 1 - (1 - progreso) ** 3;
      const actual = inicio + (valor - inicio) * suavizado;
      desde.current = actual;
      setMostrado(actual);
      if (progreso < 1) cuadro = requestAnimationFrame(avanzar);
    };
    cuadro = requestAnimationFrame(avanzar);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);

  return mostrado;
}
