# Concurso de Tapas · Nochebuena 2026

App web para votar el concurso de tapas y postres desde el móvil.

- **Invitados:** abren el enlace, eligen su nombre y votan los platos del acto abierto (menos el suyo).
- **Administrador:** `…/#admin`, entra con Google. Abre y cierra actos, ve quién ha votado, vota por Marcus y Astrid y desvela los ganadores.

Los votos se guardan sin nombre: cada móvil genera un código secreto y el identificador de cada voto sale de ese código.
El ranking usa la nota media de cada plato.

## Piezas

- `index.html`, `styles.css`, `app.js`: la app (sin compilación, se sirve tal cual con GitHub Pages).
- `data.js`: actos, platos, personas y criterios.
- `config.js`: configuración de Firebase y correo del administrador.
- `firestore.rules`: reglas de seguridad (pegadas en la consola de Firebase).
