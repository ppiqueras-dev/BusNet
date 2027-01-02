// Lógica del navegador: pide los datos a nuestra API (nunca directamente a la EMT)

const tablaLineas = document.getElementById('tabla-lineas');
const formParada = document.getElementById('form-parada');
const inputParada = document.getElementById('codigo-parada');
const estadoLlegadas = document.getElementById('estado-llegadas');
const listaLlegadas = document.getElementById('lista-llegadas');

const REFRESCO_MS = 25 * 1000;
let temporizador = null;

function celda(texto) {
    const td = document.createElement('td');
    td.textContent = texto ?? '';
    return td;
}

async function cargarLineas() {
    try {
        const res = await fetch('/api/lineas');
        if (!res.ok) throw new Error(res.status);
        const lineas = await res.json();

        tablaLineas.innerHTML = '';
        if (lineas.length === 0) {
            const tr = document.createElement('tr');
            const td = celda('No hay líneas en la base de datos.');
            td.colSpan = 4;
            tr.appendChild(td);
            tablaLineas.appendChild(tr);
            return;
        }

        for (const l of lineas) {
            const tr = document.createElement('tr');
            tr.append(celda(l.codigo), celda(l.nombre), celda(l.tipo), celda(l.operador));
            tablaLineas.appendChild(tr);
        }
    } catch (err) {
        tablaLineas.innerHTML = '<tr><td colspan="4">No se pudieron cargar las líneas.</td></tr>';
    }
}

async function cargarLlegadas(codigo) {
    estadoLlegadas.textContent = 'Consultando…';
    try {
        const res = await fetch(`/api/paradas/${encodeURIComponent(codigo)}/llegadas`);
        const datos = await res.json();
        if (!res.ok) throw new Error(datos.error || res.status);

        listaLlegadas.innerHTML = '';
        if (datos.length === 0) {
            estadoLlegadas.textContent = 'No hay llegadas previstas en esta parada.';
            return;
        }

        for (const l of datos) {
            const li = document.createElement('li');
            const izquierda = document.createElement('span');
            izquierda.textContent = `Línea ${l.linea} → ${l.destino}`;
            const derecha = document.createElement('strong');
            derecha.textContent = l.minutos === 0 ? 'Llegando' : `${l.minutos} min`;
            li.append(izquierda, derecha);
            listaLlegadas.appendChild(li);
        }
        estadoLlegadas.textContent = `Parada ${codigo} · actualizado ${new Date().toLocaleTimeString('es-ES')}`;
    } catch (err) {
        listaLlegadas.innerHTML = '';
        estadoLlegadas.textContent = `Error: ${err.message}`;
    }
}

formParada.addEventListener('submit', (evento) => {
    evento.preventDefault();
    const codigo = inputParada.value.trim();
    if (!codigo) return;

    clearInterval(temporizador);
    cargarLlegadas(codigo);
    temporizador = setInterval(() => cargarLlegadas(codigo), REFRESCO_MS);
});

cargarLineas();
