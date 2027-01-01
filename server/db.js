const mysql = require('mysql2/promise');

// Sin TLS, mysql2 no pide al servidor la clave con la que se cifra la contraseña, porque en
// una red podrían suplantarlo. En el propio equipo el riesgo es mínimo; una BD remota necesitaría TLS.
const esLocal = ['127.0.0.1', 'localhost'].includes(process.env.DB_HOST);

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    allowPublicKeyRetrieval: esLocal,
    timezone: 'Z', // los DATETIME se guardan en UTC
    decimalNumbers: true // latitud y longitud como números, no como texto
});

module.exports = pool;
