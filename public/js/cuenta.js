import { pedir, enviar } from './api.js';

const $ = (selector) => document.querySelector(selector);
const dialogo = $('#cuenta');
const formularios = { entrar: $('#form-entrar'), registro: $('#form-registro') };
const TITULOS = { entrar: 'Entra en BusNet', registro: 'Crea tu cuenta' };

// Las mismas reglas que server/contrasenas.js, que es quien decide; aquí solo sirven de guía
const REGLAS = {
    largo: (c) => c.length >= 8,
    mayuscula: (c) => /\p{Lu}/u.test(c),
    minuscula: (c) => /\p{Ll}/u.test(c),
    numero: (c) => /[0-9]/.test(c),
    especial: (c) => /[^\p{L}\p{N}\s]/u.test(c)
};
const campoContrasena = $('#registro-contrasena');

let avisarCambio;

function cambiarUsuario(usuario) {
    $('#entrar').hidden = usuario !== null;
    $('#salir').hidden = usuario === null;
    $('#salir').title = usuario ? `Cerrar la sesión de ${usuario.nombre}` : '';
    avisarCambio(usuario);
}

function revisarContrasena() {
    let valida = true;
    for (const [regla, cumple] of Object.entries(REGLAS)) {
        const bien = cumple(campoContrasena.value);
        $(`[data-regla="${regla}"]`).classList.toggle('cumplida', bien);
        valida &&= bien;
    }
    campoContrasena.setCustomValidity(valida ? '' : 'La contraseña no cumple todos los requisitos');
}

// modo: 'entrar', 'registro' o null para enseñar solo un mensaje
function mostrar(modo, titulo, mensaje = '') {
    $('#cuenta-titulo').textContent = titulo;
    $('#cuenta-mensaje').textContent = mensaje;
    for (const [nombre, formulario] of Object.entries(formularios)) {
        formulario.hidden = nombre !== modo;
        formulario.querySelector('.error').textContent = '';
    }
    $('#cuenta-entendido').hidden = modo !== null;
    if (!dialogo.open) dialogo.showModal();
    (modo ? formularios[modo].querySelector('input') : $('#cuenta-titulo')).focus();
}

export function abrirCuenta(modo) {
    mostrar(modo, TITULOS[modo]);
}

function alEnviar(formulario, accion) {
    const boton = formulario.querySelector('[type="submit"]');
    const error = formulario.querySelector('.error');
    formulario.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        error.textContent = '';
        boton.disabled = true;
        try {
            await accion(Object.fromEntries(new FormData(formulario)));
        } catch (fallo) {
            console.error(fallo);
            error.textContent = `${fallo.message}.`;
        } finally {
            boton.disabled = false;
        }
    });
}

alEnviar(formularios.entrar, async (datos) => {
    const { usuario } = await enviar('/sesion', datos);
    dialogo.close();
    cambiarUsuario(usuario);
});

alEnviar(formularios.registro, async (datos) => {
    await enviar('/registro', datos);
    mostrar(null, 'Revisa tu correo',
        `Hemos enviado un mensaje a ${datos.email}. Abre el enlace antes de 24 horas para activar la cuenta. Si no lo ves, mira en el spam.`);
});

async function confirmarCorreo(token) {
    try {
        await enviar('/verificacion', { token });
        mostrar('entrar', 'Correo confirmado', 'Tu cuenta ya está activa. Entra con tu correo y tu contraseña.');
    } catch (fallo) {
        console.error(fallo);
        mostrar('entrar', 'No se ha confirmado el correo', `${fallo.message}.`);
    }
}

// El enlace del correo llega como /#verificar=token
function revisarEnlace() {
    const token = location.hash.match(/^#verificar=([0-9a-f]+)$/)?.[1];
    if (!token) return;
    history.replaceState(null, '', location.pathname); // quita el token de la barra de direcciones
    confirmarCorreo(token);
}

campoContrasena.addEventListener('input', revisarContrasena);
for (const boton of dialogo.querySelectorAll('.cerrar')) boton.addEventListener('click', () => dialogo.close());
for (const boton of dialogo.querySelectorAll('[data-modo]')) {
    boton.addEventListener('click', () => abrirCuenta(boton.dataset.modo));
}
// Al cerrar no se dejan contraseñas escritas
dialogo.addEventListener('close', () => {
    for (const formulario of Object.values(formularios)) formulario.reset();
    revisarContrasena();
});
$('#entrar').addEventListener('click', () => abrirCuenta('entrar'));
$('#salir').addEventListener('click', async () => {
    try {
        await pedir('/sesion', { method: 'DELETE' });
        cambiarUsuario(null);
    } catch (fallo) {
        console.error(fallo);
        mostrar(null, 'No se ha cerrado la sesión', 'Comprueba la conexión e inténtalo de nuevo.');
    }
});
window.addEventListener('hashchange', revisarEnlace);

export async function iniciarCuenta(alCambiar) {
    avisarCambio = alCambiar;
    revisarContrasena();
    let usuario = null;
    try {
        ({ usuario } = await pedir('/sesion'));
    } catch (fallo) {
        console.error(fallo); // sin respuesta se entra como visitante
    }
    cambiarUsuario(usuario);
    revisarEnlace();
}
