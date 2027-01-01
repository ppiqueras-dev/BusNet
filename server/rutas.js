const express = require('express');
const pool = require('./db');

const router = express.Router();

// Los mismos valores que el ENUM de LINEA.tipo
const TIPOS = ['metro', 'bus', 'cercanías', 'tranvía'];

// Se valida aquí porque MySQL daría por iguales 'METRO' y 'metro', o 'cercanias' y 'cercanías'
function validarTipo(req, res, next) {
    const { tipo } = req.query;
    if (tipo !== undefined && !TIPOS.includes(tipo)) {
        return res.status(400).json({ error: `El tipo debe ser uno de: ${TIPOS.join(', ')}` });
    }
    next();
}

router.get('/lineas', validarTipo, async (req, res) => {
    const tipo = req.query.tipo ?? null; // null = sin filtro
    const [lineas] = await pool.execute(
        `SELECT l.id_linea, l.codigo, l.nombre, l.tipo, o.nombre AS operador
         FROM LINEA l
         JOIN OPERADOR o ON o.id_operador = l.id_operador
         WHERE ? IS NULL OR l.tipo = ?
         ORDER BY l.id_linea`,
        [tipo, tipo]
    );
    res.json(lineas);
});

router.get('/lineas/:id/paradas', async (req, res) => {
    const { id } = req.params;
    if (!/^[1-9][0-9]*$/.test(id)) {
        return res.status(400).json({ error: 'El id de la línea debe ser un entero positivo' });
    }

    // Sin esta consulta, una línea inexistente y una sin paradas darían el mismo array vacío
    const [lineas] = await pool.execute('SELECT id_linea FROM LINEA WHERE id_linea = ?', [id]);
    if (lineas.length === 0) {
        return res.status(404).json({ error: 'La línea no existe' });
    }

    const [paradas] = await pool.execute(
        `SELECT lp.sentido, lp.orden, p.id_parada, p.nombre, p.latitud, p.longitud
         FROM LINEA_PARADA lp
         JOIN PARADA p ON p.id_parada = lp.id_parada
         WHERE lp.id_linea = ?
         ORDER BY lp.sentido, lp.orden`,
        [id]
    );
    res.json(paradas);
});

router.get('/vehiculos', validarTipo, async (req, res) => {
    const tipo = req.query.tipo ?? null;
    const [vehiculos] = await pool.execute(
        `SELECT v.id_vehiculo, v.id_linea, l.codigo AS codigo_linea, l.tipo, v.sentido, v.latitud, v.longitud,
                v.ocupacion, v.estado, v.retraso_min, v.ultima_actualizacion
         FROM VEHICULO v
         JOIN LINEA l ON l.id_linea = v.id_linea
         WHERE ? IS NULL OR l.tipo = ?
         ORDER BY v.id_vehiculo`,
        [tipo, tipo]
    );
    res.json(vehiculos);
});

router.use((req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});

// Express 5 trae aquí también los errores de las funciones async. Necesita los 4 parámetros
router.use((error, req, res, next) => {
    if (error.status === 400) { // por ejemplo, una URL mal codificada
        return res.status(400).json({ error: 'Petición incorrecta' });
    }
    console.error(error);
    res.status(500).json({ error: 'Error interno del servidor' });
});

module.exports = router;
