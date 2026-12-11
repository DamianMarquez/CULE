# Front de Cule.ar

Tablero en React + TypeScript (Vite) con gráficos de Recharts. Lee todo del BFF (`apps/bff`) bajo `/api`.

## Qué muestra hoy

- **Presentación** arriba de todo: CULE (Control Unificado Legislativo y Económico), el lema "Lo que votan. Lo que cuesta." y los cuatro pilares (¿Qué votan?, ¿Qué leyes aprueban?, ¿Cuánto cuesta?, ¿Quiénes nos representan?) como tarjetas que llevan a su sección. Lo que todavía no tiene datos figura con la etiqueta "Próximamente".
- **Filtro de años** (múltiple): desde / hasta para un período seguido, y un panel con atajos (año en curso, últimos 4 y 10 años, todos) y una grilla por décadas para elegir años sueltos. Arranca con el año en curso. Todo el tablero reacciona a la selección.
- **Portada**: números grandes del período.
- **Selector de cámara** (Diputados / Senado) junto al de años: votaciones, bloques, legisladores, presentismo y costo por sesión cambian con la cámara. Una cámara sin datos cargados se muestra como "Datos pendientes".
- **Votaciones**: con un año, desglose en números grandes; con varios, evolución en barras. Aviso de cobertura para años con muy pocas actas nominales (los primeros de la fuente).
- **Bloques**: bancas, integrantes, cohesión (votos que coincidieron con la mayoría del bloque) y presentismo; tocando uno, sus integrantes.
- **Buscá un legislador**: bloques por los que pasó y su historial de votos con el link al acta.
- **Por votación** (ventana): resultado, barra por bloque, cómo votó cada legislador y acta oficial.
- **Detalle de votaciones** para periodistas: cada votación del año con búsqueda por título, "Por bloque" y el link a su acta oficial.

Cada vista tiene su URL real, así se comparte y aparece en los buscadores (`src/navegacion.ts`):

- `/` y `/senado`: tablero de cada cámara.
- `/votacion/diputados/4512`: una votación (ventana sobre el tablero).
- `/legislador/senado/123-perez-ana`: ficha de un legislador (manda el número; el nombre es para leerla).
- `/ley/27702`: ficha de una ley (ventana sobre el tablero).
- Años y bloque van como parámetros: `/senado?anios=2024,2025&bloque=...`.

`public/` se copia tal cual al sitio: `robots.txt` (buscadores y bots de IA permitidos, salvo `/api/contacto`), `llms.txt` (qué es CULE y cómo leer cada dato, para asistentes de IA) y `compartir.png`, la imagen de 1200 × 630 que muestran WhatsApp, X y otras redes al compartir un link.

Los links internos son `<a href>` reales y navegan sin recargar. Los links viejos con `#/...` se pasan solos a la ruta nueva.
En producción el BFF devuelve cada una de estas rutas con el contenido principal ya escrito en el HTML (`apps/bff/src/paginas.ts`).

Cada bloque con datos muestra el link a su fuente original; las no oficiales llevan la etiqueta "No oficial".

Pantallas aparte:

- `/datos`: datos abiertos en CSV y JSON (licencia CC BY 4.0), con las columnas de cada conjunto.
- `/acerca`: qué es CULE, su independencia y sus principios (neutralidad, transparencia, claridad, contexto, trazabilidad).
- `/proximamente`: recorrido de proyectos, estado de las leyes, artículos que modifican otras leyes, sueldos de cada legislador y datos de mandatos, con la fuente prevista de cada uno. Sin números inventados.
- `/aviso-legal`: proyecto independiente, solo muestra información pública, la fuente original es la que vale.

## Correrlo local

Con el BFF corriendo en el puerto 3000 (ver `apps/bff/README.md`):

```bash
cd apps/web
npm install
npm run dev     # http://localhost:5173, /api va al BFF local
npm run build   # deja la versión estática en dist/
```
