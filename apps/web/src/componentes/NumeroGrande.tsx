import { formatearNumero } from "../formato";
import { useNumeroAnimado } from "./useNumeroAnimado";

interface Props {
  etiqueta: string;
  valor: number;
  detalle?: string;
  sufijo?: string;
  formato?: (valor: number) => string;
}

export function NumeroGrande({ etiqueta, valor, detalle, sufijo = "", formato = formatearNumero }: Props) {
  const animado = useNumeroAnimado(valor);
  return (
    <div className="numero-grande">
      <span className="numero-grande__etiqueta">{etiqueta}</span>
      <span className="numero-grande__valor" aria-label={`${formato(valor)}${sufijo}`}>
        {formato(animado)}
        {sufijo}
      </span>
      {detalle && <span className="numero-grande__detalle">{detalle}</span>}
    </div>
  );
}
