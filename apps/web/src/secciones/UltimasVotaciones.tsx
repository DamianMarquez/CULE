import { usePedido, type UltimasVotaciones as Ultimas } from "../api";
import { BarraVotos } from "../componentes/BarraVotos";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { formatearFecha, formatearNumero } from "../formato";

const CANTIDAD = 6;
const RESULTADO = { afirmativo: "Aprobada", negativo: "Rechazada" } as const;

// Lo último que se votó en la cámara, en tarjetas: no depende de los años elegidos arriba.
export function UltimasVotaciones({ camara }: { camara: Camara }) {
  const pedido = usePedido<Ultimas>(`/api/votaciones/ultimas?camara=${camara}&limite=${CANTIDAD}`);
  const votaciones = pedido.estado === "listo" ? pedido.datos.votaciones : [];
  if (pedido.estado === "listo" && votaciones.length === 0) return null;

  return (
    <Seccion
      id="ultimas"
      titulo={`Últimas votaciones ${CAMARAS[camara].enLaCamara}`}
      bajada="Las más recientes, sin importar los años elegidos arriba. Tocá una para ver cómo votó cada bloque y cada provincia."
      fuentes={votaciones.map((votacion) => votacion.fuente)}
    >
      {pedido.estado === "cargando" && <p className="aviso">Cargando las últimas votaciones…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las últimas votaciones. Probá de nuevo en un rato.</p>}
      <ul className="tarjetas">
        {votaciones.map((votacion) => (
          <li key={votacion.actaId} className="tarjeta">
            <p className="tarjeta__encabezado">
              <span>{formatearFecha(votacion.fechaHora)}</span>
              {votacion.resultado && <span className={`etiqueta etiqueta--${votacion.resultado}`}>{RESULTADO[votacion.resultado]}</span>}
            </p>
            <EnlaceTablero cambios={{ acta: String(votacion.actaId) }}>{votacion.titulo}</EnlaceTablero>
            <BarraVotos
              conteo={{ afirmativo: votacion.afirmativos, negativo: votacion.negativos, abstencion: votacion.abstenciones, ausente: votacion.ausentes, presidente: 0, sin_votar: 0 }}
            />
            <p className="nota">
              {formatearNumero(votacion.afirmativos)} a favor · {formatearNumero(votacion.negativos)} en contra · {formatearNumero(votacion.abstenciones)} abst. ·{" "}
              {formatearNumero(votacion.ausentes)} aus.
            </p>
          </li>
        ))}
      </ul>
    </Seccion>
  );
}
