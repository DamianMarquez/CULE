import { formatearNumero } from "../formato";
// Ejes, grilla y tooltip comunes a todos los gráficos de Recharts: recesivos, con los colores del tema.
const TEXTO_EJE = { fill: "var(--texto-secundario)", fontSize: 12 };
export const EJE_X = { tickLine: false, axisLine: { stroke: "var(--grilla)" }, tick: TEXTO_EJE };
export const EJE_Y = { tickLine: false, axisLine: false, width: 40, tick: TEXTO_EJE, tickFormatter: formatearNumero };
export const TOOLTIP = {
    cursor: { fill: "var(--hover)" },
    contentStyle: { background: "var(--superficie)", border: "1px solid var(--grilla)", borderRadius: 8, color: "var(--texto)" },
    labelStyle: { color: "var(--texto)", fontWeight: 600 },
};
