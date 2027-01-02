// Pide datos a la API y devuelve el JSON; si responde con un error, lanza su mensaje
export async function pedir(ruta, opciones) {
    const respuesta = await fetch(`/api${ruta}`, opciones);
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    return datos;
}

// Petición que envía un JSON
export function enviar(ruta, datos) {
    return pedir(ruta, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos)
    });
}

// Con textContent los datos se escriben como texto: nadie puede colar HTML
export function crear(etiqueta, clase = '', texto = '') {
    const elemento = document.createElement(etiqueta);
    elemento.className = clase;
    elemento.textContent = texto;
    return elemento;
}

export function fechaLegible(fecha) {
    return new Date(fecha).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
}
