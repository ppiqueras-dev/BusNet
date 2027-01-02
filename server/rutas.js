const express = require('express');
const pool = require('./db');
const { router: usuarios, exigirSesion } = require('./usuarios');

const router = express.Router();
router.use(express.json());
router.use(usuarios);

// Los mismos valores que el ENUM de LINEA.tipo
const TIPOS = ['metro', 'bus', 'cercanías', 'tranvía'];

const TIPOS_INCIDENCIA = ['retraso', 'avería', 'aglomeración', 'otro'];
const MAX_DESCRIPCION = 500;

// Se valida aquí porque MySQL daría por iguales 'METRO' y 'metro', o 'cercanias' y 'cercanías'
function validarTipo(req, res, next) {
    const { tipo } = req.query;
    if (tipo !== undefined && !TIPOS.includes(tipo)) {
        return res.status(400).json({ error: `El tipo debe ser uno de: ${TIPOS.join(', ')}` });
    }
    next();
}

// Distingue una línea que no existe (404) de una sin paradas o sin incidencias ([])
async function validarLinea(req, res, next) {
    const { id } = req.params;
    if (!/^[1-9][0-9]*$/.test(id)) {
        return res.status(400).json({ error: 'El id de la línea debe ser un entero positivo' });
    }
    const [lineas] = await pool.execute('SELECT id_linea FROM LINEA WHERE id_linea = ?', [id]);
    if (lineas.length === 0) {
        return res.status(404).json({ error: 'La línea no existe' });
    }
    next();
}

router.get('/lineas', validarTipo, async (req, res) => {
    const tipo = req.query.tipo ?? null; // null = sin filtro
    const [lineas] = await pool.execute(
        `SELECT l.id_linea, l.codigo, l.nombre, l.tipo, o.nombre AS operador,
                (SELECT COUNT(*) FROM INCIDENCIA i
                 WHERE i.id_linea = l.id_linea AND i.estado = 'validada') AS incidencias
         FROM LINEA l
         JOIN OPERADOR o ON o.id_operador = l.id_operador
         WHERE ? IS NULL OR l.tipo = ?
         ORDER BY l.id_linea`,
        [tipo, tipo]
    );
    res.json(lineas);
});

router.get('/lineas/:id/paradas', validarLinea, async (req, res) => {
    const [paradas] = await pool.execute(
        `SELECT lp.sentido, lp.orden, p.id_parada, p.nombre, p.latitud, p.longitud
         FROM LINEA_PARADA lp
         JOIN PARADA p ON p.id_parada = lp.id_parada
         WHERE lp.id_linea = ?
         ORDER BY lp.sentido, lp.orden`,
        [req.params.id]
    );
    res.json(paradas);
});

// Solo las validadas: un reporte no se publica hasta que lo revisa un administrador
// shortcut: no caducan, añadir una fecha de fin a INCIDENCIA cuando se puedan cerrar
router.get('/lineas/:id/incidencias', validarLinea, async (req, res) => {
    const [incidencias] = await pool.execute(
        `SELECT id_incidencia, origen, tipo, descripcion, fecha_hora
         FROM INCIDENCIA
         WHERE id_linea = ? AND estado = 'validada'
         ORDER BY fecha_hora DESC, id_incidencia DESC`,
        [req.params.id]
    );
    res.json(incidencias);
});

router.post('/lineas/:id/incidencias', exigirSesion, validarLinea, async (req, res) => {
    const { tipo, descripcion = '' } = req.body ?? {};
    if (!TIPOS_INCIDENCIA.includes(tipo)) {
        return res.status(400).json({ error: `El tipo debe ser uno de: ${TIPOS_INCIDENCIA.join(', ')}` });
    }
    if (typeof descripcion !== 'string' || descripcion.length > MAX_DESCRIPCION) {
        return res.status(400).json({ error: `La descripción debe ser un texto de ${MAX_DESCRIPCION} caracteres como máximo` });
    }

    // La fecha va explícita en UTC: el valor por defecto usaría la zona horaria de MySQL
    const [resultado] = await pool.execute(
        `INSERT INTO INCIDENCIA (id_linea, id_usuario, origen, tipo, descripcion, fecha_hora)
         VALUES (?, ?, 'usuario', ?, ?, UTC_TIMESTAMP())`,
        [req.params.id, req.usuario.id_usuario, tipo, descripcion.trim() || null]
    );
    res.status(201).json({ id_incidencia: resultado.insertId, estado: 'pendiente' });
});

// El historial de quien ha iniciado sesión, en cualquier estado
router.get('/mis-incidencias', exigirSesion, async (req, res) => {
    const [incidencias] = await pool.execute(
        `SELECT i.id_incidencia, l.codigo AS codigo_linea, l.tipo AS tipo_linea, i.tipo, i.descripcion,
                i.fecha_hora, i.estado
         FROM INCIDENCIA i
         JOIN LINEA l ON l.id_linea = i.id_linea
         WHERE i.id_usuario = ?
         ORDER BY i.fecha_hora DESC, i.id_incidencia DESC`,
        [req.usuario.id_usuario]
    );
    res.json(incidencias);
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
    if (error.status >= 400 && error.status < 500) { // por ejemplo, una URL o un JSON mal escritos
        return res.status(error.status).json({ error: 'Petición incorrecta' });
    }
    console.error(error);
    res.status(500).json({ error: 'Error interno del servidor' });
});

module.exports = router;
