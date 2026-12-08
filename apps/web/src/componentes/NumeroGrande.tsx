import { formatearNumero } from "../formato";
import { useNumeroAnimado } from "./useNumeroAnimado";

interface Props {
  etiqueta: string;
  valor: number;
  detalle?: string;
  sufijo?: string;
}

export function NumeroGrande({ etiqueta, valor, detalle, sufijo = "" }: Props) {
  const animado = useNumeroAnimado(valor);
  return (
    <div className="numero-grande">
      <span className="numero-grande__etiqueta">{etiqueta}</span>
      <span className="numero-grande__valor" aria-label={`${formatearNumero(valor)}${sufijo}`}>
        {formatearNumero(animado)}
        {sufijo}
      </span>
      {detalle && <span className="numero-grande__detalle">{detalle}</span>}
    </div>
  );
}
