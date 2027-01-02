-- DATOS FICTICIOS, solo para desarrollo y pruebas: los operadores, líneas, paradas,
-- vehículos e incidencias son inventados. Cargar después de busnet.sql, sobre una base de datos vacía.
SET NAMES utf8mb4;
SET time_zone = '+00:00'; -- ultima_actualizacion se rellena con la hora actual en UTC

USE busnet;

INSERT INTO OPERADOR (id_operador, nombre, url_api) VALUES
    (1, 'Metro Ficticio', 'https://metro.invalid/api'),
    (2, 'Autobuses Ficticios', 'https://autobuses.invalid/api'),
    (3, 'Trenes Ficticios', 'https://trenes.invalid/api');

INSERT INTO LINEA (id_linea, id_operador, codigo, nombre, tipo) VALUES
    (1, 1, 'FM1', 'Línea ficticia de metro', 'metro'),
    (2, 2, 'FB1', 'Línea ficticia de bus', 'bus'),
    (3, 3, 'FC1', 'Línea ficticia de cercanías', 'cercanías'),
    (4, 3, 'FT1', 'Línea ficticia de tranvía', 'tranvía'); -- sin paradas

INSERT INTO PARADA (id_parada, nombre, latitud, longitud) VALUES
    (1, 'Parada Ficticia Norte', 40.450000, -3.690000),
    (2, 'Estación Ficticia Centro', 40.420000, -3.700000),
    (3, 'Parada Ficticia Sur', 40.390000, -3.710000),
    (4, 'Parada Ficticia Oeste', 40.435000, -3.730000),
    (5, 'Parada Ficticia Este', 40.425000, -3.660000),
    (6, 'Estación Ficticia Suroeste', 40.385000, -3.740000),
    (7, 'Estación Ficticia Noreste', 40.465000, -3.670000);

INSERT INTO LINEA_PARADA (id_linea, sentido, orden, id_parada) VALUES
    (1, 0, 1, 1), (1, 0, 2, 2), (1, 0, 3, 3), -- metro, ida
    (1, 1, 1, 3), (1, 1, 2, 2), (1, 1, 3, 1), -- metro, vuelta
    (2, 0, 1, 4), (2, 0, 2, 2), (2, 0, 3, 5), -- bus
    (3, 0, 1, 6), (3, 0, 2, 2), (3, 0, 3, 7); -- cercanías

INSERT INTO VEHICULO (id_vehiculo, id_linea, sentido, latitud, longitud, ocupacion, estado, retraso_min) VALUES
    (1, 1, 1, 40.435000, -3.695000, 45, 'a tiempo', 0), -- de vuelta; los demás, de ida
    (2, 2, 0, 40.427500, -3.715000, 80, 'con retraso', 6),
    (3, 3, 0, 40.402500, -3.720125, NULL, 'a tiempo', 0), -- ocupación desconocida
    (4, 4, 0, 40.410000, -3.680000, 0, 'a tiempo', 0); -- vacío

-- Las del operador se publican ya validadas
INSERT INTO INCIDENCIA (id_linea, origen, tipo, descripcion, estado) VALUES
    (2, 'operador', 'retraso', 'Incidencia ficticia: desvío por obras en la zona oeste.', 'validada');
