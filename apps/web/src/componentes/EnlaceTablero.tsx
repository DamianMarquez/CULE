import type { ReactNode } from "react";
import { useUrlConCambios, type Cambios } from "../navegacion";

interface Props {
  cambios: Cambios;
  children: ReactNode;
  alElegir?: () => void;
}

// Link real (con href) a otra vista del tablero: los buscadores lo siguen y se puede abrir en otra pestaña.
export function EnlaceTablero({ cambios, children, alElegir }: Props) {
  return (
    <a className="enlace" href={useUrlConCambios(cambios)} onClick={alElegir}>
      {children}
    </a>
  );
}
