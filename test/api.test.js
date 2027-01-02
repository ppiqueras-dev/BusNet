// Pruebas contra MySQL real, con sql/datos_prueba.sql cargado

// Zona distinta de UTC: en un equipo en UTC, las fechas saldrían bien aunque el pool no usara UTC
process.env.TZ = 'America/New_York';

const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const app = require('../server');
const pool = require('../server/db');
const correo = require('../server/correo');
const { cifrar } = require('../server/contrasenas');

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

async function pedir(ruta, opciones) {
    const respuesta = await fetch(url + ruta, opciones);
    const galleta = respuesta.headers.get('set-cookie')?.split(';')[0];
    return { estado: respuesta.status, datos: await respuesta.json(), ...(galleta && { galleta }) };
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
        operador: 'Trenes Ficticios',
        incidencias: 0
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
        latitud: 40.4025, longitud: -3.720125, ocupacion: null, estado: 'a tiempo', retraso_min: 0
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

const CUENTA = { nombre: 'Ana', email: 'ana@busnet.invalid', contrasena: 'Segura-123', fecha_nacimiento: '2000-02-29' };

function enviar(ruta, cuerpo, galleta = '', method = 'POST') {
    return pedir(ruta, {
        method,
        headers: { 'Content-Type': 'application/json', Cookie: galleta },
        body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)
    });
}
const reportar = (linea, cuerpo, galleta) => enviar(`/api/lineas/${linea}/incidencias`, cuerpo, galleta);

// Ejecuta las consultas en una transacción que se deshace y guarda los correos en vez de enviarlos
let correos;
async function sinDejarRastro(prueba) {
    correos = [];
    const conexion = await pool.getConnection();
    await conexion.beginTransaction();
    const execute = mock.method(pool, 'execute', (...args) => conexion.execute(...args));
    const envio = mock.method(correo, 'enviar', async (para, asunto, texto) => { correos.push({ para, asunto, texto }); });
    try {
        await prueba(conexion);
    } finally {
        execute.mock.restore();
        envio.mock.restore();
        await conexion.rollback();
        conexion.release();
    }
}

