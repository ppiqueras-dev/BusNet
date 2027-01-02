const crypto = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const pool = require('./db');
const correo = require('./correo');
const { requisitosQueFaltan, cifrar, coincide } = require('./contrasenas');

const router = express.Router();

const URL_WEB = process.env.URL_WEB || `http://localhost:${process.env.PORT || 3000}`;
const DIAS_SESION = 7;
const CORREOS_POR_HORA = 3; // a una misma dirección
const OPCIONES_COOKIE = { httpOnly: true, sameSite: 'lax', secure: URL_WEB.startsWith('https:') };

// Frena a quien prueba contraseñas o pide correos sin parar desde un mismo equipo
const limitarIntentos = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 50,
    handler: (req, res) => res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos' })
});

// De los tokens solo se guarda su huella: quien lea la base de datos no podrá usarlos
const nuevoToken = () => crypto.randomBytes(32).toString('hex');
const huella = (token) => crypto.createHash('sha256').update(token).digest('hex');
const tokenDe = (req) => req.headers.cookie?.match(/(?:^|;\s*)sesion=([0-9a-f]{64})(?:;|$)/)?.[1];

async function usuarioDe(req) {
    const token = tokenDe(req);
    if (!token) return null;
    const [[usuario]] = await pool.execute(
        `SELECT u.id_usuario, u.nombre, u.email
         FROM SESION s
         JOIN USUARIO u ON u.id_usuario = s.id_usuario
         WHERE s.token_hash = ? AND s.caduca > UTC_TIMESTAMP() AND u.bloqueado = FALSE`,
        [huella(token)]
    );
    return usuario ?? null;
}

async function exigirSesion(req, res, next) {
    req.usuario = await usuarioDe(req);
    if (!req.usuario) return res.status(401).json({ error: 'Tienes que iniciar sesión' });
    next();
}

function fechaPasada(texto) {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(texto)) return false;
    const fecha = new Date(`${texto}T00:00:00Z`);
    // Al volver a escribirla se descartan días que no existen, como el 31 de febrero
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(texto)
        && texto >= '1900-01-01' && fecha < new Date();
}

function errorDeRegistro({ nombre, email, contrasena, fecha_nacimiento }) {
    if ([nombre, email, contrasena, fecha_nacimiento].some((campo) => typeof campo !== 'string')) {
        return 'Faltan datos del registro';
    }
    if (nombre.trim() === '' || nombre.trim().length > 100) return 'El nombre no puede estar vacío ni pasar de 100 caracteres';
    if (email.length > 254 || !/^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/.test(email.trim())) {
        return 'El correo no es válido';
    }
    if (!fechaPasada(fecha_nacimiento)) return 'La fecha de nacimiento no es válida';
    if (contrasena.length > 128) return 'La contraseña no puede pasar de 128 caracteres';
    const faltan = requisitosQueFaltan(contrasena);
    return faltan.length ? `A la contraseña le falta: ${faltan.join(', ')}` : null;
}

// La cuenta no se crea aquí, sino al confirmar el correo. La respuesta es la misma tenga o no
// cuenta esa dirección, para que nadie pueda averiguar quién está registrado
router.post('/registro', limitarIntentos, async (req, res) => {
    const datos = req.body ?? {};
    const error = errorDeRegistro(datos);
    if (error) return res.status(400).json({ error });
    const email = datos.email.trim().toLowerCase();

    await pool.execute('DELETE FROM REGISTRO_PENDIENTE WHERE caduca <= UTC_TIMESTAMP()');
    const [[{ recientes }]] = await pool.execute(
        `SELECT COUNT(*) AS recientes FROM REGISTRO_PENDIENTE
         WHERE email = ? AND caduca > UTC_TIMESTAMP() + INTERVAL 23 HOUR`,
        [email]
    );
    if (recientes >= CORREOS_POR_HORA) {
        return res.status(429).json({ error: 'Ya hemos enviado varios correos a esa dirección. Revisa el spam o espera una hora' });
    }

    const token = nuevoToken();
    await pool.execute(
        `INSERT INTO REGISTRO_PENDIENTE (token_hash, nombre, email, contrasena_hash, fecha_nacimiento, caduca)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP() + INTERVAL 1 DAY)`,
        [huella(token), datos.nombre.trim(), email, await cifrar(datos.contrasena), datos.fecha_nacimiento]
    );
    const [cuentas] = await pool.execute('SELECT id_usuario FROM USUARIO WHERE email = ?', [email]);
    try {
        if (cuentas.length > 0) {
            await correo.enviar(email, 'Ya tienes una cuenta en BusNet',
                `Alguien ha intentado registrarse con este correo, pero ya tienes una cuenta.\n\nSi has sido tú, inicia sesión en ${URL_WEB}\nSi no, ignora este mensaje: tu cuenta no ha cambiado.`);
        } else {
            // El token va detrás de # para que no llegue a los registros de ningún servidor
            await correo.enviar(email, 'Confirma tu correo en BusNet',
                `Para activar tu cuenta de BusNet, abre este enlace antes de 24 horas:\n\n${URL_WEB}/#verificar=${token}\n\nSi no te has registrado, ignora este mensaje y no se creará ninguna cuenta.`);
        }
    } catch (fallo) {
        console.error(fallo);
        await pool.execute('DELETE FROM REGISTRO_PENDIENTE WHERE token_hash = ?', [huella(token)]);
        return res.status(502).json({ error: 'No hemos podido enviar el correo de verificación. Inténtalo más tarde' });
    }
    res.status(202).json({ mensaje: 'Revisa tu correo para confirmar la cuenta' });
});

