// Viajes de un diputado pagados por la cámara, según los datos abiertos de la HCDN. Lugares, motivos y viáticos van
// como los publica cada archivo: el formato cambia de un año a otro y no los sumamos.
import type { FichaLegislador } from "../api";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { fechaDeDia, formatearNumero } from "../formato";

type Props = { nombre: string } & Pick<FichaLegislador, "misiones" | "viajesNacionales" | "fuentes">;

const RUTAS_POR_ANIO = 3;
const NOMBRE_TIPO = { aereo: "Aéreo", terrestre: "Terrestre" };

const viaticos = (mision: FichaLegislador["misiones"][number]) =>
  [mision.viaticosOtorgados && `Otorgados: ${mision.viaticosOtorgados}`, mision.viaticosConsumidos && `Consumidos: ${mision.viaticosConsumidos}`]
    .filter(Boolean)
    .join(" · ") || "No informados";

export function Misiones({ nombre, misiones, fuentes }: Omit<Props, "viajesNacionales">) {
  if (misiones.length === 0) {
    return <p className="nota">No figura en las misiones oficiales al exterior que publica la Cámara (desde 2015).</p>;
  }
  return (
    <>
      <p className="nota">
        Viajes al exterior autorizados por la Cámara, desde 2015. Lugar, motivo y viáticos van como los publica la HCDN en cada
        archivo; algunos años no informan los viáticos.
      </p>
      <DescargarDatos
        titulo={`Misiones oficiales de ${nombre}`}
        datos={() => ({
          columnas: ["Desde", "Hasta", "Lugar", "Motivo", "Quién invita", "Bloque", "Viáticos otorgados", "Viáticos consumidos", "Archivo de la fuente"],
          filas: misiones.map((mision) => [
            mision.inicio,
            mision.fin,
            mision.lugar,
            mision.motivo,
            mision.invita,
            mision.bloque,
            mision.viaticosOtorgados,
            mision.viaticosConsumidos,
            mision.archivo,
          ]),
        })}
        fuentes={fuentes}
      />
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th>Fechas</th>
              <th>Lugar</th>
              <th>Motivo</th>
              <th>Viáticos</th>
            </tr>
          </thead>
          <tbody>
            {misiones.map((mision, i) => (
              <tr key={`${mision.inicio}-${i}`}>
                <td>
                  {fechaDeDia(mision.inicio)}
                  {mision.fin !== mision.inicio && <small className="tabla__extra">al {fechaDeDia(mision.fin)}</small>}
                </td>
                <td>{mision.lugar ?? "—"}</td>
                <td>
                  {mision.motivo}
                  {mision.invita && <small className="tabla__extra">Invita: {mision.invita}</small>}
                </td>
                <td>{viaticos(mision)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface Anio {
  anio: number;
  tramos: number;
  aereos: number;
  terrestres: number;
  rutas: [string, number][];
}

function porAnio(viajes: FichaLegislador["viajesNacionales"]): Anio[] {
  const anios = new Map<number, { tramos: number; aereos: number; terrestres: number; rutas: Map<string, number> }>();
  for (const viaje of viajes) {
    const anio = Number(viaje.desde.slice(0, 4));
    const total = anios.get(anio) ?? { tramos: 0, aereos: 0, terrestres: 0, rutas: new Map() };
    total.tramos += viaje.tramos;
    if (viaje.tipo === "aereo") total.aereos += viaje.tramos;
    if (viaje.tipo === "terrestre") total.terrestres += viaje.tramos;
    const ruta = `${viaje.origen ?? "—"} → ${viaje.destino ?? "—"}`;
    total.rutas.set(ruta, (total.rutas.get(ruta) ?? 0) + viaje.tramos);
    anios.set(anio, total);
  }
  return [...anios.entries()]
    .sort(([a], [b]) => b - a)
    .map(([anio, total]) => ({ anio, ...total, rutas: [...total.rutas.entries()].sort((a, b) => b[1] - a[1]).slice(0, RUTAS_POR_ANIO) }));
}

// Por año y sin comparar con otros: la mayoría son idas y vueltas a su provincia, así que dependen de la distancia.
export function ViajesNacionales({ nombre, viajesNacionales, fuentes }: Omit<Props, "misiones">) {
  if (viajesNacionales.length === 0) {
    return <p className="nota">No figura en los viajes nacionales que publica la Cámara (desde 2018).</p>;
  }
  const anios = porAnio(viajesNacionales);
  return (
    <>
      <p className="nota">
        Pasajes dentro del país pagados por la Cámara, desde 2018; cada tramo es un pasaje de ida o de vuelta. La mayoría son viajes
        entre la Ciudad de Buenos Aires y la provincia que representa: quien vive más lejos viaja más en avión, así que no sirve para
        comparar diputados entre sí. En 2018 y 2019 la fuente no informa si fue aéreo o terrestre.
      </p>
      <DescargarDatos
        titulo={`Viajes nacionales de ${nombre}`}
        datos={() => ({
          columnas: ["Desde", "Hasta", "Tipo", "Origen", "Destino", "Tramos", "Archivo de la fuente"],
          filas: viajesNacionales.map((viaje) => [
            viaje.desde,
            viaje.hasta,
            viaje.tipo && NOMBRE_TIPO[viaje.tipo],
            viaje.origen,
            viaje.destino,
            viaje.tramos,
            viaje.archivo,
          ]),
        })}
        fuentes={fuentes}
      />
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th>Año</th>
              <th className="tabla__numero">Tramos</th>
              <th className="tabla__numero">Aéreos</th>
              <th className="tabla__numero">Terrestres</th>
              <th>Recorridos más frecuentes</th>
            </tr>
          </thead>
          <tbody>
            {anios.map((anio) => (
              <tr key={anio.anio}>
                <td>{anio.anio}</td>
                <td className="tabla__numero">{formatearNumero(anio.tramos)}</td>
                <td className="tabla__numero">{anio.aereos + anio.terrestres === 0 ? "—" : formatearNumero(anio.aereos)}</td>
                <td className="tabla__numero">{anio.aereos + anio.terrestres === 0 ? "—" : formatearNumero(anio.terrestres)}</td>
                <td>
                  {anio.rutas.map(([ruta, tramos]) => (
                    <small key={ruta} className="tabla__extra">
                      {ruta} ({formatearNumero(tramos)})
                    </small>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
