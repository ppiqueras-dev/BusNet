const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const COSTE = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }; // lento a propósito, contra la fuerza bruta

// Devuelve lo que le falta a la contraseña; una lista vacía significa que es válida
function requisitosQueFaltan(contrasena) {
    return [
        [contrasena.length >= 8, '8 caracteres'],
        [/\p{Lu}/u.test(contrasena), 'una mayúscula'],
        [/\p{Ll}/u.test(contrasena), 'una minúscula'],
        [/[0-9]/.test(contrasena), 'un número'],
        [/[^\p{L}\p{N}\s]/u.test(contrasena), 'un carácter especial']
    ].filter(([cumple]) => !cumple).map(([, requisito]) => requisito);
}

async function cifrar(contrasena) {
    const sal = crypto.randomBytes(16).toString('hex');
    const hash = await scrypt(contrasena, sal, 64, COSTE);
    return `${sal}:${hash.toString('hex')}`;
}

async function coincide(contrasena, guardada) {
    const [sal, hash] = guardada.split(':');
    const calculado = await scrypt(contrasena, sal, 64, COSTE);
    return crypto.timingSafeEqual(calculado, Buffer.from(hash, 'hex'));
}

module.exports = { requisitosQueFaltan, cifrar, coincide };
