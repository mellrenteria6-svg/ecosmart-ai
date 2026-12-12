import { randomBytes } from 'node:crypto'
import pg from 'pg'

const DOMINIO = 'muestra.eco.smart.com'
const accion = process.argv[2]
if (!['cargar', 'borrar'].includes(accion)) {
  console.log('Uso: node --env-file=server/.env scripts/datos-de-muestra.mjs cargar | borrar')
  process.exit(1)
}

let semilla = 20261206
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648)
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1))
const uno = (lista) => lista[Math.floor(azar() * lista.length)]
const DIA = 86400000

const c = new pg.Client()
await c.connect()
const q = async (sql, params) => (await c.query(sql, params)).rows
const PUNTO_DEMO = 'p-muestra-aulas'
const RECOMPENSA_DEMO = 'rw-muestra-jugo'

async function cuentasDemo() {
  const dominios = Object.fromEntries((await q('SELECT rol::text, dominio::text FROM dominio_interno')).map((r) => [r.rol, r.dominio]))
  return [
    { clave: 'estudiante', correo: 'sofia.andrade@ecotec.edu.ec', nombre: 'Sofía Andrade', rol: 'usuario', institucion: 'inst-ecotec', facultad: 'Ingeniería' },
    { clave: 'recolector', correo: `marco.villamar@${dominios.recolector ?? 'recolector.eco.smart.com'}`, nombre: 'Marco Villamar', rol: 'recolector', institucion: 'inst-ecotec', facultad: 'Servicios Generales' },
    { clave: 'aliado', correo: `fruta.fresca@${dominios.aliado ?? 'aliado.eco.smart.com'}`, nombre: 'Juguería La Fruta Fresca', rol: 'aliado', institucion: 'inst-invitados', facultad: '' },
  ]
}

