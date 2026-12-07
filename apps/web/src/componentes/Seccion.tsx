import type { ReactNode } from "react";
import type { Fuente } from "../api";
import { Fuentes } from "./Fuentes";

interface Props {
  id: string;
  titulo: string;
  bajada?: ReactNode;
  fuentes?: Fuente[];
  children: ReactNode;
}

export function Seccion({ id, titulo, bajada, fuentes = [], children }: Props) {
  return (
    <section className="seccion" id={id} aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`}>{titulo}</h2>
      {bajada && <p className="seccion__bajada">{bajada}</p>}
      {children}
      <Fuentes fuentes={fuentes} />
    </section>
  );
}
