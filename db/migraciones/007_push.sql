
SET client_encoding = 'UTF8';

BEGIN;

CREATE TABLE suscripcion_push (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  UUID        NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  endpoint    TEXT        NOT NULL UNIQUE CHECK (endpoint LIKE 'https://%'),
  p256dh      TEXT        NOT NULL,
  auth        TEXT        NOT NULL,
  agente      TEXT,                                   
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_suscripcion_usuario ON suscripcion_push (usuario_id);

INSERT INTO auditoria (actor_id, accion, entidad, entidad_id, detalle) VALUES
  (NULL, 'Migración 007', 'SUSCRIPCION_PUSH', '*', 'Suscripciones para notificaciones push');

COMMIT;