const huella = (token) => crypto.createHash('sha256').update(token).digest('hex');
const tokenDelCorreo = () => correos.at(-1).texto.match(/#verificar=([0-9a-f]{64})/)[1];

// Recorre el registro completo y devuelve la cookie de la sesión
async function crearCuenta(cambios = {}) {
    const cuenta = { ...CUENTA, ...cambios };
    assert.equal((await enviar('/api/registro', cuenta)).estado, 202);
    assert.equal((await enviar('/api/verificacion', { token: tokenDelCorreo() })).estado, 201);
    const { estado, galleta } = await enviar('/api/sesion', cuenta);
    assert.equal(estado, 201);
    return galleta;
}

test('incidencias: se publican las validadas', async () => {
    const { estado, datos } = await pedir('/api/lineas/2/incidencias');
    assert.equal(estado, 200);
    assert.deepEqual(datos.map((i) => [i.origen, i.tipo]), [['operador', 'retraso']]);
});

test('incidencias: un reporte se guarda pendiente, en UTC, y no se publica', async () => {
    await sinDejarRastro(async (conexion) => {
        const galleta = await crearCuenta();
        const { estado, datos } = await reportar(1, { tipo: 'avería', descripcion: "  Puerta rota'); -- ñ  " }, galleta);
        assert.equal(estado, 201);
        assert.equal(datos.estado, 'pendiente');

        const [[fila]] = await conexion.execute(
            'SELECT id_linea, id_usuario, origen, tipo, descripcion, estado, fecha_hora FROM INCIDENCIA WHERE id_incidencia = ?',
            [datos.id_incidencia]
        );
        const { fecha_hora, id_usuario, ...resto } = fila;
        assert.ok(id_usuario);
        assert.deepEqual({ ...resto }, {
            id_linea: 1, origen: 'usuario', tipo: 'avería',
            descripcion: "Puerta rota'); -- ñ", estado: 'pendiente'
        });
        assert.ok(Math.abs(Date.now() - fecha_hora) < 60000);
        assert.deepEqual((await pedir('/api/lineas/1/incidencias')).datos, []);

        // El historial es solo de su autor
        const historial = (await pedir('/api/mis-incidencias', { headers: { Cookie: galleta } })).datos;
        assert.deepEqual(historial.map((i) => [i.id_incidencia, i.codigo_linea, i.estado]), [[datos.id_incidencia, 'FM1', 'pendiente']]);
        const otra = await crearCuenta({ email: 'otra@busnet.invalid' });
        assert.deepEqual((await pedir('/api/mis-incidencias', { headers: { Cookie: otra } })).datos, []);
    });
});

test('incidencias: un visitante no puede reportar ni ver un historial', async () => {
    comprobarError(await reportar(1, { tipo: 'otro' }), 401);
    comprobarError(await reportar(1, { tipo: 'otro' }, `sesion=${'a'.repeat(64)}`), 401);
    comprobarError(await pedir('/api/mis-incidencias'), 401);
});

test('registro: no se puede entrar hasta confirmar el correo, y el enlace sirve una vez', async () => {
    await sinDejarRastro(async (conexion) => {
        assert.equal((await enviar('/api/registro', { ...CUENTA, email: ' Ana@BusNet.invalid ', rol: 'administrador' })).estado, 202);
        assert.equal(correos[0].para, CUENTA.email);
        comprobarError(await enviar('/api/sesion', CUENTA), 401);

        const token = tokenDelCorreo();
        comprobarError(await enviar('/api/verificacion', { token: 'a'.repeat(64) }), 400);
        assert.equal((await enviar('/api/verificacion', { token })).estado, 201);
        comprobarError(await enviar('/api/verificacion', { token }), 409);

        const [[fila]] = await conexion.execute('SELECT rol, contrasena_hash FROM USUARIO WHERE email = ?', [CUENTA.email]);
        assert.equal(fila.rol, 'usuario');
        assert.ok(!fila.contrasena_hash.includes(CUENTA.contrasena));

        comprobarError(await enviar('/api/sesion', { ...CUENTA, contrasena: 'Segura-124' }), 401);
        const { galleta } = await enviar('/api/sesion', CUENTA);
        const sesion = () => pedir('/api/sesion', { headers: { Cookie: galleta } });
        assert.deepEqual((await sesion()).datos.usuario, { nombre: 'Ana', email: CUENTA.email });

        // Repetir el correo no revela que existe ni cambia la cuenta; repetir el nombre está permitido
        assert.equal((await enviar('/api/registro', CUENTA)).estado, 202);
        assert.match(correos.at(-1).asunto, /Ya tienes una cuenta/);
        assert.doesNotMatch(correos.at(-1).texto, /verificar=/);
        await crearCuenta({ email: 'otra-ana@busnet.invalid' });

        // Cerrar la sesión la invalida también en el servidor

        const cerrar = await crearCuenta({ email: 'tercera@busnet.invalid' });
        await pedir('/api/sesion', { method: 'DELETE', headers: { Cookie: cerrar } });
        comprobarError(await pedir('/api/mis-incidencias', { headers: { Cookie: cerrar } }), 401);
    });
});

test('registro: un enlace caducado no sirve', async () => {
    await sinDejarRastro(async (conexion) => {
        const token = 'b'.repeat(64);
        await conexion.execute(
            `INSERT INTO REGISTRO_PENDIENTE VALUES (?, 'Ana', ?, 'x', '2000-01-01', UTC_TIMESTAMP() - INTERVAL 1 MINUTE)`,
            [huella(token), CUENTA.email]
        );
        comprobarError(await enviar('/api/verificacion', { token }), 400);
    });
});

test('registro: como mucho 3 correos por hora a la misma dirección, y si falla el envío se avisa', async () => {
    await sinDejarRastro(async () => {
        correo.enviar.mock.mockImplementationOnce(async () => { throw new Error('SMTP caído (simulado)'); });
        const consola = mock.method(console, 'error', () => {});
        comprobarError(await enviar('/api/registro', CUENTA), 502);
        consola.mock.restore();
        for (let i = 0; i < 3; i++) assert.equal((await enviar('/api/registro', CUENTA)).estado, 202);
        comprobarError(await enviar('/api/registro', CUENTA), 429);
        assert.equal(correos.length, 3);
    });
});

for (const [caso, cambios] of [
    ['nombre en blanco', { nombre: '   ' }],
    ['correo mal escrito', { email: 'ana@' }],
    ['dos correos', { email: 'ana@busnet.invalid,otra@busnet.invalid' }],
    ['contraseña corta', { contrasena: 'Aa-4567' }],
    ['contraseña sin mayúscula', { contrasena: 'segura-123' }],
    ['contraseña sin minúscula', { contrasena: 'SEGURA-123' }],
    ['contraseña sin número', { contrasena: 'Segura-abc' }],
    ['contraseña sin carácter especial', { contrasena: 'Segura1234' }],
    ['fecha que no existe', { fecha_nacimiento: '2001-02-29' }],
    ['fecha futura', { fecha_nacimiento: '2999-01-01' }],
    ['campo que no es texto', { nombre: 5 }]
]) {
    test(`registro: ${caso} da 400`, async () => {
        comprobarError(await enviar('/api/registro', { ...CUENTA, ...cambios }), 400);
    });
}

test('incidencias: los reportes incorrectos dan error', async () => {
    await sinDejarRastro(async () => {
        const galleta = await crearCuenta(); // una para todos, por el límite de intentos
        for (const [linea, cuerpo, estado] of [
            [1, { tipo: 'robo' }, 400],
            [1, {}, 400],
            [1, { tipo: 'otro', descripcion: 5 }, 400],
            [1, { tipo: 'otro', descripcion: 'a'.repeat(501) }, 400],
            [1, '{', 400],
            [999999, { tipo: 'otro' }, 404]
        ]) {
            comprobarError(await reportar(linea, cuerpo, galleta), estado);
        }
    });
});

test('sesion: una cuenta bloqueada no puede entrar ni seguir dentro', async () => {
    await sinDejarRastro(async (conexion) => {
        const token = 'c'.repeat(64);
        const [{ insertId }] = await conexion.execute(
            'INSERT INTO USUARIO (nombre, email, contrasena_hash, fecha_nacimiento, bloqueado) VALUES (?, ?, ?, ?, TRUE)',
            [CUENTA.nombre, CUENTA.email, await cifrar(CUENTA.contrasena), CUENTA.fecha_nacimiento]
        );
        await conexion.execute('INSERT INTO SESION VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 1 DAY)', [huella(token), insertId]);
        comprobarError(await enviar('/api/sesion', CUENTA), 403);
        comprobarError(await pedir('/api/mis-incidencias', { headers: { Cookie: `sesion=${token}` } }), 401);
    });
});

test('una ruta de la API que no existe da 404 en JSON', async () => {
    comprobarError(await pedir('/api/no-existe'), 404);
});
