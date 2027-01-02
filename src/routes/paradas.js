const express = require('express');
const { getLlegadas } = require('../services/emtClient');

const router = express.Router();

// GET /api/paradas/:codigo/llegadas -> llegadas en tiempo real de una parada de la EMT.
// :codigo es el número de parada de la EMT (el que aparece en la marquesina).
router.get('/:codigo/llegadas', async (req, res) => {
  const { codigo } = req.params;

  if (!/^\d{1,6}$/.test(codigo)) {
    return res.status(400).json({ error: 'El código de parada debe ser numérico' });
  }

  try {
    res.json(await getLlegadas(codigo));
  } catch (err) {
    console.error(`Error al consultar la parada ${codigo}:`, err.message);
    res.status(502).json({ error: 'No se pudieron obtener las llegadas de la EMT' });
  }
});

module.exports = router;
