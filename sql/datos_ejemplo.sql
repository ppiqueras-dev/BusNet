-- Datos de ejemplo para probar la web. Ejecutar después de busnet.sql.
SET NAMES utf8mb4;
USE busnet;

INSERT INTO OPERADOR (nombre, url_api) VALUES
    ('EMT Madrid', 'https://openapi.emtmadrid.es'),
    ('Autobuses interurbanos (CRTM)', NULL);

INSERT INTO LINEA (id_operador, codigo, nombre, tipo) VALUES
    ((SELECT id_operador FROM OPERADOR WHERE nombre = 'Autobuses interurbanos (CRTM)'), '518', 'Príncipe Pío', 'bus'),
    ((SELECT id_operador FROM OPERADOR WHERE nombre = 'Autobuses interurbanos (CRTM)'), '510', 'Alcorcón', 'bus');
