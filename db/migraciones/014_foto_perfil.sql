SET client_encoding = 'UTF8';

BEGIN;
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS foto_perfil TEXT NOT NULL DEFAULT ''
  CHECK (foto_perfil = '' OR (foto_perfil LIKE 'data:image/jpeg;base64,%' AND length(foto_perfil) <= 300000));

INSERT INTO auditoria (actor_id, accion, entidad, entidad_id, detalle) VALUES
  (NULL, 'Migración 014', 'USUARIO', '*', 'Foto de perfil');

COMMIT;
