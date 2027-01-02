import { LeafletMap, TileLayer, Marker, DivIcon, Polyline, CircleMarker, LayerGroup, ZoomControl } from 'leaflet';
import { crear } from './api.js';

const estilo = getComputedStyle(document.documentElement);
const color = (nombre) => estilo.getPropertyValue(`--${nombre}`).trim();
export const COLORES = { metro: color('rojo'), bus: color('naranja'), 'cercanías': color('marron'), 'tranvía': color('tinta') };

const sinAnimacion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esMovil = matchMedia('(max-width: 50rem)');
const panel = document.querySelector('#panel');

const map = new LeafletMap('map', { zoomControl: false });
new ZoomControl({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);
new TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);
map.setView([40.42, -3.70], 12); // Madrid

const trazados = new Map(); // id_linea -> { linea, puntos, borde, trazo }
const marcadores = new Map(); // id_vehiculo -> { idLinea, marcador, placa }
const paradasVisibles = new LayerGroup().addTo(map);

// Encaja los puntos en la parte del mapa que el panel no tapa
function encuadrar(puntos) {
    if (puntos.length === 0) return;
    const caja = panel.getBoundingClientRect();
    map.fitBounds(puntos, {
        paddingTopLeft: esMovil.matches ? [40, 40] : [caja.right + 40, 60],
        paddingBottomRight: esMovil.matches ? [40, innerHeight - caja.top + 30] : [60, 60],
        maxZoom: 14,
        animate: !sinAnimacion
    });
}

export function dibujarLinea(linea, paradas, alPulsar) {
    const puntos = paradas.filter((p) => p.sentido === 0).map((p) => [p.latitud, p.longitud]);
    // El borde blanco, más ancho, separa el trazo del mapa y facilita acertar al pulsar
    const borde = new Polyline(puntos, { color: 'white', weight: 14 });
    const trazo = new Polyline(puntos, { color: COLORES[linea.tipo], weight: 7 });
    for (const capa of [borde, trazo]) capa.on('click', () => alPulsar(linea.id_linea));
    trazados.set(linea.id_linea, { linea, puntos, borde, trazo });
}

export function pintarVehiculos(vehiculos, alPulsar) {
    const recibidos = new Set(vehiculos.map((v) => v.id_vehiculo));
    for (const [id, { marcador }] of marcadores) {
        if (recibidos.has(id)) continue;
        marcador.remove();
        marcadores.delete(id);
    }
    for (const v of vehiculos) {
        const posicion = [v.latitud, v.longitud];
        if (!marcadores.has(v.id_vehiculo)) {
            const placa = crear('span', 'placa placa-mapa');
            placa.dataset.tipo = v.tipo;
            const marcador = new Marker(posicion, {
                icon: new DivIcon({ html: placa, className: '', iconSize: [0, 0] })
            }).on('click', () => alPulsar(v.id_linea));
            marcadores.set(v.id_vehiculo, { idLinea: v.id_linea, marcador, placa });
        }
        const { marcador, placa } = marcadores.get(v.id_vehiculo);
        marcador.setLatLng(posicion);
        placa.textContent = v.retraso_min > 0 ? `${v.codigo_linea} +${v.retraso_min} min` : v.codigo_linea;
    }
}

// Muestra las líneas del tipo filtrado y atenúa las que no están seleccionadas
export function resaltar(tipo, seleccionada) {
    const visible = (idLinea) => {
        const { linea } = trazados.get(idLinea) ?? {};
        return linea && (idLinea === seleccionada || tipo === '' || linea.tipo === tipo);
    };
    for (const [id, { borde, trazo }] of trazados) {
        const atenuada = seleccionada !== null && id !== seleccionada;
        for (const capa of [borde, trazo]) {
            if (visible(id)) capa.addTo(map); else capa.remove();
            capa.setStyle({ opacity: atenuada ? 0.25 : 1 });
        }
    }
    const elegida = trazados.get(seleccionada);
    if (elegida) {
        elegida.borde.bringToFront();
        elegida.trazo.bringToFront();
    }
    for (const { idLinea, marcador } of marcadores.values()) {
        if (visible(idLinea)) marcador.addTo(map); else marcador.remove();
        marcador.setOpacity(seleccionada !== null && idLinea !== seleccionada ? 0.35 : 1);
    }
}

export function enfocarLinea(idLinea, paradas) {
    const { linea } = trazados.get(idLinea);
    paradasVisibles.clearLayers();
    for (const p of paradas.filter((parada) => parada.sentido === 0)) {
        new CircleMarker([p.latitud, p.longitud], {
            radius: 8, weight: 4, color: COLORES[linea.tipo], fillColor: 'white', fillOpacity: 1
        }).bindTooltip(crear('span', '', p.nombre), { direction: 'top', offset: [0, -8] }).addTo(paradasVisibles);
    }
    const vehiculos = [...marcadores.values()].filter((m) => m.idLinea === idLinea);
    encuadrar([...trazados.get(idLinea).puntos, ...vehiculos.map((m) => m.marcador.getLatLng())]);
}

export function verTodo() {
    paradasVisibles.clearLayers();
    encuadrar([...trazados.values()].flatMap((t) => t.puntos));
}
