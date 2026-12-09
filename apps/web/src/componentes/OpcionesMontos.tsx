import { useMontos } from "./montos";

// Junto al filtro de años: ver la plata resumida en millones o con todos sus ceros, y si el cambio suena.
export function OpcionesMontos() {
  const { completos, conSonido, cambiarCompletos, cambiarSonido } = useMontos();
  return (
    <div className="opciones-montos">
      <label className="opciones-montos__completos">
        <input type="checkbox" checked={completos} onChange={(evento) => cambiarCompletos(evento.target.checked)} />
        Ver montos completos
      </label>
      <button
        type="button"
        className="atajo"
        aria-pressed={conSonido}
        title={conSonido ? "Silenciar el sonido al cambiar" : "Activar el sonido al cambiar"}
        onClick={() => cambiarSonido(!conSonido)}
      >
        {conSonido ? "🔊 Con sonido" : "🔇 Sin sonido"}
      </button>
    </div>
  );
}
