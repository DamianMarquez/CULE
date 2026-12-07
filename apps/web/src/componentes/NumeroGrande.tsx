import { formatearNumero } from "../formato";

interface Props {
  etiqueta: string;
  // Sin valor, el número se muestra como pendiente: nunca inventamos un dato.
  valor?: number;
  detalle?: string;
}

export function NumeroGrande({ etiqueta, valor, detalle }: Props) {
  const pendiente = valor === undefined;
  return (
    <div className={`numero-grande${pendiente ? " numero-grande--pendiente" : ""}`}>
      <span className="numero-grande__etiqueta">{etiqueta}</span>
      <span className="numero-grande__valor">{pendiente ? "Datos pendientes" : formatearNumero(valor)}</span>
      {detalle && <span className="numero-grande__detalle">{detalle}</span>}
    </div>
  );
}
