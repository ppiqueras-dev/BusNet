const path = require('node:path');
const express = require('express');
const rutas = require('./server/rutas');

const app = express();

app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', rutas);

// Solo se ocupa el puerto con "node server.js"; las pruebas importan la app sin arrancarla
if (require.main === module) {
    const puerto = process.env.PORT || 3000;
    app.listen(puerto, (error) => {
        if (error) throw error;
        console.log(`BusNet escuchando en http://localhost:${puerto}`);
    });
}

module.exports = app;
