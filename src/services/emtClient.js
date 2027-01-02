// Cliente de la API EMT MobilityLabs.
// Las credenciales se leen del archivo .env y nunca llegan al navegador.
// Rutas y campos: compruébalos con la documentación Swagger de MobilityLabs.

const BASE_URL = 'https://openapi.emtmadrid.es';
const TOKEN_VIGENCIA_MS = 60 * 60 * 1000; // renovar el token cada hora
const CACHE_LLEGADAS_MS = 20 * 1000;      // no repetir la misma consulta en 20 s

let token = null;
let tokenCaduca = 0;
const cache = new Map(); // codigo de parada -> { datos, hora }

async function login() {
  if (token && Date.now() < tokenCaduca) return token;

  if (!process.env.EMT_EMAIL || !process.env.EMT_PASSWORD) {
    throw new Error('Faltan EMT_EMAIL o EMT_PASSWORD en el archivo .env');
  }

  const res = await fetch(`${BASE_URL}/v1/mobilitylabs/user/login/`, {
    headers: {
      email: process.env.EMT_EMAIL,
      password: process.env.EMT_PASSWORD
    }
  });
  const json = await res.json();
  const nuevoToken = json.data?.[0]?.accessToken;

  if (!nuevoToken) {
    throw new Error(`Login en la EMT fallido: ${json.description || res.status}`);
  }

  token = nuevoToken;
  tokenCaduca = Date.now() + TOKEN_VIGENCIA_MS;
  return token;
}

async function getLlegadas(codigoParada) {
  const enCache = cache.get(codigoParada);
  if (enCache && Date.now() - enCache.hora < CACHE_LLEGADAS_MS) {
    return enCache.datos;
  }

  const accessToken = await login();
  const hoy = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  const res = await fetch(
    `${BASE_URL}/v2/transport/busemtmad/stops/${codigoParada}/arrives/`,
    {
      method: 'POST',
      headers: { accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cultureInfo: 'ES',
        Text_StopRequired_YN: 'Y',
        Text_EstimationsRequired_YN: 'Y',
        Text_IncidencesRequired_YN: 'N',
        DateTime_Referenced_Incidencies_YYYYMMDD: hoy
      })
    }
  );

  // Si el token ha caducado antes de tiempo, se fuerza un nuevo login en la próxima llamada
  if (res.status === 401 || res.status === 403) {
    token = null;
    throw new Error('Token de la EMT no válido');
  }

  const json = await res.json();
  const llegadas = (json.data?.[0]?.Arrive || []).map((a) => ({
    linea: a.line,
    destino: a.destination,
    segundos: a.estimateArrive,
    minutos: Math.max(0, Math.round(a.estimateArrive / 60)),
    distanciaMetros: a.DistanceBus
  }));

  cache.set(codigoParada, { datos: llegadas, hora: Date.now() });
  return llegadas;
}

module.exports = { getLlegadas };
