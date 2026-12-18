# Marca de Cule.ar

Guía para hacer posteos en Instagram, TikTok y X siempre iguales y siempre neutrales. Decidida con Damian el 18/12/2026; el razonamiento completo está en el documento "Marca y redes de Cule.ar".

Cule.ar se presenta como **un instrumento de medición, no como un opinador**: marca en blanco y negro, el color solo sale de los datos, tono seco y claro, la fuente en cada pieza.

- **CULE** = Control Unificado Legislativo y Económico.
- **Lema**: Lo que votan. Lo que cuesta.
- **Bio** (igual en las tres redes): Control Unificado Legislativo y Económico. Lo que votan. Lo que cuesta. Datos oficiales, sin partido. cule.ar
- **Usuarios**: `cule.ar` en Instagram y TikTok, `cule_ar` en X.

## Logo

`CULE¹`: el "¹" es una nota al pie, porque todo dato tiene su fuente. Siempre que se pueda va con la sigla debajo, así queda claro que CULE es una sigla.

| Archivo | Uso |
| --- | --- |
| `logo/cule-logo-claro.svg` / `-oscuro` | Logo completo con la sigla |
| `logo/cule-marca-claro.svg` / `-oscuro` | Solo CULE¹, para usos chicos (pie de las placas) |
| `logo/cule-avatar-claro.png` / `-oscuro` | Foto de perfil, 1080 × 1080 |

Los SVG tienen el texto en curvas: se ven igual sin las tipografías instaladas. Para regenerarlos:

```sh
pip install fonttools
curl -o /tmp/inter900.ttf https://fonts.gstatic.com/s/inter/v21/UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuBWYMZg.ttf
curl -o /tmp/plexmono500.ttf https://fonts.gstatic.com/s/ibmplexmono/v23/-F6qfjptAgt5VM-kVkqdyU8n3twJ8lc.ttf
python marca/logo/generar_logo.py /tmp/inter900.ttf /tmp/plexmono500.ttf marca/logo
cd marca/placas && npm install && npx playwright install chromium && npm run logo   # PNG
```

El hemiciclo de puntos (bancas, con las vacías como ausentes) no es el logo: se usa como recurso gráfico en las portadas de "Cómo se votó".

## Colores y tipografías

La marca no tiene color propio. Casi todo color ya está asociado a algún partido o causa (violeta, amarillo, celeste, rojo, verde), así que el color se reserva para los datos y siempre significa lo mismo.

| Uso | Código |
| --- | --- |
| Tinta (logo, textos, fondo oscuro) | `#191919` |
| Papel (fondo claro) | `#F6F6F4` |
| Gris (fuentes, fechas, aclaraciones) | `#666666` (en oscuro `#9C9C9C`) |
| Voto afirmativo / a favor | `#257DE0` (igual que el sitio) |
| Voto negativo / en contra | `#F47230` (igual que el sitio) |
| Abstención | gris medio |
| Ausente | contorno sin relleno |

- Los bloques nunca se pintan con el color de su partido: se distinguen por posición y nombre.
- Azul y naranja solo cuando representan votos, nunca como decoración. El gasto va en tinta y grises.
- **Inter** (900/800 para cifras y títulos, 400 para texto) e **IBM Plex Mono** para la línea de fuente y fecha. Las dos gratis en Google Fonts.

## Tono

Como alguien que te muestra la boleta y te deja sacar la cuenta: claro, seco, preciso, amable. No opina, no se indigna, no festeja.

- Voseo en las invitaciones ("mirá cómo votó tu provincia"); tercera persona en los datos ("el Senado aprobó…").
- Verbos de acta: aprobó, rechazó, se abstuvo, estuvo ausente, devengó.
- Nombres oficiales: el bloque como figura en el acta, la ley con número y nombre oficial (el apodo entre comillas).
- Una idea por placa. El "pero" va en la placa siguiente, con el contexto.
- Sin emojis de reacción.

| Así sí | Así no |
| --- | --- |
| En 2024 la Cámara de Diputados devengó $181.910 millones. Fuente: Presupuesto Abierto. | ¡Mirá lo que nos cuesta Diputados! |
| 12 diputados no votaron. Podés ver quiénes en cule.ar. | Los 12 que se borraron. |
| Corrección: en el posteo de ayer el total era 237, no 273. | Borrar el posteo sin decir nada. |

## Reglas de neutralidad

Si una no se cumple, el posteo no sale.

1. Fuente y fecha visibles en la imagen y link a la página exacta de cule.ar.
2. Cero adjetivos valorativos (histórico, escandaloso, vergonzoso…). El generador frena los más comunes.
3. Todos o un criterio dicho: si se muestra un bloque, se muestran todos, o se dice el criterio ("los 5 bloques con más bancas").
4. Misma plantilla para todos, proponga quien proponga la ley.
5. El costo nunca solo: por ley, por artículo y por sesión juntos, en pesos de hoy, aclarando que el Congreso también controla y debate.
6. Sin caras ni fotos de legisladores, sin memes, sin montajes.
7. No en caliente: una votación se publica con el acta oficial, en general al día siguiente.
8. Rotación registrada: planilla con fecha, serie, bloques, provincia y legisladores de cada posteo, para mostrar que el reparto es parejo.
9. Se siguen todas las cuentas de bloques y cámaras o ninguna. Nunca likes ni reposteos de cuentas partidarias.
10. Respuestas solo para aclarar un dato o pasar la fuente. Los errores se corrigen con un posteo que empieza con "Corrección".
11. Sin pauta segmentada por ideología (si algún día se pauta, solo edad y ubicación).
12. En la veda electoral no se publica nada sobre candidatos.