async function borrar() {
  const correos = (await cuentasDemo()).map((d) => d.correo)
  const ids = (await q(`SELECT id FROM usuario WHERE correo LIKE '%@${DOMINIO}' OR correo = ANY($1)`, [correos])).map((r) => r.id)
  const [{ punto, premio }] = await q('SELECT EXISTS (SELECT 1 FROM punto_reciclaje WHERE id = $1) AS punto, EXISTS (SELECT 1 FROM recompensa WHERE id = $2) AS premio', [PUNTO_DEMO, RECOMPENSA_DEMO])
  if (!ids.length && !punto && !premio) return console.log('No hay datos de muestra que borrar.')
  await c.query('BEGIN')
  const lotes = (await q('SELECT DISTINCT lote_id FROM reciclaje WHERE lote_id IS NOT NULL AND usuario_id = ANY($1::uuid[])', [ids])).map((r) => r.lote_id)
  await c.query('DELETE FROM alerta_fraude WHERE usuario_id = ANY($1::uuid[]) OR reciclaje_id IN (SELECT id FROM reciclaje WHERE usuario_id = ANY($1::uuid[]))', [ids])
  await c.query('DELETE FROM notificacion WHERE usuario_id = ANY($1::uuid[])', [ids])
  await c.query('ALTER TABLE movimiento_puntos DISABLE TRIGGER tg_movimiento_inmutable')
  await c.query('DELETE FROM movimiento_puntos WHERE usuario_id = ANY($1::uuid[])', [ids])
  await c.query('ALTER TABLE movimiento_puntos ENABLE TRIGGER tg_movimiento_inmutable')
  await c.query('DELETE FROM canje WHERE usuario_id = ANY($1::uuid[])', [ids])
  await c.query('DELETE FROM reciclaje WHERE usuario_id = ANY($1::uuid[])', [ids])
  await c.query(
    'DELETE FROM lote_validacion l WHERE (l.id = ANY($1::uuid[]) OR l.recolector_id = ANY($2::uuid[])) AND NOT EXISTS (SELECT 1 FROM reciclaje r WHERE r.lote_id = l.id)',
    [lotes, ids],
  )
  await c.query('DELETE FROM asignacion_recolector WHERE recolector_id = ANY($1::uuid[]) OR punto_id = $2', [ids, PUNTO_DEMO])
  if ((await q('SELECT 1 FROM canje WHERE recompensa_id = $1 LIMIT 1', [RECOMPENSA_DEMO])).length) {
    await c.query('UPDATE recompensa SET activa = false, aliado_id = NULL WHERE id = $1', [RECOMPENSA_DEMO])
  } else await c.query('DELETE FROM recompensa WHERE id = $1', [RECOMPENSA_DEMO])
  if ((await q('SELECT 1 FROM reciclaje WHERE punto_id = $1 LIMIT 1', [PUNTO_DEMO])).length) {
    await c.query("UPDATE punto_reciclaje SET estado = 'inactivo', visible = false WHERE id = $1", [PUNTO_DEMO])
  } else {
    await c.query('DELETE FROM punto_categoria WHERE punto_id = $1', [PUNTO_DEMO])
    await c.query('DELETE FROM punto_reciclaje WHERE id = $1', [PUNTO_DEMO])
  }
  for (const tabla of ['sesion', 'token', 'equipo_confianza', 'suscripcion_push']) {
    await c.query(`DELETE FROM ${tabla} WHERE usuario_id = ANY($1::uuid[])`, [ids])
  }
  let bloqueadas = 0
  for (const id of ids) {
    await c.query('SAVEPOINT cuenta')
    try {
      await c.query('DELETE FROM usuario WHERE id = $1', [id])
      await c.query('RELEASE SAVEPOINT cuenta')
    } catch {
      await c.query('ROLLBACK TO SAVEPOINT cuenta')
      await c.query('UPDATE usuario SET bloqueado = true, sesion_version = sesion_version + 1 WHERE id = $1', [id])
      bloqueadas++
    }
  }
  await c.query('COMMIT')
  console.log(`Listo: se borraron ${ids.length - bloqueadas} cuentas de muestra con todos sus reciclajes, canjes y alertas.`)
  if (bloqueadas) console.log(`${bloqueadas} cuenta(s) de demostración quedaron en la auditoría, así que se bloquearon en vez de borrarse.`)
}

