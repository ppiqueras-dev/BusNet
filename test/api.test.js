// Pruebas contra MySQL real, con sql/datos_prueba.sql cargado

// Zona distinta de UTC: en un equipo en UTC, las fechas saldrían bien aunque el pool no usara UTC
process.env.TZ = 'America/New_York';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');
const pool = require('../server/db');

const TIPOS = ['metro', 'bus', 'cercanías', 'tranvía'];
let servidor;
let url;

before(async () => {
    servidor = app.listen(0, '127.0.0.1'); // puerto 0 = uno libre cualquiera
    await new Promise((resolve) => servidor.once('listening', resolve));
    url = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
    servidor.close();
    await pool.end();
});

async function pedir(ruta) {
    const respuesta = await fetch(url + ruta);
    return { estado: respuesta.status, datos: await respuesta.json() };
}

function comprobarError(respuesta, estado) {
    assert.equal(respuesta.estado, estado);
    assert.deepEqual(Object.keys(respuesta.datos), ['error']);
    assert.equal(typeof respuesta.datos.error, 'string');
}

for (const recurso of ['lineas', 'vehiculos']) {
    test(`${recurso}: sin tipo devuelve los cuatro tipos`, async () => {
        const { estado, datos } = await pedir(`/api/${recurso}`);
        assert.equal(estado, 200);
        assert.deepEqual(new Set(datos.map((fila) => fila.tipo)), new Set(TIPOS));
    });

    for (const tipo of TIPOS) {
        test(`${recurso}: tipo=${tipo} devuelve solo los suyos`, async () => {
            const todos = (await pedir(`/api/${recurso}`)).datos;
            const { estado, datos } = await pedir(`/api/${recurso}?tipo=${encodeURIComponent(tipo)}`);
            assert.equal(estado, 200);
            assert.ok(datos.length > 0);
            assert.deepEqual(datos, todos.filter((fila) => fila.tipo === tipo));
        });
    }

    for (const consulta of ['tipo=avion', 'tipo=', 'tipo=metro&tipo=bus', 'tipo=METRO', 'tipo=cercanias']) {
        test(`${recurso}: ${consulta} da 400`, async () => {
            comprobarError(await pedir(`/api/${recurso}?${consulta}`), 400);
        });
    }
}

test('lineas: campos del contrato y tildes', async () => {
    const { datos } = await pedir('/api/lineas');
    assert.deepEqual(datos.find((linea) => linea.id_linea === 3), {
        id_linea: 3,
        codigo: 'FC1',
        nombre: 'Línea ficticia de cercanías',
        tipo: 'cercanías',
        operador: 'Trenes Ficticios'
    });
});

test('paradas: ordenadas por sentido y orden, con coordenadas numéricas', async () => {
    const { estado, datos } = await pedir('/api/lineas/1/paradas');
    assert.equal(estado, 200);
    assert.deepEqual(
        datos.map((parada) => [parada.sentido, parada.orden, parada.id_parada]),
        [[0, 1, 1], [0, 2, 2], [0, 3, 3], [1, 1, 3], [1, 2, 2], [1, 3, 1]]
    );
    assert.deepEqual(datos[0], {
        sentido: 0, orden: 1, id_parada: 1, nombre: 'Parada Ficticia Norte', latitud: 40.45, longitud: -3.69
    });
});

test('paradas: línea sin paradas da 200 con []', async () => {
    assert.deepEqual(await pedir('/api/lineas/4/paradas'), { estado: 200, datos: [] });
});

test('paradas: línea inexistente da 404', async () => {
    comprobarError(await pedir('/api/lineas/999999/paradas'), 404);
});

for (const id of ['abc', '1abc', '0', '-1', '1.5']) {
    test(`paradas: id ${id} da 400`, async () => {
        comprobarError(await pedir(`/api/lineas/${id}/paradas`), 400);
    });
}

test('vehiculos: campos del contrato, sentido, coordenadas numéricas y ocupación', async () => {
    const { datos } = await pedir('/api/vehiculos');
    const { ultima_actualizacion, ...desconocida } = datos.find((vehiculo) => vehiculo.id_vehiculo === 3);
    assert.ok(ultima_actualizacion);
    assert.deepEqual(desconocida, {
        id_vehiculo: 3, id_linea: 3, codigo_linea: 'FC1', tipo: 'cercanías', sentido: 0,
        latitud: 40.40525, longitud: -3.705125, ocupacion: null, estado: 'a tiempo', retraso_min: 0
    });
    assert.equal(datos.find((vehiculo) => vehiculo.id_vehiculo === 4).ocupacion, 0); // vacío no es desconocido
    assert.equal(datos.find((vehiculo) => vehiculo.id_vehiculo === 1).sentido, 1);
});

test('vehiculos: ultima_actualizacion es el DATETIME guardado, leído como UTC', async () => {
    const [filas] = await pool.query(
        `SELECT DATE_FORMAT(ultima_actualizacion, '%Y-%m-%dT%H:%i:%s.000Z') AS fecha
         FROM VEHICULO ORDER BY id_vehiculo`
    );
    const { datos } = await pedir('/api/vehiculos');
    assert.deepEqual(datos.map((vehiculo) => vehiculo.ultima_actualizacion), filas.map((fila) => fila.fecha));
});

test('una ruta de la API que no existe da 404 en JSON', async () => {
    comprobarError(await pedir('/api/no-existe'), 404);
});
