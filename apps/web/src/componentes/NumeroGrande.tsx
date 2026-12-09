import { formatearMonto, formatearNumero, type Moneda } from "../formato";
import { useMontos } from "./montos";
import { useCambioDeEscala } from "./useCambioDeEscala";
import { useNumeroAnimado } from "./useNumeroAnimado";

interface Props {
  etiqueta: string;
  valor: number;
  detalle?: string;
  sufijo?: string;
  formato?: (valor: number) => string;
  // Si es plata: al cambiar entre montos resumidos y completos, el número crece o se achica a la vista.
  moneda?: Moneda;
}

export function NumeroGrande({ etiqueta, valor, detalle, sufijo = "", formato = formatearNumero, moneda }: Props) {
  const animado = useNumeroAnimado(valor);
  const { completos } = useMontos();
  const enCambio = useCambioDeEscala(valor, completos);
  const mostrado = moneda && enCambio !== null ? formatearMonto(enCambio, moneda, true) : formato(animado);
  // Con todos los dígitos, la letra se ajusta al ancho de la tarjeta para que el número entre entero.
  const largo = moneda !== undefined && (completos || enCambio !== null);
  return (
    <div className="numero-grande">
      <span className="numero-grande__etiqueta">{etiqueta}</span>
      <span className={`numero-grande__valor${largo ? " numero-grande__valor--largo" : ""}`} aria-label={`${formato(valor)}${sufijo}`}>
        {mostrado}
        {sufijo}
      </span>
      {detalle && <span className="numero-grande__detalle">{detalle}</span>}
    </div>
  );
}
