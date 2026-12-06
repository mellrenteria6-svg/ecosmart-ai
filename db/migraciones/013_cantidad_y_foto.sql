SET client_encoding = 'UTF8';

BEGIN;

-- Si el usuario reporta más unidades que este número, el registro va a revisión individual
-- para que el recolector compare la cantidad con lo que se ve en la foto.
ALTER TABLE configuracion
  ADD COLUMN revision_desde_cantidad SMALLINT NOT NULL DEFAULT 5 CHECK (revision_desde_cantidad >= 1);

INSERT INTO auditoria (actor_id, accion, entidad, entidad_id, detalle) VALUES
  (NULL, 'Migración 013', 'CONFIGURACION', 'config', 'Revisión individual cuando la cantidad reportada supera 5 unidades');

COMMIT;
