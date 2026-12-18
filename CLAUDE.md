# Cule.ar — App de transparencia del Congreso

Contexto del proyecto, definido en una charla previa. Idioma de trabajo: español rioplatense.

## Idea
App de transparencia para las elecciones de Argentina del año que viene. Muestra cuánto gasta el Congreso Nacional y qué leyes sanciona, para que la gente lo vea claro. Empezamos solo con el Congreso Nacional; después se suman las provincias.

Gancho: cruzar plata contra resultados (costo total sobre cantidad de sesiones, leyes y artículos).

## Público
- Ciudadano común (principal): visual muy simple, pocos números grandes.
- Periodistas: capas de detalle más profundas, con fuentes siempre a la vista.

## Medidas (solo criterios objetivos, nada de "impacto" subjetivo)
1. Gasto total del Congreso por año (sueldos, dietas, partidas, etc.).
2. Cantidad de leyes sancionadas.
3. Cantidad de artículos por ley.
4. Costo por ley, por artículo y por sesión (se muestran juntos para no contar una historia engañosa).
5. Recorrido de los proyectos: ingresa, pasa a comisión, no llega, se vota, aprobado o rechazado, sin tratar.
6. Leyes sancionadas según estado: promulgada, vetada parcial, vetada total (y si el Congreso rechazó el veto). Considerar promulgación tácita (10 días hábiles sin veto).
7. Futuro (segundo nivel): comparar lo que prometía una ley (ej. recaudación) con lo que logró, en leyes de años anteriores.

Aclaración en pantalla: el Congreso también hace control, debate y otras tareas, no solo leyes.

## Diseño / UX
- Tablero con filtro de años múltiple arriba; todos los gráficos reaccionan a la selección.
- Un año: desglose (torta de gastos, números grandes). Varios años: evolución en el tiempo (líneas/barras).
- Por defecto, el año actual seleccionado, marcado como "año en curso" mientras no cierre.
- Portada simple, y abajo capas de detalle con fuentes.

## Fuentes de datos (a investigar formatos)
- Carga inicial histórica desde el Congreso; después el Boletín Oficial alimenta la base cada día (filtrar: quedarse con leyes y descartar nombramientos, etc.). El Boletín sirve para confirmar promulgación y fechas.
- Diputados: portal de datos abiertos (CSV/JSON): votaciones nominales desde el período 129, sesiones, leyes, proyectos, nómina de personal.
- Senado: sitio con proyectos, sesiones, votaciones, partidas presupuestarias, nómina de personal y escala salarial, dietas y gastos de representación (mayormente páginas/documentos, sin API oficial confirmada).
- ArgentinaDatos (API pública NO oficial): senadores, comisiones, viajes. Validar contra la fuente oficial.
- Presupuesto Abierto (API oficial, requiere token gratuito): crédito (gasto), recursos, programación y ejecución física, análisis transversal. Pendiente confirmar si permite filtrar el gasto del Poder Legislativo.

## Stack decidido
- Base de datos: Supabase (plan gratis; ojo con límite de tamaño y pausa por inactividad).
- Scripts de carga: Python, corridos localmente al inicio; luego automatizar la actualización diaria (ej. GitHub Actions).
- Front: React + TypeScript (Vite). Gráficos: Recharts o ECharts.
- BFF: Express (todo JavaScript/TypeScript del lado web).
- Deploy: mismo hosting con Plesk, usando un script de deploy (como el de marquezdamian.com.ar). Verificar que Plesk corra Node persistente y que conecte a Supabase.

## Pendientes inmediatos
- [ ] Pedir token de Presupuesto Abierto y probar consulta filtrando el Poder Legislativo.
- [ ] Revisar formatos reales de cada fuente (Diputados, Senado, Boletín).
- [ ] Definir esquema de base de datos en Supabase.
- [ ] Armar un Express mínimo y probarlo en Plesk con conexión a Supabase.
- [ ] Primera versión: tablero con selector de años y datos del Congreso Nacional.

## Convenciones
- Código limpio, sin código sin uso, evitar exports genéricos, máxima reutilización.
- Siempre mostrar la fuente de cada dato.

## Marca y redes
- Guía de marca, logo y generador de placas para Instagram, TikTok y X en `marca/` (empezar por `marca/README.md`).
- Para armar un posteo, usar la skill `posteo-redes` (`.claude/skills/posteo-redes`).
