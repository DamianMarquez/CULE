# Front de Cule.ar

Tablero en React + TypeScript (Vite) con gráficos de Recharts. Lee todo del BFF (`apps/bff`) bajo `/api`.

## Qué muestra hoy

- **Filtro de años** arriba (múltiple). Arranca con el año en curso, marcado como tal. Todo el tablero reacciona a la selección.
- **Portada**: números grandes del período, con un link a "Próximamente" para lo que todavía no tiene datos.
- **Votaciones** (Diputados): con un año, desglose en números grandes; con varios, evolución en barras con opción de ver la tabla.
- **Detalle de votaciones** para periodistas: cada votación del año con búsqueda por título y el link a su acta oficial (PDF en votaciones.hcdn.gob.ar).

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