async function cargar() {
  const demo = await cuentasDemo()
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM usuario WHERE correo LIKE '%@${DOMINIO}' OR correo = ANY($1)`, [demo.map((d) => d.correo)])
  const [{ ocupado }] = await q('SELECT EXISTS (SELECT 1 FROM punto_reciclaje WHERE id = $1 OR codigo_qr = $2) OR EXISTS (SELECT 1 FROM recompensa WHERE id = $3) AS ocupado', [PUNTO_DEMO, 'ECO-AUL-05', RECOMPENSA_DEMO])
  if (n || ocupado) return console.log('Los datos de muestra ya están cargados. Para volver a cargarlos, primero bórralos.')

  const ahora = Date.now()
  await c.query('BEGIN')
  for (const d of demo) {
    const [{ id }] = await q(
      `INSERT INTO usuario (campus_id, nombre, correo, facultad, rol, password_hash, verificado, consentimiento_privacidad, institucion_id, creado_en)
       VALUES (1, $1, $2, $3, $4, crypt($5, gen_salt('bf', 4)), false, false, $6, $7) RETURNING id`,
      [d.nombre, d.correo, d.facultad, d.rol, randomBytes(24).toString('base64url'), d.institucion, new Date(ahora - 260 * DIA)],
    )
    d.id = id
  }
  const [estudiante, recolector, aliado] = demo
  await c.query(
    `INSERT INTO punto_reciclaje (id, campus_id, nombre, ubicacion, codigo_qr, estado, visible, mapa_x, mapa_y)
     VALUES ($1, 1, 'Edificio de aulas', 'Planta baja, junto a las escaleras', 'ECO-AUL-05', 'activo', true, 46, 50)`,
    [PUNTO_DEMO],
  )
  await c.query(
    "INSERT INTO punto_categoria (punto_id, categoria_id) SELECT $1, id FROM categoria_residuo WHERE id IN ('cat-pet', 'cat-plastico', 'cat-papel', 'cat-lata', 'cat-vidrio') AND activa",
    [PUNTO_DEMO],
  )
  await c.query(
    "INSERT INTO asignacion_recolector (recolector_id, punto_id, desde, hasta, horario) VALUES ($1, $2, CURRENT_DATE - 270, CURRENT_DATE + 120, 'Lun a Vie, 08:00 a 17:00')",
    [recolector.id, PUNTO_DEMO],
  )
  await c.query(
    `INSERT INTO recompensa (id, nombre, descripcion, costo, stock, vigencia_desde, vigencia_hasta, responsable, procedencia, tipo, aliado_id, emoji)
     VALUES ($1, 'Jugo natural', 'Un jugo natural de 12 oz en Juguería La Fruta Fresca.', 45, 40, CURRENT_DATE - 200, CURRENT_DATE + 120,
             'Juguería La Fruta Fresca', 'Aliado: Juguería La Fruta Fresca', 'beneficio', $2, '🥤')`,
    [RECOMPENSA_DEMO, aliado.id],
  )
  const categorias = await q(
    `SELECT c.id, c.unidad, c.puntos_por_unidad::float AS ppu, c.minimo::float AS minimo, c.maximo::float AS maximo, max(v.version) AS version
     FROM categoria_residuo c JOIN categoria_version v ON v.categoria_id = c.id WHERE c.activa GROUP BY c.id`,
  )
  const catPorId = Object.fromEntries(categorias.map((x) => [x.id, x]))
  const puntos = await q(
    `SELECT p.id, array_agg(pc.categoria_id) AS categorias,
            (SELECT recolector_id FROM asignacion_recolector a WHERE a.punto_id = p.id AND a.activa LIMIT 1) AS recolector
     FROM punto_reciclaje p JOIN punto_categoria pc ON pc.punto_id = p.id WHERE p.estado = 'activo' GROUP BY p.id`,
  )
  const validos = puntos.filter((p) => p.recolector).map((p) => ({ ...p, categorias: p.categorias.filter((x) => catPorId[x]) }))
  const [{ modelo_version: modelo }] = await q('SELECT modelo_version FROM configuracion LIMIT 1')
  const [admin] = await q("SELECT id FROM usuario WHERE rol = 'admin' AND NOT bloqueado ORDER BY creado_en LIMIT 1")
  const recompensas = await q("SELECT id, nombre, costo, tipo, aliado_id FROM recompensa WHERE activa AND tipo <> 'sorteo'")
  const universidades = (await q("SELECT id FROM institucion WHERE activa AND id <> 'inst-invitados'")).map((r) => r.id)

  const nombres = ['Andrea', 'Luis', 'María José', 'Carlos', 'Daniela', 'Javier', 'Camila', 'Mateo', 'Valentina', 'Sebastián', 'Gabriela', 'Kevin', 'Paula', 'Joel', 'Fernanda', 'Bryan', 'Nicole', 'David', 'Ariana', 'Josué', 'Melissa', 'Ricardo', 'Doménica', 'Adrián', 'Emilia', 'Steven', 'Karla', 'Diego', 'Sofía', 'Ángel']
  const apellidos = ['Zambrano', 'Macías', 'Cedeño', 'Vera', 'Mendoza', 'Alvarado', 'Moreira', 'Castro', 'Chávez', 'Bravo', 'León', 'Intriago', 'Villacís', 'Torres', 'Paredes', 'Ortiz', 'Salazar', 'Quiñónez', 'Rivera', 'Franco']
  const facultades = ['Ingeniería', 'Ciencias Económicas', 'Ciencias de la Salud', 'Arquitectura y Diseño', 'Ciencias Sociales', 'Educación']
  const quitarTildes = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '.')
  const personas = []
  const usados = new Set()
  for (let i = 0; i < 64; i++) {
    let nombre, correo
    do {
      nombre = `${uno(nombres)} ${uno(apellidos)} ${uno(apellidos)}`
      const [n1, a1] = [nombre.split(' ').slice(0, -2).join(' '), nombre.split(' ').at(-2)]
      correo = `${quitarTildes(n1)}.${quitarTildes(a1)}${usados.size % 7 === 0 ? '' : entre(1, 99)}@${DOMINIO}`
    } while (usados.has(correo))
    usados.add(correo)
    const invitado = i % 9 === 5
    personas.push({
      nombre,
      correo,
      institucion: invitado ? 'inst-invitados' : universidades[i % universidades.length],
      facultad: invitado ? '' : uno(facultades),
      actividad: 0.3 + azar() * 1.7,
      anonimo: azar() < 0.08,
      creado: ahora - entre(200, 300) * DIA,
    })
  }

  for (const p of personas) {
    const [{ id }] = await q(
      `INSERT INTO usuario (campus_id, nombre, correo, facultad, rol, password_hash, verificado, consentimiento_privacidad, institucion_id, ranking_anonimo, creado_en)
       VALUES (1, $1, $2, $3, 'usuario', crypt($4, gen_salt('bf', 4)), true, true, $5, $6, $7) RETURNING id`,
      [p.nombre, p.correo, p.facultad, randomBytes(24).toString('base64url'), p.institucion, p.anonimo, new Date(p.creado)],
    )
    p.id = id
  }
  personas.splice(0, 0, { id: estudiante.id, nombre: estudiante.nombre, creado: ahora - 260 * DIA })

  const reciclajes = []
  const porDia = new Map()
  for (let dias = 270; dias >= 1; dias--) {
    const dia = new Date(ahora - dias * DIA)
    const finDeSemana = [0, 6].includes(dia.getDay())
    const crecimiento = 0.35 + 0.65 * (1 - dias / 270)
    const cuantos = Math.round((finDeSemana ? 0.8 : 4.5) * crecimiento * (0.6 + azar() * 0.8))
    for (let k = 0; k < cuantos; k++) {
      const persona = personas[Math.floor(Math.pow(azar(), 1.6) * personas.length)]
      if (persona.creado > dia.getTime()) continue
      const clave = `${persona.id}-${dias}`
      if ((porDia.get(clave) ?? 0) >= 3) continue
      porDia.set(clave, (porDia.get(clave) ?? 0) + 1)
      const punto = uno(validos)
      const cat = catPorId[uno(punto.categorias)]
      const pasos = cat.unidad === 'kg' ? 0.5 : 1
      const cantidad = Math.min(cat.maximo, Math.max(cat.minimo, pasos * entre(Math.ceil(cat.minimo / pasos), Math.ceil(Math.min(cat.maximo, cat.unidad === 'kg' ? 3 : 6) / pasos))))
      const hora = new Date(dia)
      hora.setHours(entre(7, 18), entre(0, 59), entre(0, 59))
      const creado = hora.getTime()
      const rechazado = azar() < 0.06
      const corregida = !rechazado && cantidad > cat.minimo && azar() < 0.05
      const final = corregida ? Math.max(cat.minimo, cantidad - pasos) : cantidad
      const confianza = rechazado ? 0.5 + azar() * 0.3 : 0.72 + azar() * 0.26
      const otraCat = azar() < 0.07 ? uno(punto.categorias) : cat.id
      reciclajes.push({
        persona, punto, cat, cantidad, creado, rechazado, corregida, final, confianza,
        categoriaIa: otraCat, corregidoPorUsuario: otraCat !== cat.id,
        validado: creado + entre(2, 30) * 3600000,
      })
    }
  }

  const lotes = new Map()
  for (const r of reciclajes) {
    const clave = `${r.punto.id}-${new Date(r.validado).toDateString()}`
    if (!lotes.has(clave)) lotes.set(clave, { punto: r.punto, fecha: r.validado, validados: 0, rechazados: 0 })
    const l = lotes.get(clave)
    l.fecha = Math.max(l.fecha, r.validado)
    r.rechazado ? l.rechazados++ : l.validados++
    r.lote = l
  }
  for (const l of lotes.values()) {
    const [{ id }] = await q(
      'INSERT INTO lote_validacion (punto_id, recolector_id, validados, rechazados, creado_en) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [l.punto.id, l.punto.recolector, l.validados, l.rechazados, new Date(l.fecha)],
    )
    l.id = id
  }

  const movimientos = []
  let i = 0
  for (const r of reciclajes) {
    const puntosGanados = Math.round(r.final * r.cat.ppu)
    const [{ id }] = await q(
      `INSERT INTO reciclaje (idempotency_key, usuario_id, punto_id, categoria_id, categoria_ia, confianza_ia, modelo_version, corregido_por_usuario,
              cantidad_reportada, cantidad_final, motivo_cantidad, unidad, puntos_por_unidad, categoria_version, puntos_estimados, estado,
              motivo_rechazo, foto_url, foto_hash, creado_en, validado_en, validado_por, lote_id)
       VALUES ($1, $2, $3, $4, $5, $6, $22, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, '', $17, $18, $19, $20, $21) RETURNING id`,
      [
        `muestra-${i++}`, r.persona.id, r.punto.id, r.cat.id, r.categoriaIa, r.confianza.toFixed(3), r.corregidoPorUsuario,
        r.cantidad, r.rechazado ? null : r.final, r.corregida ? 'Se contó menos de lo reportado al compararlo con la foto' : null,
        r.cat.unidad, r.cat.ppu, r.cat.version, r.rechazado ? 0 : puntosGanados, r.rechazado ? 'rechazado' : 'validado',
        r.rechazado ? uno(['La foto no muestra el material declarado', 'El material no corresponde al punto', 'Foto borrosa: no se distingue el residuo']) : null,
        randomBytes(8).toString('hex'), new Date(r.creado), new Date(r.validado), r.punto.recolector, r.lote.id, modelo,
      ],
    )
    if (!r.rechazado && puntosGanados > 0) {
      movimientos.push({ usuario: r.persona.id, tipo: 'reciclaje', puntos: puntosGanados, ref: id, desc: 'Reciclaje validado', fecha: r.validado })
    }
    if (r.rechazado && azar() < 0.4) {
      await c.query(
        `INSERT INTO alerta_fraude (regla, evidencia, usuario_id, reciclaje_id, estado, resolucion, resuelto_por, creado_en, resuelto_en)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        r.validado > ahora - 4 * DIA
          ? ['Ráfaga de registros', 'Varios registros en menos de 10 minutos en el mismo punto.', r.persona.id, id, 'abierta', null, null, new Date(r.validado), null]
          : ['Cantidad en el máximo permitido', 'Reportó la cantidad máxima de la categoría.', r.persona.id, id, 'resuelta', 'Revisado con el recolector: se rechazó el registro.', admin?.id ?? null, new Date(r.validado), new Date(r.validado + DIA)],
      )
    }
  }

  let canjes = 0
  const ordenados = [...movimientos].sort((a, b) => a.fecha - b.fecha)
  const saldoEnFecha = new Map(personas.map((p) => [p.id, 0]))
  for (const m of ordenados) {
    saldoEnFecha.set(m.usuario, saldoEnFecha.get(m.usuario) + m.puntos)
    if (!recompensas.length || azar() > 0.18) continue
    const rw = uno(recompensas)
    if (saldoEnFecha.get(m.usuario) < rw.costo + 20) continue
    const creado = m.fecha + entre(1, 48) * 3600000
    if (creado > ahora) continue
    const reciente = creado > ahora - 3 * DIA
    const estado = rw.tipo === 'donacion' ? 'entregado' : reciente ? 'pendiente' : azar() < 0.1 ? 'vencido' : 'entregado'
    const entregado = estado === 'entregado' ? (rw.tipo === 'donacion' ? creado : creado + entre(1, 40) * 3600000) : null
    const [{ id }] = await q(
      `INSERT INTO canje (idempotency_key, usuario_id, recompensa_id, codigo, costo, estado, creado_en, vence_en, entregado_en, entregado_por, devuelto)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        `muestra-canje-${canjes++}`, m.usuario, rw.id, `MU-${randomBytes(4).toString('hex').toUpperCase()}`, rw.costo, estado,
        new Date(creado), new Date(creado + 72 * 3600000), entregado && new Date(Math.min(entregado, ahora)),
        estado === 'entregado' && rw.tipo !== 'donacion' ? (rw.aliado_id ?? admin?.id ?? null) : null, estado === 'vencido',
      ],
    )
    const verbo = rw.tipo === 'donacion' ? 'Donación' : 'Canje'
    movimientos.push({ usuario: m.usuario, tipo: 'canje', puntos: -rw.costo, ref: id, desc: `${verbo}: ${rw.nombre}`, fecha: creado })
    saldoEnFecha.set(m.usuario, saldoEnFecha.get(m.usuario) - rw.costo)
    if (estado === 'vencido') {
      movimientos.push({ usuario: m.usuario, tipo: 'devolucion', puntos: rw.costo, ref: id, desc: `Devolución: canje vencido (${rw.nombre})`, fecha: creado + 72 * 3600000 })
      saldoEnFecha.set(m.usuario, saldoEnFecha.get(m.usuario) + rw.costo)
    }
  }

  const saldoFinal = new Map()
  for (const m of movimientos) saldoFinal.set(m.usuario, (saldoFinal.get(m.usuario) ?? 0) + m.puntos)
  for (const quien of [estudiante.id, personas[1].id]) {
    if ((saldoFinal.get(quien) ?? 0) < 45) continue
    const creado = ahora - entre(1, 5) * 3600000
    const codigo = `ECO-${randomBytes(2).toString('hex').toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`
    const [{ id }] = await q(
      `INSERT INTO canje (idempotency_key, usuario_id, recompensa_id, codigo, costo, estado, creado_en, vence_en)
       VALUES ($1, $2, $3, $4, 45, 'pendiente', $5, $6) RETURNING id`,
      [`muestra-canje-${canjes++}`, quien, RECOMPENSA_DEMO, codigo, new Date(creado), new Date(creado + 72 * 3600000)],
    )
    movimientos.push({ usuario: quien, tipo: 'canje', puntos: -45, ref: id, desc: 'Canje: Jugo natural', fecha: creado })
  }

  for (const m of movimientos) {
    await c.query('INSERT INTO movimiento_puntos (usuario_id, tipo, puntos, referencia_id, descripcion, creado_en) VALUES ($1, $2, $3, $4, $5, $6)', [
      m.usuario, m.tipo, m.puntos, m.ref, m.desc, new Date(m.fecha),
    ])
  }
  await c.query('COMMIT')
  console.log(`Listo: ${personas.length} personas de muestra, ${reciclajes.length} reciclajes, ${lotes.size} lotes y ${canjes} canjes de los últimos 9 meses.`)
  console.log('Cuentas de demostración (actívalas en "Crear cuenta" con tu propia contraseña):')
  for (const d of demo) console.log(`  ${d.clave.padEnd(11)} ${d.correo}`)
  console.log('Para quitarlos: npm.cmd run muestra:borrar')
}

try {
  await (accion === 'cargar' ? cargar() : borrar())
} catch (e) {
  await c.query('ROLLBACK').catch(() => {})
  console.error('No se pudo completar; la base quedó igual que antes.', e.message)
  process.exitCode = 1
} finally {
  await c.end()
}
