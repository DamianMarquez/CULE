# CULE

## Documentación

- [Postgres local y copia de la base](docs/copia-local.md): levantar un Postgres con las tablas y pgAdmin (`docker compose up -d`) y copiarle los datos de Supabase con `scripts/actualizar_copia_local.sh`.
- [Recorrido de los proyectos y agenda de comisiones](docs/recorrido-proyectos.md): cargar en el Postgres local los proyectos, giros a comisión, dictámenes y resultados de las dos cámaras, y la agenda de comisiones (`apps/ingesta/cargar_tramite_*.py`, `cargar_agenda_comisiones.py`).
