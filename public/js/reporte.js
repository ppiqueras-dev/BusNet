import { enviar } from './api.js';

const dialogo = document.querySelector('#reporte');
const formulario = document.querySelector('#reporte-formulario');
const enviado = document.querySelector('#reporte-enviado');
const error = document.querySelector('#reporte-error');
const botonEnviar = formulario.querySelector('[type="submit"]');
let lineaActual;

export function abrirReporte(linea) {
    lineaActual = linea;
    formulario.reset();
    formulario.hidden = false;
    enviado.hidden = true;
    error.textContent = '';
    document.querySelector('#reporte-titulo').textContent = `Incidencia en ${linea.codigo}`;
    dialogo.showModal();
}

for (const boton of dialogo.querySelectorAll('.cerrar')) {
    boton.addEventListener('click', () => dialogo.close());
}

formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    error.textContent = '';
    botonEnviar.disabled = true; // evita enviar dos veces el mismo reporte
    try {
        const { id_incidencia } = await enviar(
            `/lineas/${lineaActual.id_linea}/incidencias`, Object.fromEntries(new FormData(formulario))
        );
        document.querySelector('#reporte-resumen').textContent =
            `Tu reporte n.º ${id_incidencia} sobre ${lineaActual.codigo} está pendiente. Se publicará cuando lo valide un administrador. Puedes seguirlo en Incidencias.`;
        formulario.hidden = true;
        enviado.hidden = false;
        enviado.querySelector('h2').focus();
    } catch (fallo) {
        console.error(fallo);
        error.textContent = `No se ha podido enviar: ${fallo.message}. Lo que has escrito sigue aquí; inténtalo de nuevo.`;
    } finally {
        botonEnviar.disabled = false;
    }
});
