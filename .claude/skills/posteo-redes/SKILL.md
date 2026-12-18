---
name: posteo-redes
description: Arma un posteo de Cule.ar para Instagram, TikTok y X (placas + textos) siguiendo la guía de marca y las reglas de neutralidad. Usar cuando pidan un posteo, placas, un carrusel o contenido para redes.
---

# Posteo para redes de Cule.ar

La guía completa está en `marca/README.md`. Leela antes de empezar: colores, tono, las 12 reglas de neutralidad, las series y el formato del JSON.

## Pasos

1. **Serie**: si no la dicen, elegila por el día (lunes Cuánto cuesta o Cómo leer, miércoles Tu provincia, viernes ¿Sabías que? o Ley en números, día después de sesión Cómo se votó). Mirá en `marca/placas/posteos/` qué se publicó antes, para rotar bloques y provincias y no repetir temas.
2. **Datos**: solo de cule.ar o de las fuentes oficiales que usa el sitio (MCP público en `cule.ar/mcp`, `/datos`, o la base). Nunca de memoria. Si un número no se puede verificar, dejalo como `[completar]` y avisá.
3. **Texto**: tono de acta, una idea por placa, cifras grandes en la placa 1, contexto en la siguiente. En "Cuánto cuesta", costo por ley, por artículo y por sesión juntos. En "Cómo se votó", todos los bloques o el criterio dicho.
4. **JSON**: creá `marca/placas/posteos/AAAA-MM-DD-tema.json` copiando uno existente. Incluí `textos` para instagram, tiktok y x (X: menos de 280 caracteres).
5. **Generar**: `cd marca/placas && npm run placas -- <nombre sin .json>` (la primera vez `npm install && npx playwright install chromium`). Si el generador frena por una palabra valorativa, reescribí la frase; no la esquives con sinónimos.
6. **Revisar**: mirá las placas generadas antes de entregarlas (que no se corte texto, que la fuente se lea). Repasá las 12 reglas una por una.
7. **Entregar**: decile a Damian que puede abrirlo en el estudio local (`npm run estudio`) para revisarlo, y pasale las placas de `marca/placas/salida/<archivo>/`, el `textos.txt` y la línea para la planilla de rotación (fecha, serie, bloques, provincia, legisladores mencionados). Publicar lo hace Damian.

## Nunca

- Adjetivos valorativos, emojis de reacción, fotos o caras de legisladores, colores de partido.
- Publicar o programar en las redes por tu cuenta.
- Un bloque o legislador solo, sin el resto o sin el criterio de selección.
