const nodemailer = require('nodemailer');

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, CORREO_REMITENTE } = process.env;
const puerto = Number(SMTP_PORT) || 587;

const transporte = SMTP_HOST && nodemailer.createTransport({
    host: SMTP_HOST,
    port: puerto,
    secure: puerto === 465,
    requireTLS: Boolean(SMTP_USER) && puerto !== 465, // la contraseña nunca viaja sin cifrar
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined
});

async function enviar(para, asunto, texto) {
    if (!transporte) { // solo para desarrollo: sin SMTP_HOST en .env, el correo se lee en la consola
        console.log(`\n--- Correo SIN ENVIAR (falta SMTP_HOST en .env) ---\nPara: ${para}\nAsunto: ${asunto}\n\n${texto}\n---\n`);
        return;
    }
    await transporte.sendMail({ from: CORREO_REMITENTE || SMTP_USER, to: { name: '', address: para }, subject: asunto, text: texto });
}

module.exports = { enviar };
