# Front de Cule.ar

Tablero en React + TypeScript (Vite) con gráficos de Recharts. Lee todo del BFF (`apps/bff`) bajo `/api`.

## Qué muestra hoy

- **Filtro de años** arriba (múltiple). Arranca con el año en curso, marcado como tal. Todo el tablero reacciona a la selección.
- **Portada**: números grandes del período, con un link a "Próximamente" para lo que todavía no tiene datos.
- **Selector de cámara** (Diputados / Senado) junto al de años: votaciones, bloques, legisladores, presentismo y costo por sesión cambian con la cámara. Una cámara sin datos cargados se muestra como "Datos pendientes".
- **Votaciones**: con un año, desglose en números grandes; con varios, evolución en barras. Aviso de cobertura para años con muy pocas actas nominales (los primeros de la fuente).
- **Bloques**: bancas, integrantes, cohesión (votos que coincidieron con la mayoría del bloque) y presentismo; tocando uno, sus integrantes.
- **Buscá un legislador**: bloques por los que pasó y su historial de votos con el link al acta.
- **Por votación** (ventana): resultado, barra por bloque, cómo votó cada legislador y acta oficial.
- **Detalle de votaciones** para periodistas: cada votación del año con búsqueda por título, "Por bloque" y el link a su acta oficial.

Cámara, bloque, legislador y votación quedan en el link (`#/?anios=2025&camara=senado&bloque=...&legislador=...&acta=...`), así cualquier vista se comparte.

Cada bloque con datos muestra el link a su fuente original; las no oficiales llevan la etiqueta "No oficial".

Pantallas aparte (rutas por hash, así todo se sirve como archivos estáticos):

- `#/proximamente`: gasto, leyes y artículos, costo por ley/artículo/sesión, recorrido de proyectos y estado de las leyes, con la fuente prevista de cada uno. Sin números inventados.
- `#/aviso-legal`: proyecto independiente, solo muestra información pública, la fuente original es la que vale.

## Correrlo local

Con el BFF corriendo en el puerto 3000 (ver `apps/bff/README.md`):

```bash
cd apps/web
npm install
npm run dev     # http://localhost:5173, /api va al BFF local
npm run build   # deja la versión estática en dist/
```
