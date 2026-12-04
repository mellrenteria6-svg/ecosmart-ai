SET client_encoding = 'UTF8';

BEGIN;

-- Pilas y baterías con un código fijo ('cat-pilas') para que la IA la reconozca.
-- Si ya existía creada desde la administración (con un código al azar) y nadie la usó, se reemplaza.
DO $$
DECLARE
  vieja categoria_residuo%ROWTYPE;
BEGIN
  SELECT * INTO vieja FROM categoria_residuo WHERE nombre = 'Pilas y baterías' AND id <> 'cat-pilas';
  IF FOUND THEN
    IF EXISTS (SELECT 1 FROM reciclaje WHERE categoria_id = vieja.id OR categoria_ia = vieja.id) THEN
      UPDATE categoria_residuo SET nombre = 'Pilas y baterías (anterior)', activa = false WHERE id = vieja.id;
    ELSE
      DELETE FROM punto_categoria WHERE categoria_id = vieja.id;
      ALTER TABLE categoria_version DISABLE TRIGGER tg_categoria_version_inmutable;
      DELETE FROM categoria_version WHERE categoria_id = vieja.id;
      ALTER TABLE categoria_version ENABLE TRIGGER tg_categoria_version_inmutable;
      DELETE FROM categoria_residuo WHERE id = vieja.id;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM categoria_residuo WHERE id = 'cat-pilas') THEN
    INSERT INTO categoria_residuo (id, nombre, descripcion, unidad, puntos_por_unidad, minimo, maximo, color,
                                   co2_kg_por_unidad, agua_l_por_unidad, energia_kwh_por_unidad)
    VALUES ('cat-pilas', 'Pilas y baterías',
            COALESCE(vieja.descripcion, 'Pilas AA, AAA y baterías de celular'),
            COALESCE(vieja.unidad, 'pila'),
            COALESCE(vieja.puntos_por_unidad, 15),
            COALESCE(vieja.minimo, 1),
            COALESCE(vieja.maximo, 10),
            COALESCE(vieja.color, '#3d7a5c'),
            COALESCE(vieja.co2_kg_por_unidad, 0),
            COALESCE(vieja.agua_l_por_unidad, 0),
            COALESCE(vieja.energia_kwh_por_unidad, 0));
  END IF;
END $$;

INSERT INTO punto_categoria (punto_id, categoria_id)
SELECT p, 'cat-pilas' FROM unnest(ARRAY['p-biblioteca', 'p-ingenieria']) AS p
WHERE EXISTS (SELECT 1 FROM punto_reciclaje WHERE id = p)
ON CONFLICT DO NOTHING;

-- El complejo deportivo vuelve a recibir reciclajes
UPDATE punto_reciclaje SET estado = 'activo' WHERE id = 'p-deportes';

-- Su recolector debe tener una asignación vigente
UPDATE asignacion_recolector SET hasta = CURRENT_DATE + 90
WHERE punto_id = 'p-deportes' AND activa AND hasta < CURRENT_DATE;

INSERT INTO asignacion_recolector (recolector_id, punto_id, desde, hasta, horario)
SELECT u.id, 'p-deportes', CURRENT_DATE, CURRENT_DATE + 90, 'Lun a Vie, 08:00 a 16:00'
FROM usuario u
WHERE u.id = '00000000-0000-0000-0000-000000000003'
  AND EXISTS (SELECT 1 FROM punto_reciclaje WHERE id = 'p-deportes')
  AND NOT EXISTS (SELECT 1 FROM asignacion_recolector WHERE punto_id = 'p-deportes' AND activa);

INSERT INTO auditoria (actor_id, accion, entidad, entidad_id, detalle) VALUES
  (NULL, 'Migración 012', 'CATEGORIA_RESIDUO', 'cat-pilas', 'Pilas y baterías reconocida por la IA; complejo deportivo activo');

COMMIT;
