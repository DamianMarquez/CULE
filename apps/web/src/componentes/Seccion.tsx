import { createContext, useContext, type ReactNode } from "react";
import type { Fuente } from "../api";
import { Fuentes } from "./Fuentes";

interface Props {
  id: string;
  titulo: string;
  bajada?: ReactNode;
  fuentes?: Fuente[];
  children: ReactNode;
}

// Lo que un gráfico necesita saber de su sección para bajarse como imagen: de qué habla y de dónde salen los datos.
interface DatosDeSeccion {
  titulo: string;
  fuentes: Fuente[];
}
const ContextoSeccion = createContext<DatosDeSeccion>({ titulo: "", fuentes: [] });
export const useSeccion = () => useContext(ContextoSeccion);

export function Seccion({ id, titulo, bajada, fuentes = [], children }: Props) {
  return (
    <section className="seccion" id={id} aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`}>{titulo}</h2>
      {bajada && <p className="seccion__bajada">{bajada}</p>}
      <ContextoSeccion.Provider value={{ titulo, fuentes }}>{children}</ContextoSeccion.Provider>
      <Fuentes fuentes={fuentes} />
    </section>
  );
}
