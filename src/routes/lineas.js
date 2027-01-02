const express = require('express');
const pool = require('../db');

const router = express.Router();

// GET /api/lineas -> todas las líneas con su operador
router.get('/', async (req, res) => {
  try {
    const [filas] = await pool.query(
      `SELECT l.id_linea, l.codigo, l.nombre, l.tipo, o.nombre AS operador
         FROM LINEA l
         JOIN OPERADOR o ON o.id_operador = l.id_operador
        ORDER BY l.tipo, l.codigo`
    );
    res.json(filas);
  } catch (err) {
    console.error('Error al leer las líneas:', err.message);
    res.status(500).json({ error: 'No se pudieron cargar las líneas' });
  }
});

module.exports = router;
