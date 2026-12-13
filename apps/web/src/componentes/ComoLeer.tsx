import type { ReactNode } from "react";

// Explicación plegada debajo de cada gráfico: qué es cada eje o color y qué no dice el gráfico.
export function ComoLeer({ children, titulo = "¿Cómo leer el gráfico?" }: { children: ReactNode; titulo?: string }) {
  return (
    <details className="como-leer">
      <summary>{titulo}</summary>
      <div className="como-leer__texto">{children}</div>
    </details>
  );
}
