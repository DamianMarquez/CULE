interface Props {
  titulo: string;
  queMuestra: string;
  fuenteEsperada: string;
}

// Lugar reservado para una medida que todavía no tiene datos cargados.
export function DatosPendientes({ titulo, queMuestra, fuenteEsperada }: Props) {
  return (
    <article className="pendiente">
      <header>
        <h3>{titulo}</h3>
        <span className="etiqueta">Datos pendientes</span>
      </header>
      <p>{queMuestra}</p>
      <p className="pendiente__fuente">Fuente prevista: {fuenteEsperada}</p>
    </article>
  );
}
