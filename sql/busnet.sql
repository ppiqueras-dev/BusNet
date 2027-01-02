SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS busnet CHARACTER SET utf8mb4;
USE busnet;

CREATE TABLE USUARIO (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    contrasena_hash VARCHAR(255) NOT NULL,
    fecha_nacimiento DATE NOT NULL,
    rol ENUM('usuario', 'administrador') NOT NULL DEFAULT 'usuario',
    -- Derivado: suma de MOVIMIENTO_PUNTOS.cantidad; actualizar en la misma transacción
    puntos_saldo INT NOT NULL DEFAULT 0 CHECK (puntos_saldo >= 0),
    bloqueado BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Registros sin confirmar: pasan a USUARIO cuando se abre el enlace del correo,
-- así que toda cuenta de USUARIO tiene el correo verificado
CREATE TABLE REGISTRO_PENDIENTE (
    token_hash CHAR(64) PRIMARY KEY, -- SHA-256 del token; el token solo va en el correo
    nombre VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    contrasena_hash VARCHAR(255) NOT NULL,
    fecha_nacimiento DATE NOT NULL,
    caduca DATETIME NOT NULL,
    INDEX (email)
);

CREATE TABLE SESION (
    token_hash CHAR(64) PRIMARY KEY, -- SHA-256 del token; el token solo va en la cookie
    id_usuario INT NOT NULL,
    caduca DATETIME NOT NULL,
    FOREIGN KEY (id_usuario) REFERENCES USUARIO(id_usuario) ON DELETE CASCADE
);

CREATE TABLE OPERADOR (
    id_operador INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    url_api VARCHAR(255) NOT NULL


);

CREATE TABLE LINEA (
    id_linea INT AUTO_INCREMENT PRIMARY KEY,
    id_operador INT NOT NULL,
    codigo VARCHAR(20) NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    tipo ENUM('metro', 'bus', 'cercanías', 'tranvía') NOT NULL,
    FOREIGN KEY (id_operador) REFERENCES OPERADOR(id_operador)
);

CREATE TABLE PARADA (
    id_parada INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    latitud DECIMAL(9,6) NOT NULL,
    longitud DECIMAL(9,6) NOT NULL
);

CREATE TABLE LINEA_PARADA (
    id_linea INT NOT NULL,
    sentido TINYINT UNSIGNED NOT NULL, -- 0 = ida, 1 = vuelta
    orden SMALLINT UNSIGNED NOT NULL,
    id_parada INT NOT NULL,
    PRIMARY KEY (id_linea, sentido, orden),
    FOREIGN KEY (id_linea) REFERENCES LINEA(id_linea) ON DELETE CASCADE,
    FOREIGN KEY (id_parada) REFERENCES PARADA(id_parada)
);

CREATE TABLE VEHICULO (
    id_vehiculo INT AUTO_INCREMENT PRIMARY KEY,
    id_linea INT NOT NULL,
    sentido TINYINT UNSIGNED NOT NULL, -- 0 = ida, 1 = vuelta, como en LINEA_PARADA
    latitud DECIMAL(9,6) NOT NULL,
    longitud DECIMAL(9,6) NOT NULL,
    ocupacion TINYINT UNSIGNED NULL CHECK (ocupacion <= 100), -- %; NULL = desconocida
    estado VARCHAR(30) NOT NULL,
    retraso_min INT NOT NULL DEFAULT 0,
    ultima_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_linea) REFERENCES LINEA(id_linea)
);

CREATE TABLE INCIDENCIA (
    id_incidencia INT AUTO_INCREMENT PRIMARY KEY,
    id_linea INT NOT NULL,
    id_vehiculo INT NULL,
    id_usuario INT NULL,
    id_validador INT NULL,
    origen ENUM('usuario', 'operador') NOT NULL,
    tipo VARCHAR(50) NOT NULL,
    descripcion TEXT NULL,
    fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    estado ENUM('pendiente', 'validada', 'rechazada') NOT NULL DEFAULT 'pendiente',
    fecha_validacion DATETIME NULL,
    FOREIGN KEY (id_linea) REFERENCES LINEA(id_linea),
    FOREIGN KEY (id_vehiculo) REFERENCES VEHICULO(id_vehiculo) ON DELETE SET NULL,
    FOREIGN KEY (id_usuario) REFERENCES USUARIO(id_usuario),
    FOREIGN KEY (id_validador) REFERENCES USUARIO(id_usuario),
    -- Las del operador se publican validadas; las de usuario las revisa un administrador
    CONSTRAINT chk_incidencia_origen CHECK (
        (origen = 'operador' AND id_usuario IS NULL AND id_validador IS NULL AND estado = 'validada')
        OR (origen = 'usuario' AND id_usuario IS NOT NULL AND (
            (estado = 'pendiente' AND id_validador IS NULL AND fecha_validacion IS NULL)
            OR (estado <> 'pendiente' AND id_validador IS NOT NULL AND fecha_validacion IS NOT NULL)
        ))
    )
);

CREATE TABLE RECOMPENSA (
    id_recompensa INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT NULL,
    coste_puntos INT NOT NULL CHECK (coste_puntos > 0),
    activa BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE MOVIMIENTO_PUNTOS (
    id_movimiento INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    id_incidencia INT NULL UNIQUE,
    id_recompensa INT NULL,
    cantidad INT NOT NULL,
    fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES USUARIO(id_usuario),
    FOREIGN KEY (id_incidencia) REFERENCES INCIDENCIA(id_incidencia),
    FOREIGN KEY (id_recompensa) REFERENCES RECOMPENSA(id_recompensa),
    -- Ganancia (incidencia, positiva) o canje (recompensa, negativa), nunca ambos
    CONSTRAINT chk_movimiento_tipo CHECK (
        (id_incidencia IS NOT NULL AND id_recompensa IS NULL AND cantidad > 0)
        OR (id_incidencia IS NULL AND id_recompensa IS NOT NULL AND cantidad < 0)
    )
);

CREATE TABLE SUSCRIPCION_ALERTA (
    id_usuario INT NOT NULL,
    id_linea INT NOT NULL,
    fecha_alta DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_usuario, id_linea),
    FOREIGN KEY (id_usuario) REFERENCES USUARIO(id_usuario) ON DELETE CASCADE,
    FOREIGN KEY (id_linea) REFERENCES LINEA(id_linea) ON DELETE CASCADE
);
