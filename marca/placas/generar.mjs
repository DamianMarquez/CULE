// Genera las placas de un posteo desde la línea de comandos. Para verlas y editarlas en el navegador: npm run estudio.
//
//   node generar.mjs 2026-12-18-codigo-civil            (todas las redes; el nombre del JSON en posteos/)
//   node generar.mjs 2026-12-18-codigo-civil ig,x       (solo algunas)
//   node generar.mjs logo                               (exporta los PNG del logo desde los SVG)
import { basename, join } from "node:path";
import { REDES, SALIDA, exportarLogo, generar } from "./placas.mjs";

const [argumento, redes = Object.keys(REDES).join(",")] = process.argv.slice(2);
if (!argumento) {
  console.error("Uso: node generar.mjs <nombre del posteo> [ig,tiktok,x]  |  node generar.mjs logo");
  process.exit(1);
}
if (argumento === "logo") {
  console.log(`PNG del logo actualizados en ${await exportarLogo()}`);
} else {
  const nombre = basename(argumento, ".json");
  try {
    await generar(nombre, redes.split(",").filter((r) => REDES[r]));
    console.log(`Listo: ${join(SALIDA, nombre)}`);
  } catch (error) {
    console.error(`No se generó ${nombre}:\n${error.message}`);
    process.exit(1);
  }
}
