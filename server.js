require('dotenv').config();

const path = require('path');
const express = require('express');

const lineasRouter = require('./src/routes/lineas');
const paradasRouter = require('./src/routes/paradas');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Archivos del navegador (HTML, CSS, JS)
app.use(express.static(path.join(__dirname, 'public')));

// API
app.use('/api/lineas', lineasRouter);
app.use('/api/paradas', paradasRouter);

// Cualquier otra ruta de la API que no exista
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

app.listen(PORT, () => {
  console.log(`BusNet escuchando en http://localhost:${PORT}`);
});
