// Genera diagramas de componentes UML (General / Detallado / Consolidado) por módulo.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const salida = process.argv[2]
const require = createRequire(path.resolve(process.argv[3] ?? '.', 'package.json'))
const sharp = require('sharp')

const persistencia = { req: 'IPersistencia', reqArchivo: 'server/db.ts', reqOps: ['cargarUsuarios(cliente)', 'cargarDb(cliente)', 'guardarCambios(cliente, antes, despues)'] }
const movimientos = { req: 'IMovimientos', reqArchivo: 'src/data/store.ts', reqOps: ['registrarMovimiento(db, movimiento)', 'notificar(db, usuarioId, titulo, mensaje)', 'auditar(db, actorId, accion, entidad, entidadId, detalle)'] }
const auditoria = { req: 'IAuditoria', reqArchivo: 'src/data/store.ts', reqOps: ['requiereRol(db, usuarioId, ...roles)', 'auditar(db, actorId, accion, entidad, entidadId, detalle)'] }
const modulos = [
  {
    archivo: 'componentes-1-acceso-y-correo',
    titulo: 'Módulo de Acceso y Correo',
    comps: [
      { nombre: 'Auth Service', archivo: 'server/auth.ts', prov: 'IAutenticacion',
        provOps: ['registrar(datos)', 'iniciarSesion(correo, password)', 'cerrarSesion(usuarioId)', 'solicitarRestablecimiento(correo)', 'restablecerPassword(correo, codigo, password)', 'cambiarPassword(usuarioId, actual, nueva)', 'crearCuentaInterna(adminId, datos)'],
        ...persistencia },
      { nombre: 'Correo Service', archivo: 'server/correo.ts', prov: 'ICorreo',
        provOps: ['repartir()', 'avisarCartero()', 'armarCorreo(fila)', 'enlaceCompleto(enlace)', 'destinoDemostracion()'],
        req: 'Transporte', reqArchivo: 'server/correo.ts (Brevo)', reqOps: ['sendMail(mensaje)'] },
    ],
  },
  {
    archivo: 'componentes-2-reciclaje-e-ia',
    titulo: 'Módulo de Reciclaje e IA',
    comps: [
      { nombre: 'Reciclaje Service', archivo: 'src/data/store.ts', prov: 'IReciclaje',
        provOps: ['puntoPorCodigo(codigo)', 'registrarReciclaje(datos)', 'registrosHoy(db, usuarioId)', 'encolar(elemento)', 'sincronizarCola()'],
        req: 'IValidacionFoto', reqArchivo: 'server/validacion.ts', reqOps: ['validarFoto(foto)', 'dimensionesJpeg(bytes)', 'datosReciclaje(datos)'] },
      { nombre: 'Clasificador IA', archivo: 'src/lib/ia.ts', prov: 'IClasificador',
        provOps: ['precargarIa()', 'clasificar(foto, categorias)', 'useEstadoIa()', 'reintentarIa()', 'explicarErrorIa(mensaje)'],
        req: 'IPuntaje', reqArchivo: 'src/lib/ia-puntaje.ts, ia-sonda.ts', reqOps: ['puntuar(embedding, clases, categorias, sonda)', 'normalizar(vector)', 'logitsSonda(sonda, vector)'] },
    ],
  },
  {
    archivo: 'componentes-3-validacion-y-ecopoints',
    titulo: 'Módulo de Validación y EcoPoints',
    comps: [
      { nombre: 'Validacion Service', archivo: 'src/data/store.ts', prov: 'IValidacion',
        provOps: ['puntosAsignados(db, recolectorId)', 'asignacionVigente(db, recolectorId, puntoId)', 'cerrarLote(recolectorId, puntoId, decisiones)', 'crearAsignacion(adminId, datos)', 'desactivarAsignacion(adminId, asignacionId)'],
        ...movimientos },
      { nombre: 'EcoPoints Service', archivo: 'src/data/store.ts, analitica.ts', prov: 'IEcoPoints',
        provOps: ['saldoConfirmado(db, usuarioId)', 'puntosPendientes(db, usuarioId)', 'crearAjuste(adminId, usuarioId, puntos, motivo)', 'impactoUsuario(db, usuarioId, periodo)', 'insigniasUsuario(db, usuarioId)'],
        req: 'IRanking', reqArchivo: 'src/data/analitica.ts', reqOps: ['calcularRankingsCompletos(db)', 'recortarRankings(completos, yoId, institucionId)', 'rankingUsuarios(db, periodo, institucionId)', 'rankingUniversidades(db, periodo)'] },
    ],
  },
  {
    archivo: 'componentes-4-recompensas-y-canjes',
    titulo: 'Módulo de Recompensas y Canjes',
    comps: [
      { nombre: 'Recompensa Service', archivo: 'src/data/store.ts', prov: 'IRecompensa',
        provOps: ['guardarRecompensa(adminId, datos)', 'recompensaDisponible(recompensa)', 'realizarSorteo(adminId, recompensaId)'],
        ...persistencia },
      { nombre: 'Canje Service', archivo: 'src/data/store.ts', prov: 'ICanje',
        provOps: ['crearCanje(usuarioId, recompensaId, clave)', 'cancelarCanje(usuarioId, canjeId)', 'buscarCanje(codigo)', 'entregarCanje(entregaId, codigo)', 'procesarVencimientos()'],
        ...movimientos },
    ],
  },
  {
    archivo: 'componentes-5-notificaciones-y-reportes',
    titulo: 'Módulo de Notificaciones y Reportes',
    comps: [
      { nombre: 'Notificacion Service', archivo: 'src/lib/push.ts', prov: 'INotificacion',
        provOps: ['activar()', 'desactivar()', 'estadoActual()', 'vigilarAvisosLocales()', 'marcarNotificacionesLeidas(usuarioId)'],
        req: 'IPush', reqArchivo: 'server/push.ts', reqOps: ['guardarSuscripcion(usuarioId, suscripcion)', 'borrarSuscripcion(usuarioId, endpoint)', 'enviarA(usuarioId, aviso)', 'enviarNuevas(antes, despues)'] },
      { nombre: 'Reporte Service', archivo: 'src/data/reportes.ts', prov: 'IReporte',
        provOps: ['generar(db, filtros)', 'aCsv(definicion, resultado, filtros, descripcion)', 'exportarPdf()'],
        req: 'IConsultaReporte', reqArchivo: 'src/data/reportes.ts', reqOps: ['reciclajesFiltrados(db, filtros)', 'rango(filtros)', 'deInstitucion(db, filtros)'] },
    ],
  },
  {
    archivo: 'componentes-6-usuarios-y-puntos',
    titulo: 'Módulo de Usuarios y Puntos (Administración)',
    comps: [
      { nombre: 'Usuario Service', archivo: 'src/data/store.ts', prov: 'IUsuario',
        provOps: ['cambiarRol(adminId, usuarioId, rol)', 'cambiarBloqueo(adminId, usuarioId, bloquear, motivo)', 'guardarInstitucion(adminId, datos)', 'guardarDominiosInternos(dominios)', 'eliminarMiCuenta(password)'],
        req: 'ISesiones', reqArchivo: 'server/auth.ts', reqOps: ['usuarioDeToken(token)', 'comprobarPassword(usuarioId, password)', 'invalidarCredenciales(usuarioId)'] },
      { nombre: 'Punto Service', archivo: 'src/data/store.ts, Visual.tsx', prov: 'IPunto',
        provOps: ['guardarPunto(adminId, datos)', 'puntoPorCodigo(codigo)', 'enlaceQr(codigo)', 'Qr(valor, tamano, etiqueta)', 'MapaCampus(puntos, seleccionado)'],
        ...auditoria },
    ],
  },
  {
    archivo: 'componentes-7-configuracion-y-alertas',
    titulo: 'Módulo de Configuración y Alertas (Administración)',
    comps: [
      { nombre: 'Configuracion Service', archivo: 'src/data/store.ts', prov: 'IConfiguracion',
        provOps: ['crearCategoria(adminId, datos)', 'actualizarCategoria(adminId, id, cambios)', 'eliminarCategoria(adminId, id)', 'reactivarCategoria(adminId, id)', 'actualizarConfig(adminId, cambios)', 'aplicarRetencionFotos()'],
        ...auditoria },
      { nombre: 'Alerta Service', archivo: 'src/data/store.ts', prov: 'IAlerta',
        provOps: ['crearAlerta(db, alerta)', 'resolverAlerta(adminId, id, estado, resolucion)'],
        req: 'IHuella', reqArchivo: 'src/data/store.ts', reqOps: ['huellaNumerica(huella)', 'distanciaHamming(a, b)'] },
    ],
  },
  {
    archivo: 'componentes-8-servidor',
    titulo: 'Módulo del Servidor (API y vistas por rol)',
    comps: [
      { nombre: 'API REST', archivo: 'server/app.ts', prov: 'IApiRest',
        provOps: ['GET /api/salud', 'GET /api/estado', 'GET /api/foto/:id', 'POST /api/accion/:nombre', 'POST /api/push/suscribir', 'POST /api/cuenta/eliminar', 'PUT /api/admin/dominios', 'POST /api/admin/cuentas'],
        req: 'IControlCarga', reqArchivo: 'server/app.ts', reqOps: ['limite(maximo, ventanaMs)', 'leerParaConsulta()', 'procesarPendientes()', 'ejecutarLote(lote)', 'olvidarMemoria()'] },
      { nombre: 'Vista por rol', archivo: 'server/vista.ts', prov: 'IVista',
        provOps: ['vistaPara(db, usuario, rankings, resumen)', 'puedeVerFoto(db, usuario, reciclaje)', 'resumenPublico(db)', 'indicesPorUsuario(db)'],
        req: 'IRanking', reqArchivo: 'src/data/analitica.ts', reqOps: ['calcularRankingsCompletos(db)', 'recortarRankings(completos, yoId, institucionId)'] },
    ],
  },
  {
    archivo: 'componentes-9-datos',
    titulo: 'Módulo de Datos (base de datos)',
    comps: [
      { nombre: 'Persistencia', archivo: 'server/db.ts', prov: 'IPersistencia',
        provOps: ['cargarUsuarios(cliente)', 'cargarDb(cliente)', 'guardarCambios(cliente, antes, despues)', 'leerFoto(id)'],
        req: 'Pool (pg)', reqArchivo: '«external» PostgreSQL 18', reqOps: ['connect()', 'query(sql, valores)', 'release()'] },
      { nombre: 'Migraciones', archivo: 'server/migrar.ts', prov: 'IMigracion',
        provOps: ['npm run db:migrar', 'instalar schema.sql y seed.sql (base vacía)', 'aplicar db/migraciones/002 … 014', 'anotar en migracion_aplicada'],
        req: 'Pool (pg)', reqArchivo: '«external» PostgreSQL 18', reqOps: ['connect()', 'query(sql)', 'end()'] },
    ],
  },
  {
    archivo: 'componentes-10-navegador',
    titulo: 'Módulo del Navegador (IA y trabajo sin conexión)',
    comps: [
      { nombre: 'Worker de IA', archivo: 'src/lib/ia.worker.ts', prov: 'IMensajesWorker',
        provOps: ["onmessage({ tipo: 'precargar' })", "onmessage({ tipo: 'clasificar', imagen })", "postMessage({ tipo: 'progreso' | 'listo' | 'resultado' | 'error' })", 'cargar()'],
        req: 'Transformers.js', reqArchivo: 'copia local public/ia-local (o Hugging Face)', reqOps: ['AutoProcessor.from_pretrained(modelo)', 'CLIPVisionModelWithProjection.from_pretrained(modelo)', 'RawImage.fromBlob(imagen)'] },
      { nombre: 'Service Worker', archivo: 'public/sw.js', prov: 'IServiceWorker',
        provOps: ['install(evento)', 'activate(evento)', 'fetch(evento)', 'push(evento)', 'notificationclick(evento)'],
        req: 'APIs del navegador', reqArchivo: '«external» Cache Storage y Notificaciones', reqOps: ['caches.open(nombre)', 'caches.match(peticion)', 'registration.showNotification(titulo, opciones)', 'clients.openWindow(url)'] },
    ],
  },
]

