import { pedir, crear, fechaLegible } from './api.js';
import { dibujarLinea, pintarVehiculos, resaltar, enfocarLinea, verTodo } from './mapa.js';
import { abrirReporte } from './reporte.js';
import { iniciarCuenta, abrirCuenta } from './cuenta.js';

const CADA_MS = 10000; // cada cuánto se piden las líneas y las posiciones

const $ = (selector) => document.querySelector(selector);
const lista = $('#lista');
const aviso = $('#aviso');
const filtros = document.querySelectorAll('#filtros button');
const pestanas = document.querySelectorAll('#pestanas button');

let lineas = [];
let vehiculos = [];
const paradas = new Map(); // id_linea -> sus paradas; no cambian, así que se piden una vez
let tipoActual = '';
let usuario = null; // quien ha iniciado sesión; null = visitante
let vistaActual = 'lineas';
let seleccionada = null; // id_linea abierta en el panel
let incidencias = null; // las de la línea abierta; null = todavía cargando

const vehiculosDe = (idLinea) => vehiculos.filter((v) => v.id_linea === idLinea);

function estadoDe(v) {
    return v.retraso_min > 0 ? `Retraso de ${v.retraso_min} min` : 'A tiempo';
}

function resumenDe(linea) {
    const suyos = vehiculosDe(linea.id_linea);
    if (suyos.length === 0) return 'Sin vehículos ahora';
    return estadoDe(suyos.reduce((peor, v) => (v.retraso_min > peor.retraso_min ? v : peor)));
}

function pintarLista() {
    // Al repintar se pierde el foco del teclado: se devuelve a la misma línea
    const enfocada = lista.contains(document.activeElement) ? document.activeElement.dataset.linea : null;
    const visibles = lineas.filter((l) => tipoActual === '' || l.tipo === tipoActual);

    lista.replaceChildren(...visibles.map((linea) => {
        const boton = crear('button', 'linea');
        boton.type = 'button';
        boton.dataset.linea = linea.id_linea;
        const placa = crear('span', 'placa', linea.codigo);
        placa.dataset.tipo = linea.tipo;
        const textos = crear('span', 'textos');
        textos.append(crear('span', 'nombre', linea.nombre), crear('span', 'estado', resumenDe(linea)));
        if (linea.incidencias > 0) {
            textos.append(crear('span', 'con-incidencias',
                linea.incidencias === 1 ? '1 incidencia activa' : `${linea.incidencias} incidencias activas`));
        }
        boton.append(placa, textos);
        boton.addEventListener('click', () => abrirLinea(linea.id_linea));
        const fila = document.createElement('li');
        fila.append(boton);
        return fila;
    }));
    if (visibles.length === 0) lista.append(crear('li', 'vacio', 'No hay líneas de este tipo.'));
    if (enfocada) lista.querySelector(`[data-linea="${enfocada}"]`)?.focus();
}

function pintarVehiculosDetalle() {
    const tarjetas = vehiculosDe(seleccionada).map((v) => {
        const tarjeta = crear('div', 'vehiculo');
        tarjeta.append(
            crear('strong', '', estadoDe(v)),
            crear('span', '', v.sentido === 0 ? 'Ida' : 'Vuelta'),
            crear('span', 'ocupacion', v.ocupacion === null ? 'Ocupación desconocida' : `Ocupación: ${v.ocupacion} %`)
        );
        if (v.ocupacion !== null) {
            const barra = crear('div', 'barra'); // adorno: el dato ya está escrito
            const relleno = crear('div');
            relleno.style.width = `${v.ocupacion}%`;
            barra.append(relleno);
            tarjeta.append(barra);
        }
        return tarjeta;
    });
    $('#detalle-vehiculos').replaceChildren(...(tarjetas.length
        ? tarjetas : [crear('p', 'vacio', 'Ahora mismo no circula ningún vehículo.')]));
}

function pintarIncidencias() {
    const zona = $('#detalle-incidencias');
    if (incidencias === null) return zona.replaceChildren(crear('p', 'vacio', 'Cargando…'));
    if (incidencias.length === 0) return zona.replaceChildren(crear('p', 'vacio', 'Sin incidencias confirmadas.'));
    zona.replaceChildren(...incidencias.map((i) => {
        const tarjeta = crear('article', 'incidencia');
        tarjeta.append(crear('strong', '', i.tipo));
        if (i.descripcion) tarjeta.append(crear('p', '', i.descripcion));
        tarjeta.append(crear('small', '', `${i.origen === 'operador' ? 'Aviso del operador' : 'Reporte de un usuario'}, ${fechaLegible(i.fecha_hora)}`));
        return tarjeta;
    }));
}

async function cargarIncidencias() {
    const idLinea = seleccionada;
    const recibidas = await pedir(`/lineas/${idLinea}/incidencias`);
    if (idLinea !== seleccionada) return; // se abrió otra línea mientras llegaba
    incidencias = recibidas;
    pintarIncidencias();
}

// La pestaña de líneas enseña la lista o, si hay una línea abierta, su detalle
function mostrarVista(vista) {
    vistaActual = vista;
    $('#vista-lineas').hidden = vista !== 'lineas' || seleccionada !== null;
    $('#vista-detalle').hidden = vista !== 'lineas' || seleccionada === null;
    $('#vista-incidencias').hidden = vista !== 'incidencias';
    $('#vista-beneficios').hidden = vista !== 'beneficios';
    for (const pestana of pestanas) {
        if (pestana.dataset.vista === vista) pestana.setAttribute('aria-current', 'page');
        else pestana.removeAttribute('aria-current');
    }
    $('#panel').scrollTop = 0;
}

