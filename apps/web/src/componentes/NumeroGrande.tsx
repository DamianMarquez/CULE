import { formatearNumero } from "../formato";

interface Props {
  etiqueta: string;
  valor: number;
  detalle?: string;
}

export function NumeroGrande({ etiqueta, valor, detalle }: Props) {
  return (
    <div className="numero-grande">
      <span className="numero-grande__etiqueta">{etiqueta}</span>
      <span className="numero-grande__valor">{formatearNumero(valor)}</span>
      {detalle && <span className="numero-grande__detalle">{detalle}</span>}
    </div>
  );
}
