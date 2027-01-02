# BusNet
BusNet es una web interactiva pensada para todo rango de edades, unificando todos los transportes públicos, es un proyecto universitario.

## Puesta en marcha

Requisitos: Node.js 18 o superior y MySQL 8.

1. Instalar dependencias: `npm install`
2. Crear la base de datos: `mysql -u root -p < sql/busnet.sql`
3. Cargar datos de ejemplo: `mysql -u root -p < sql/datos_ejemplo.sql`
4. Copiar `.env.example` como `.env` y rellenar la contraseña de MySQL y las credenciales de EMT MobilityLabs.
5. Arrancar el servidor: `npm run dev` (se reinicia al guardar cambios) o `npm start`.
6. Abrir http://localhost:3000

## Estructura

- `server.js`: servidor Express; sirve `public/` y la API en `/api`.
- `src/db.js`: conexión a MySQL.
- `src/routes/`: rutas de la API (`/api/lineas`, `/api/paradas/:codigo/llegadas`).
- `src/services/emtClient.js`: cliente de la API de la EMT (tiempo real).
- `public/`: HTML, CSS y JavaScript del navegador.
- `sql/`: esquema y datos de ejemplo.