async function cargarHistorial() {
    const zona = $('#historial');
    zona.replaceChildren(crear('p', 'vacio', 'Cargando…'));
    try {
        const reportes = await pedir('/mis-incidencias');
        if (reportes.length === 0) {
            zona.replaceChildren(crear('p', 'vacio', 'Aún no has reportado ninguna. Abre una línea y pulsa «Reportar incidencia».'));
            return;
        }
        zona.replaceChildren(...reportes.map((r) => {
            const tarjeta = crear('article', 'reporte');
            const placa = crear('span', 'placa', r.codigo_linea);
            placa.dataset.tipo = r.tipo_linea;
            const textos = crear('div', 'textos');
            textos.append(crear('strong', '', r.tipo));
            if (r.descripcion) textos.append(crear('p', '', r.descripcion));
            textos.append(crear('small', '', fechaLegible(r.fecha_hora)));
            const estado = crear('span', 'estado-reporte', r.estado);
            estado.dataset.estado = r.estado;
            tarjeta.append(placa, textos, estado);
            return tarjeta;
        }));
    } catch (error) {
        console.error(error);
        zona.replaceChildren(crear('p', 'vacio', `No se ha podido cargar tu historial: ${error.message}.`));
    }
}

function alCambiarUsuario(nuevo) {
    usuario = nuevo;
    $('#pestanas').hidden = usuario === null;
    $('#abrir-reporte').textContent = usuario ? 'Reportar incidencia' : 'Entra para reportar una incidencia';
    $('#historial').replaceChildren();
    if (usuario === null) mostrarVista('lineas');
}

function abrirLinea(idLinea) {
    const linea = lineas.find((l) => l.id_linea === idLinea);
    seleccionada = idLinea;
    incidencias = null;

    $('#detalle-placa').textContent = linea.codigo;
    $('#detalle-placa').dataset.tipo = linea.tipo;
    $('#detalle-nombre').textContent = linea.nombre;
    $('#detalle-operador').textContent = linea.operador;
    const recorrido = paradas.get(idLinea).filter((p) => p.sentido === 0);
    $('#detalle-paradas').dataset.tipo = linea.tipo;
    $('#detalle-paradas').replaceChildren(...(recorrido.length
        ? recorrido.map((p) => crear('li', '', p.nombre))
        : [crear('li', 'vacio', 'Recorrido no disponible.')]));
    pintarVehiculosDetalle();
    pintarIncidencias();

    mostrarVista('lineas');
    $('#detalle-nombre').focus();
    resaltar(tipoActual, seleccionada);
    enfocarLinea(idLinea, paradas.get(idLinea));
    cargarIncidencias().catch(avisarFallo);
}

function cerrarLinea() {
    const anterior = seleccionada;
    seleccionada = null;
    mostrarVista('lineas');
    pintarLista();
    lista.querySelector(`[data-linea="${anterior}"]`)?.focus();
    resaltar(tipoActual, null);
    verTodo();
}

function avisarFallo(error) {
    console.error(error);
    aviso.textContent = 'No se han podido actualizar los datos. Volvemos a intentarlo en unos segundos.';
}

async function actualizar() {
    try {
        const primeraVez = lineas.length === 0;
        const [lineasNuevas, vehiculosNuevos] = await Promise.all([pedir('/lineas'), pedir('/vehiculos')]);

        // shortcut: una petición por línea nueva, pedirlas todas juntas cuando haya muchas líneas
        await Promise.all(lineasNuevas.filter((l) => !paradas.has(l.id_linea)).map(async (linea) => {
            const suyas = await pedir(`/lineas/${linea.id_linea}/paradas`);
            dibujarLinea(linea, suyas, abrirLinea);
            paradas.set(linea.id_linea, suyas);
        }));

        lineas = lineasNuevas;
        vehiculos = vehiculosNuevos;
        pintarVehiculos(vehiculos, abrirLinea);
        resaltar(tipoActual, seleccionada);
        pintarLista();
        if (primeraVez) verTodo();
        if (seleccionada !== null) {
            pintarVehiculosDetalle();
            await cargarIncidencias();
        }
        aviso.textContent = '';
    } catch (error) {
        avisarFallo(error);
    } finally {
        setTimeout(actualizar, CADA_MS); // se programa al terminar, para no acumular peticiones
    }
}

for (const boton of filtros) {
    boton.addEventListener('click', () => {
        tipoActual = boton.dataset.tipo;
        for (const otro of filtros) otro.setAttribute('aria-pressed', otro === boton);
        pintarLista();
        resaltar(tipoActual, null);
    });
}
$('#volver').addEventListener('click', cerrarLinea);
$('#abrir-reporte').addEventListener('click', () => {
    if (usuario) abrirReporte(lineas.find((l) => l.id_linea === seleccionada));
    else abrirCuenta('entrar');
});
for (const pestana of pestanas) {
    pestana.addEventListener('click', () => {
        const { vista } = pestana.dataset;
        // Pulsar «Líneas» con una línea abierta vuelve a la lista
        if (vista === 'lineas' && vistaActual === 'lineas' && seleccionada !== null) return cerrarLinea();
        mostrarVista(vista);
        if (vista === 'incidencias') cargarHistorial();
    });
}

iniciarCuenta(alCambiarUsuario);

actualizar();