## Series

| Serie | Pilar | Qué muestra | Página del sitio |
| --- | --- | --- | --- |
| Cómo se votó | ¿Qué votan? | Resultado, hemiciclo, voto por bloque (todos) y por provincia | /votacion/{camara}/{acta} |
| Ley en números | ¿Qué leyes aprueban? | Artículos, fecha de sanción, estado | /ley/{numero}, /leyes-sancionadas |
| Cuánto cuesta | ¿Cuánto cuesta? | Gasto del año; costo por ley, artículo y sesión; pesos de hoy y dólares | /costo-del-congreso |
| Tu provincia | ¿Quiénes nos representan? | Una provincia por semana (24 semanas): legisladores, bloques, presentismo | ficha de legislador, vista por provincia |
| Cómo leer | Transversal | Quórum, mayoría especial, veto, promulgación tácita, dieta | /acerca |
| ¿Sabías que? | Transversal | Un dato curioso y comprobable | cualquiera |

## Frecuencia

3 por semana más una extra el día después de cada sesión con votaciones (unas 4 a 5 horas semanales). Se producen todas el domingo y se programan.

| Día | Serie |
| --- | --- |
| Lunes | Cuánto cuesta o Cómo leer |
| Miércoles | Tu provincia |
| Viernes | ¿Sabías que? o Ley en números |
| Día después de sesión | Cómo se votó (primero en X) |

En receso: menos "Cómo se votó", más "Cómo leer" y "Tu provincia". En 2027, desde el cierre de listas, se puede subir a 5 por semana.

## Formatos por red

| Red | Formato | Medidas | Público |
| --- | --- | --- | --- |
| Instagram | Carrusel de 3 a 6 placas | 1080 × 1350 | Ciudadano común |
| TikTok | Carrusel de fotos o video de 20 a 45 s (grabación de cule.ar con voz o texto) | 1080 × 1920 | Ciudadano joven |
| X | Imagen + respuesta con fuente y link | 1600 × 900 | Periodistas |

Una pieza, tres salidas: el mismo JSON genera las placas de las tres redes.

## Cómo hacer un posteo

1. Elegir la serie según el día y sacar los datos de cule.ar (o del MCP público en `cule.ar/mcp`, o de `/datos`). Para gráficos, usar "Descargar imagen" del sitio.
2. Abrir el estudio local, que corre solo en tu compu:

   ```sh
   cd marca/placas
   npm install && npx playwright install chromium   # solo la primera vez
   npm run estudio                                  # después abrí http://localhost:4321
   ```

   En el estudio: "Nuevo posteo" (o elegir uno de la lista), completar serie, fecha, fuente, link y placas, subir los gráficos descargados del sitio, y mirar la vista previa en Instagram, TikTok y X. Si algo no cumple las reglas, aparece en rojo arriba.
3. "Guardar" y "Generar placas". Cada placa se descarga con su botón, o todas juntas con "Descargar todas". "Abrir carpeta" abre la carpeta con los PNG. Los textos de cada red se copian con "Copiar".
4. Subir a mano a cada red. Los PNG quedan en `placas/salida/<nombre>/` (fuera del repo); el JSON queda en `placas/posteos/` como registro de lo publicado.
5. Pasar la lista de reglas, anotar en la planilla de rotación y programar.

Sin el estudio, desde la terminal: `npm run placas -- 2026-12-18-codigo-civil` (todas las redes) o `npm run placas -- 2026-12-18-codigo-civil ig,x`.

### Formato del JSON

```json
{
  "serie": "¿Sabías que?",
  "fuente": "InfoLEG (Ministerio de Justicia)",
  "link": "cule.ar/ley/26994",
  "fecha": "2026-12-18",
  "tema": "claro",
  "placas": [
    { "cifra": "9", "titulo": "artículos tiene la ley que aprobó el Código Civil y Comercial." },
    { "titulo": "Un título", "texto": "Un párrafo de contexto." },
    { "imagen": "graficos/votacion.png", "texto": "Pie del gráfico." }
  ],
  "textos": { "instagram": "…", "tiktok": "…", "x": "…" }
}
```

- `serie`, `fuente`, `link` (de cule.ar), `fecha` (del dato, AAAA-MM-DD) y `placas` son obligatorios.
- Cada placa puede tener `cifra`, `titulo`, `texto` e `imagen` (ruta relativa a `placas/posteos/`; el estudio las guarda en `posteos/imagenes/`).
- `tema`: `claro` (por defecto) u `oscuro`.
- La placa de cierre (logo, lema, link y la aclaración de que el Congreso también controla y debate) se agrega sola.
- Si aparece una palabra valorativa, el generador no genera y dice cuál es.
