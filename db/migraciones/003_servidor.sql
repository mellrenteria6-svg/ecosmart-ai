
SET client_encoding = 'UTF8';

BEGIN;

ALTER TABLE sesion ADD COLUMN token_hash TEXT NOT NULL UNIQUE;
CREATE INDEX ix_sesion_usuario ON sesion (usuario_id);

CREATE TABLE correo_simulado (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  para       CITEXT      NOT NULL,
  asunto     TEXT        NOT NULL,
  cuerpo     TEXT        NOT NULL,
  enlace     TEXT,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
