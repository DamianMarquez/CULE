import { usePedido, type ActividadPorDia } from "../api";
import { NIVELES, CalendarioActividad } from "../componentes/CalendarioActividad";
import { ComoLeer } from "../componentes/ComoLeer";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";

interface Props {
  camara: Camara;
  anios: number[];
}

// Cada año como un almanaque: qué días hubo votaciones nominales y cuántas.
export function Actividad({ camara, anios }: Props) {
  const pedido = usePedido<ActividadPorDia>(`/api/votaciones/actividad?camara=${camara}&anios=${anios.join(",")}`);
  const datos = pedido.estado === "listo" ? pedido.datos : null;

  const porAnio = new Map(anios.map((anio) => [anio, new Map<string, number>()]));
  for (const dia of datos?.dias ?? []) {
    porAnio.get(Number(dia.fecha.slice(0, 4)))?.set(dia.fecha, dia.votaciones);
  }

  return (
    <Seccion
      id="actividad"
      titulo="Qué días se votó"
      bajada={`Cada cuadradito es un día. Cuanto más oscuro, más votaciones nominales hubo ese día ${CAMARAS[camara].enLaCamara}. Pasá el mouse para ver la fecha. El trabajo en comisiones no aparece acá.`}
      fuentes={datos?.fuentes}
    >
      {pedido.estado === "cargando" && <p className="aviso">Cargando el calendario…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer el calendario. Probá de nuevo en un rato.</p>}
      {datos && (
        <>
          <ul className="leyenda" aria-label="Votaciones por día">
            {NIVELES.map((nivel, i) => (
              <li key={nivel.nombre}><span className={`leyenda__marca calendario__dia--${i}`} />{nivel.nombre}</li>
            ))}
          </ul>
          <div className="calendarios">
            {[...anios].reverse().map((anio) => (
              <CalendarioActividad key={anio} anio={anio} titulo={`Votaciones por día ${CAMARAS[camara].enLaCamara}`} porDia={porAnio.get(anio)!} />
            ))}
          </div>
          <ComoLeer>
            <p>
              Cada columna es una semana, de lunes (arriba) a domingo (abajo), y los meses van de izquierda a derecha. Un cuadradito con
              color es un día con votaciones nominales; cuanto más intenso, más votaciones hubo. Un día puede tener muchas votaciones porque
              una ley se vota en general y después artículo por artículo. Los días sin color pueden tener sesiones sin votación nominal,
              reuniones de comisión o trabajo que no queda en actas.
            </p>
          </ComoLeer>
        </>
      )}
    </Seccion>
  );
}
