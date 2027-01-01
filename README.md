# BusNet
BusNet es una web interactiva pensada para todo rango de edades, unificando todos los transportes públicos, es un proyecto universitario.

## Estructura
```text
grupo1BusNet/
├── server.js             Arranca el servidor, sirve public/ y monta la API
├── server/
│   ├── rutas.js          Rutas de la API, validación y errores
│   └── db.js             Conexión con MySQL
├── public/               Interfaz web (pendiente)
│   ├── style/            CSS
│   ├── js/               JavaScript del navegador
│   ├── img/              Imágenes
│   └── fonts/            Tipografías
├── sql/
│   ├── busnet.sql        Crea la base de datos y sus tablas
│   └── datos_prueba.sql  Datos ficticios para desarrollar y probar
├── test/
│   └── api.test.js       Pruebas automáticas de la API
├── .claude/agents/       Agentes de Claude Code: master e ingeniero
├── package.json          Dependencias y comandos (npm start, npm test)
├── package-lock.json     Versiones exactas; lo genera npm, no se edita a mano
├── .env.example          Plantilla de configuración, sin contraseñas reales
└── .env                  Configuración de cada uno, con su contraseña; no se sube a Git
```

Recorrido de una petición:
```mermaid
flowchart LR
    N[Navegador] -->|archivos| S[server.js]
    N -->|/api/...| S
    S --> P[public/]
    S --> R[server/rutas.js]
    R --> D[server/db.js]
    D --> B[(MySQL: busnet)]
```

## Requisitos
- Node.js 22 o superior
- MySQL 8 (instalado o en Docker)

## Puesta en marcha
Los comandos se ejecutan desde la raíz del proyecto, en una terminal Bash (en Windows, Git Bash).

### 1. Dependencias y configuración
```bash
npm install
cp -n .env.example .env
```
Edita `.env` y pon tu propia contraseña en `DB_PASSWORD`. Si `.env` ya existía, `cp -n` no lo cambia: comprueba que tiene todas las variables de `.env.example`.

### 2. MySQL en Docker
Si ya tienes MySQL 8 instalado, salta este paso y pon su puerto (normalmente 3306) en `DB_PORT`. Si no, elige una contraseña de administrador y crea el contenedor:
```bash
docker run -d --name busnet-mysql -p 127.0.0.1:3307:3306 -e MYSQL_ROOT_PASSWORD='CONTRASENA_DE_ROOT' mysql:8
```
Puede tardar hasta un minuto en estar listo la primera vez. Si el paso siguiente da un error de conexión, espera un poco y repítelo.

### 3. Base de datos
Carga los dos archivos en este orden. Los datos de prueba son ficticios.
```bash
docker exec -i busnet-mysql sh -c 'mysql -h127.0.0.1 -uroot -p"$MYSQL_ROOT_PASSWORD"' < sql/busnet.sql
docker exec -i busnet-mysql sh -c 'mysql -h127.0.0.1 -uroot -p"$MYSQL_ROOT_PASSWORD"' < sql/datos_prueba.sql
```
Abre la consola de MySQL:
```bash
docker exec -it busnet-mysql sh -c 'mysql -h127.0.0.1 -uroot -p"$MYSQL_ROOT_PASSWORD"'
```
Crea el usuario de la aplicación, con la misma contraseña que pusiste en `.env`. Solo necesita leer:
```sql
CREATE USER 'busnet_app'@'%' IDENTIFIED BY 'LA_CONTRASENA_DE_TU_.env';
GRANT SELECT ON busnet.* TO 'busnet_app'@'%';
```
Con MySQL instalado, sustituye `docker exec ... '...'` por `mysql -u root -p`.

Para volver a los datos iniciales, ejecuta `DROP DATABASE busnet;` en la consola de MySQL y carga otra vez los dos archivos.

### 4. Arranque y pruebas
```bash
npm start
```
El servidor queda en http://localhost:3000 (o el puerto de `PORT`) y se para con Ctrl+C. Todavía no hay interfaz, así que `/` da 404.

```bash
npm test
```
Las pruebas necesitan la base de datos en marcha con los datos de prueba recién cargados, pero no el servidor.

## API
| Ruta | Devuelve |
|---|---|
| `GET /api/lineas?tipo=` | Líneas y su operador |
| `GET /api/lineas/:id/paradas` | Paradas de una línea, por sentido (0 = ida, 1 = vuelta) y orden |
| `GET /api/vehiculos?tipo=` | Posición, sentido (0 = ida, 1 = vuelta), ocupación (`null` = desconocida), estado y retraso de los vehículos |

`tipo` es opcional: `metro`, `bus`, `cercanías` o `tranvía`. Las fechas van en UTC. Los errores tienen la forma `{ "error": "mensaje" }`.