const ROJO = '#b3261e'
const NEGRO = '#1f1f1f'
const FUENTE = 'Arial, Helvetica, sans-serif'
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const ancho = (t, fs) => t.length * fs * 0.56
const texto = (x, y, t, { fs = 13, color = NEGRO, peso = 'normal', anchor = 'start', estilo = 'normal' } = {}) =>
  `<text x="${x}" y="${y}" font-family="${FUENTE}" font-size="${fs}" fill="${color}" font-weight="${peso}" font-style="${estilo}" text-anchor="${anchor}">${esc(t)}</text>`
const rect = (x, y, w, h, { trazo = NEGRO, grosor = 1.4, relleno = '#fff', guion = '' } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${relleno}" stroke="${trazo}" stroke-width="${grosor}"${guion ? ` stroke-dasharray="${guion}"` : ''}/>`
const linea = (x1, y1, x2, y2, { guion = '', grosor = 1.4 } = {}) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${NEGRO}" stroke-width="${grosor}"${guion ? ` stroke-dasharray="${guion}"` : ''}/>`
// Icono UML de componente (rectángulo con dos pestañas)
const icono = (x, y) => `<g fill="#fff" stroke="${NEGRO}" stroke-width="1.1">${rect(x + 4, y, 16, 18, { grosor: 1.1 })}${rect(x, y + 3, 8, 4, { grosor: 1.1 })}${rect(x, y + 11, 8, 4, { grosor: 1.1 })}</g>`
const seccion = (x, y, w, h, etiqueta) =>
  rect(x, y, w, h, { guion: '9 6', relleno: 'none', grosor: 1.3 }) +
  `<rect x="${x + 10}" y="${y - 10}" width="${ancho(etiqueta, 14) + 14}" height="20" fill="#fff"/>` +
  texto(x + 17, y + 5, etiqueta, { fs: 14, peso: 'bold' })

const LH = 21 // alto de línea de operación
const ops = (lista) => lista.map((o) => '+ ' + o)

function cajaInterfaz(x, y, w, nombre, lista, archivo) {
  const cab = archivo ? 62 : 48
  const h = cab + lista.length * LH + 12
  let s = rect(x, y, w, h, { trazo: ROJO, grosor: 1.6 })
  s += texto(x + w / 2, y + 19, '«interface»', { fs: 12, anchor: 'middle', estilo: 'italic' })
  s += texto(x + w / 2, y + 37, nombre, { fs: 14, peso: 'bold', anchor: 'middle' })
  if (archivo) s += texto(x + w / 2, y + 54, archivo, { fs: 11, color: '#555', anchor: 'middle' })
  s += `<line x1="${x}" y1="${y + cab}" x2="${x + w}" y2="${y + cab}" stroke="${ROJO}" stroke-width="1.4"/>`
  lista.forEach((o, i) => (s += texto(x + 10, y + cab + 18 + i * LH, o, { fs: 12.5 })))
  return { s, h }
}
function cajaComponente(x, y, w, h, nombre, archivo) {
  let s = rect(x, y, w, h, { trazo: ROJO, grosor: 1.6 })
  s += icono(x + w - 26, y + 6)
  const dy = archivo ? -8 : 0
  s += texto(x + w / 2, y + h / 2 - 4 + dy, '«component»', { fs: 12, anchor: 'middle', estilo: 'italic' })
  s += texto(x + w / 2, y + h / 2 + 15 + dy, nombre, { fs: 14, peso: 'bold', anchor: 'middle' })
  if (archivo) s += texto(x + w / 2, y + h / 2 + 32 + dy, archivo, { fs: 11, color: '#555', anchor: 'middle' })
  return s
}
const triangulo = (x, y) => `<polygon points="${x},${y} ${x + 14},${y - 8} ${x + 14},${y + 8}" fill="#fff" stroke="${NEGRO}" stroke-width="1.4"/>` // apunta a la izquierda
const flecha = (x, y) => `<polyline points="${x - 12},${y - 7} ${x},${y} ${x - 12},${y + 7}" fill="none" stroke="${NEGRO}" stroke-width="1.4"/>` // apunta a la derecha

function dibujar(m) {
  const M = 40
  // Medidas de la vista detallada
  const anchoOps = (l) => Math.max(...l.map((t) => ancho(t, 12.5))) + 24
  const wIf = Math.max(300, ...m.comps.flatMap((c) => [anchoOps(ops(c.provOps)), anchoOps(ops(c.reqOps)), ancho(c.prov, 14) + 30, ancho(c.req, 14) + 30]))
  const wComp = 220
  const hueco = 70
  const wDet = 30 + wIf + hueco + wComp + hueco + wIf + 30
  const wCons = Math.max(360, ...m.comps.flatMap((c) => [anchoOps(ops(c.provOps)), anchoOps(ops(c.reqOps))])) + 20
  const W = M + wDet + 40 + wCons + 30 + M
  let y = M
  let s = ''

  // Título
  const tit = `${m.titulo} – Diagrama de componentes`
  const wt = ancho(tit, 20) + 50
  s += rect(M, y, wt, 42, { grosor: 1.6 }) + texto(M + 25, y + 28, tit, { fs: 20, peso: 'bold' })
  y += 42 + 40

  // ===== General / Resumido =====
  const hGen = 130
  s += seccion(M, y, W - 2 * M, hGen, 'General / Resumido')
  const mitad = (W - 2 * M) / 2
  m.comps.forEach((c, i) => {
    const cx = M + i * mitad + mitad / 2 // centro del componente
    const cy = y + hGen / 2 + 8
    const wc = Math.max(170, ancho(c.nombre, 14) + 50)
    const hc = 62
    const brazo = 95
    const izq = cx - wc / 2
    const der = cx + wc / 2
    // Interfaz provista (círculo)
    s += linea(izq - brazo + 10, cy, izq, cy)
    s += `<circle cx="${izq - brazo}" cy="${cy}" r="10" fill="#fff" stroke="${NEGRO}" stroke-width="1.6"/>`
    s += texto(izq - brazo, cy - 20, c.prov, { fs: 13, peso: 'bold', anchor: 'middle' })
    // Interfaz requerida (semicírculo)
    s += linea(der, cy, der + brazo - 12, cy)
    s += `<path d="M ${der + brazo + 2} ${cy - 13} A 13 13 0 0 0 ${der + brazo + 2} ${cy + 13}" fill="none" stroke="${NEGRO}" stroke-width="1.8"/>`
    s += texto(der + brazo + 4, cy - 20, c.req, { fs: 13, peso: 'bold', anchor: 'middle' })
    s += cajaComponente(izq, cy - hc / 2, wc, hc, c.nombre)
  })
  y += hGen + 45
  const yAbajo = y

  // ===== Detallado / Ampliado =====
  let yd = y + 30
  let det = ''
  for (const c of m.comps) {
    const xP = M + 30
    const xC = xP + wIf + hueco
    const xR = xC + wComp + hueco
    const p = cajaInterfaz(xP, yd, wIf, c.prov, ops(c.provOps), c.archivo)
    const r = cajaInterfaz(xR, yd, wIf, c.req, ops(c.reqOps), c.reqArchivo)
    const hFila = Math.max(p.h, r.h)
    const hc = 84
    const yc = yd + hFila / 2 - hc / 2
    const ym = yc + hc / 2
    det += p.s + r.s + cajaComponente(xC, yc, wComp, hc, c.nombre, c.archivo)
    // Realización: componente - - -▷ interfaz provista
    det += linea(xP + wIf + 14, ym, xC, ym, { guion: '7 5' }) + triangulo(xP + wIf, ym)
    // Dependencia: componente - - -> interfaz requerida
    det += linea(xC + wComp, ym, xR, ym, { guion: '7 5' }) + flecha(xR, ym)
    yd += hFila + 30
  }
  const hDet = yd - y
  s += seccion(M, y, wDet, hDet, 'Detallado / Ampliado') + det

  // ===== Consolidado =====
  const xK = M + wDet + 40
  let yk = y + 30
  let con = ''
  for (const c of m.comps) {
    const cab = 64
    const filas = c.provOps.length + c.reqOps.length
    const h = cab + 2 * 26 + filas * LH + 30
    con += rect(xK + 15, yk, wCons, h, { trazo: ROJO, grosor: 1.6 })
    con += icono(xK + 15 + wCons - 26, yk + 6)
    con += texto(xK + 15 + wCons / 2, yk + 20, '«component»', { fs: 12, anchor: 'middle', estilo: 'italic' })
    con += texto(xK + 15 + wCons / 2, yk + 38, c.nombre, { fs: 14, peso: 'bold', anchor: 'middle' })
    con += texto(xK + 15 + wCons / 2, yk + 55, c.archivo, { fs: 11, color: '#555', anchor: 'middle' })
    con += `<line x1="${xK + 15}" y1="${yk + cab}" x2="${xK + 15 + wCons}" y2="${yk + cab}" stroke="${ROJO}" stroke-width="1.4"/>`
    let yy = yk + cab + 22
    con += texto(xK + 25, yy, `Provista: ${c.prov}`, { fs: 13, peso: 'bold', color: ROJO })
    yy += 6
    for (const o of ops(c.provOps)) con += texto(xK + 30, (yy += LH), o, { fs: 12.5 })
    yy += 26
    con += texto(xK + 25, yy, `Requerida: ${c.req}`, { fs: 13, peso: 'bold', color: ROJO })
    yy += 6
    for (const o of ops(c.reqOps)) con += texto(xK + 30, (yy += LH), o, { fs: 12.5 })
    yk += h + 24
  }
  const hCons = yk - y + 6
  s += seccion(xK, y, wCons + 30, hCons, 'Consolidado') + con

  const H = yAbajo + Math.max(hDet, hCons) + M
  // Leyenda
  const yl = H - 8
  let lx = M
  const item = (dib, t) => { s += dib(lx, yl - 4) + texto(lx + 44, yl, t, { fs: 12, color: '#555' }); lx += 44 + ancho(t, 12) + 40 }
  item((x, y) => linea(x, y, x + 22, y) + `<circle cx="${x + 30}" cy="${y}" r="7" fill="#fff" stroke="${NEGRO}" stroke-width="1.4"/>`, 'interfaz provista')
  item((x, y) => linea(x, y, x + 22, y) + `<path d="M ${x + 32} ${y - 9} A 9 9 0 0 0 ${x + 32} ${y + 9}" fill="none" stroke="${NEGRO}" stroke-width="1.6"/>`, 'interfaz requerida')
  item((x, y) => linea(x + 14, y, x + 36, y, { guion: '5 4' }) + triangulo(x, y), 'el componente la implementa')
  item((x, y) => linea(x, y, x + 34, y, { guion: '5 4' }) + flecha(x + 34, y), 'el componente la usa')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(W)}" height="${Math.ceil(H + 14)}" viewBox="0 0 ${Math.ceil(W)} ${Math.ceil(H + 14)}"><rect width="100%" height="100%" fill="#fff"/>${s}</svg>`
}

for (const m of modulos) {
  const svg = dibujar(m)
  fs.writeFileSync(path.join(salida, m.archivo + '.svg'), svg)
  await sharp(Buffer.from(svg), { density: 192 }).png().toFile(path.join(salida, m.archivo + '.png'))
  console.log(m.archivo)
}
