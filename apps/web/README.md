# Front de Cule.ar

Tablero en React + TypeScript (Vite) con gráficos de Recharts. Lee todo del BFF (`apps/bff`) bajo `/api`.

## Qué muestra hoy

- **Filtro de años** arriba (múltiple). Arranca con el año en curso, marcado como tal. Todo el tablero reacciona a la selección.
- **Portada**: números grandes del período. Gasto total y leyes sancionadas aparecen como "Datos pendientes" hasta que carguemos esas fuentes.
- **Votaciones** (Diputados): con un año, desglose en números grandes; con varios, evolución en barras con opción de ver la tabla.
- **Lo que viene**: gasto, leyes y artículos, costo por ley/artículo/sesión, recorrido de proyectos y estado de las leyes, con la fuente prevista de cada uno. Sin números inventados.
- **Detalle de votaciones** para periodistas: cada votación del año con búsqueda por título y la fuente.

Cada bloque con datos muestra su fuente; las no oficiales llevan la etiqueta "No oficial".

## Correrlo local

Con el BFF corriendo en el puerto 3000 (ver `apps/bff/README.md`):

```bash
cd apps/web
npm install
npm run dev     # http://localhost:5173, /api va al BFF local
npm run build   # deja la versión estática en dist/
```