router.post('/verificacion', limitarIntentos, async (req, res) => {
    const { token } = req.body ?? {};
    if (typeof token !== 'string') return res.status(400).json({ error: 'Falta el código de verificación' });
    try {
        const [resultado] = await pool.execute(
            `INSERT INTO USUARIO (nombre, email, contrasena_hash, fecha_nacimiento, fecha_registro)
             SELECT nombre, email, contrasena_hash, fecha_nacimiento, UTC_TIMESTAMP()
             FROM REGISTRO_PENDIENTE
             WHERE token_hash = ? AND caduca > UTC_TIMESTAMP()`,
            [huella(token)]
        );
        if (resultado.affectedRows === 0) {
            return res.status(400).json({ error: 'El enlace no es válido o ha caducado. Si aún no tienes cuenta, regístrate otra vez' });
        }
    } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
        return res.status(409).json({ error: 'Ese correo ya estaba confirmado. Inicia sesión' });
    }
    res.status(201).json({ mensaje: 'Correo confirmado' });
});

// Se compara también cuando el correo no existe, para que tarde lo mismo y no lo delate
const HASH_DE_RELLENO = cifrar(nuevoToken());

router.post('/sesion', limitarIntentos, async (req, res) => {
    const { email, contrasena } = req.body ?? {};
    if (typeof email !== 'string' || typeof contrasena !== 'string' || contrasena.length > 128) {
        return res.status(400).json({ error: 'Escribe tu correo y tu contraseña' });
    }
    const [[usuario]] = await pool.execute(
        'SELECT id_usuario, nombre, email, contrasena_hash, bloqueado FROM USUARIO WHERE email = ?',
        [email.trim().toLowerCase()]
    );
    const correcta = await coincide(contrasena, usuario?.contrasena_hash ?? await HASH_DE_RELLENO);
    if (!usuario || !correcta) {
        return res.status(401).json({ error: 'Correo o contraseña incorrectos. Si acabas de registrarte, confirma antes tu correo' });
    }
    if (usuario.bloqueado) return res.status(403).json({ error: 'Tu cuenta está bloqueada' });

    const token = nuevoToken();
    await pool.execute('DELETE FROM SESION WHERE caduca <= UTC_TIMESTAMP()');
    await pool.execute(
        `INSERT INTO SESION (token_hash, id_usuario, caduca)
         VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ${DIAS_SESION} DAY)`,
        [huella(token), usuario.id_usuario]
    );
    res.cookie('sesion', token, { ...OPCIONES_COOKIE, maxAge: DIAS_SESION * 24 * 60 * 60 * 1000 });
    res.status(201).json({ usuario: { nombre: usuario.nombre, email: usuario.email } });
});

// Quién ha entrado; null si es un visitante
router.get('/sesion', async (req, res) => {
    const usuario = await usuarioDe(req);
    res.json({ usuario: usuario && { nombre: usuario.nombre, email: usuario.email } });
});

router.delete('/sesion', async (req, res) => {
    const token = tokenDe(req);
    if (token) await pool.execute('DELETE FROM SESION WHERE token_hash = ?', [huella(token)]);
    res.clearCookie('sesion', OPCIONES_COOKIE);
    res.json({ usuario: null });
});

module.exports = { router, exigirSesion };
