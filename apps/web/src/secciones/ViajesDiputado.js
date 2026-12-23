import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { fechaDeDia, formatearNumero } from "../formato";
const RUTAS_POR_ANIO = 3;
const NOMBRE_TIPO = { aereo: "Aéreo", terrestre: "Terrestre" };
const viaticos = (mision) => [mision.viaticosOtorgados && `Otorgados: ${mision.viaticosOtorgados}`, mision.viaticosConsumidos && `Consumidos: ${mision.viaticosConsumidos}`]
    .filter(Boolean)
    .join(" · ") || "No informados";
export function Misiones({ nombre, misiones, fuentes }) {
    if (misiones.length === 0) {
        return _jsx("p", { className: "nota", children: "No figura en las misiones oficiales al exterior que publica la C\u00E1mara (desde 2015)." });
    }
    return (_jsxs(_Fragment, { children: [_jsx("p", { className: "nota", children: "Viajes al exterior autorizados por la C\u00E1mara, desde 2015. Lugar, motivo y vi\u00E1ticos van como los publica la HCDN en cada archivo; algunos a\u00F1os no informan los vi\u00E1ticos." }), _jsx(DescargarDatos, { titulo: `Misiones oficiales de ${nombre}`, datos: () => ({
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
                }), fuentes: fuentes }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Fechas" }), _jsx("th", { children: "Lugar" }), _jsx("th", { children: "Motivo" }), _jsx("th", { children: "Vi\u00E1ticos" })] }) }), _jsx("tbody", { children: misiones.map((mision, i) => (_jsxs("tr", { children: [_jsxs("td", { children: [fechaDeDia(mision.inicio), mision.fin !== mision.inicio && _jsxs("small", { className: "tabla__extra", children: ["al ", fechaDeDia(mision.fin)] })] }), _jsx("td", { children: mision.lugar ?? "—" }), _jsxs("td", { children: [mision.motivo, mision.invita && _jsxs("small", { className: "tabla__extra", children: ["Invita: ", mision.invita] })] }), _jsx("td", { children: viaticos(mision) })] }, `${mision.inicio}-${i}`))) })] }) })] }));
}
function porAnio(viajes) {
    const anios = new Map();
    for (const viaje of viajes) {
        const anio = Number(viaje.desde.slice(0, 4));
        const total = anios.get(anio) ?? { tramos: 0, aereos: 0, terrestres: 0, rutas: new Map() };
        total.tramos += viaje.tramos;
        if (viaje.tipo === "aereo")
            total.aereos += viaje.tramos;
        if (viaje.tipo === "terrestre")
            total.terrestres += viaje.tramos;
        const ruta = `${viaje.origen ?? "—"} → ${viaje.destino ?? "—"}`;
        total.rutas.set(ruta, (total.rutas.get(ruta) ?? 0) + viaje.tramos);
        anios.set(anio, total);
    }
    return [...anios.entries()]
        .sort(([a], [b]) => b - a)
        .map(([anio, total]) => ({ anio, ...total, rutas: [...total.rutas.entries()].sort((a, b) => b[1] - a[1]).slice(0, RUTAS_POR_ANIO) }));
}
// Por año y sin comparar con otros: la mayoría son idas y vueltas a su provincia, así que dependen de la distancia.
export function ViajesNacionales({ nombre, viajesNacionales, fuentes }) {
    if (viajesNacionales.length === 0) {
        return _jsx("p", { className: "nota", children: "No figura en los viajes nacionales que publica la C\u00E1mara (desde 2018)." });
    }
    const anios = porAnio(viajesNacionales);
    return (_jsxs(_Fragment, { children: [_jsx("p", { className: "nota", children: "Pasajes dentro del pa\u00EDs pagados por la C\u00E1mara, desde 2018; cada tramo es un pasaje de ida o de vuelta. La mayor\u00EDa son viajes entre la Ciudad de Buenos Aires y la provincia que representa: quien vive m\u00E1s lejos viaja m\u00E1s en avi\u00F3n, as\u00ED que no sirve para comparar diputados entre s\u00ED. En 2018 y 2019 la fuente no informa si fue a\u00E9reo o terrestre." }), _jsx(DescargarDatos, { titulo: `Viajes nacionales de ${nombre}`, datos: () => ({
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
                }), fuentes: fuentes }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "A\u00F1o" }), _jsx("th", { className: "tabla__numero", children: "Tramos" }), _jsx("th", { className: "tabla__numero", children: "A\u00E9reos" }), _jsx("th", { className: "tabla__numero", children: "Terrestres" }), _jsx("th", { children: "Recorridos m\u00E1s frecuentes" })] }) }), _jsx("tbody", { children: anios.map((anio) => (_jsxs("tr", { children: [_jsx("td", { children: anio.anio }), _jsx("td", { className: "tabla__numero", children: formatearNumero(anio.tramos) }), _jsx("td", { className: "tabla__numero", children: anio.aereos + anio.terrestres === 0 ? "—" : formatearNumero(anio.aereos) }), _jsx("td", { className: "tabla__numero", children: anio.aereos + anio.terrestres === 0 ? "—" : formatearNumero(anio.terrestres) }), _jsx("td", { children: anio.rutas.map(([ruta, tramos]) => (_jsxs("small", { className: "tabla__extra", children: [ruta, " (", formatearNumero(tramos), ")"] }, ruta))) })] }, anio.anio))) })] }) })] }));
}
