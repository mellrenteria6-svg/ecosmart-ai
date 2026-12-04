
SET client_encoding = 'UTF8';

BEGIN;

ALTER TABLE correo_simulado
  ADD COLUMN enviado_en TIMESTAMPTZ,                              
  ADD COLUMN intentos   INT  NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  ADD COLUMN error      TEXT;                                    

UPDATE correo_simulado SET enviado_en = creado_en, error = 'Anterior al envío real' WHERE enviado_en IS NULL;

CREATE INDEX ix_correo_pendiente ON correo_simulado (creado_en) WHERE enviado_en IS NULL;

INSERT INTO auditoria (actor_id, accion, entidad, entidad_id, detalle) VALUES
  (NULL, 'Migración 008', 'CORREO', '*', 'Envío real de correos por SMTP');

COMMIT;
