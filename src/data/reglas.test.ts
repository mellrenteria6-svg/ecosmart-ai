// Pruebas unitarias de las reglas de negocio (RNF10).
// Cada prueba parte de los datos de demostración y ejecuta las mismas funciones que usa
// la aplicación y el servidor. Los identificadores CP-* remiten a la matriz de trazabilidad.
import { randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { crearDbSemilla } from './seed'
import {
  aplicarRetencionFotos,
  cancelarCanje,
  cerrarLote,
  crearAjuste,
  crearCanje,
  actualizarCategoria,
  eliminarCuentaLocal,
  entregarCanje,
  guardarInstitucion,
  guardarPunto,
  guardarRecompensa,
  institucionPorCorreo,
  crearCuentaInterna__local,
  accionesLocales,
  iniciarSesion,
  cambiarPassword,
  registrar,
  correoValido,
  motorServidor,
  procesarVencimientos,
  puntoPorCodigo,
  registrarReciclaje,
  registrosHoy,
  saldoConfirmado,
  cambiarBloqueo,
} from './store'
import type { DatosReciclaje } from './store'
import { REPORTES } from './reportes'
import type { Db } from './types'

const ESTUDIANTE = 'u-estudiante'
const DIEGO = 'u-diego'
const RECOLECTOR = 'u-recolector'
const ADMIN = 'u-admin'
const ALIADO = 'u-aliado'
const DIA = 86_400_000

const db = (): Db => motorServidor.db()
const huella = () => randomBytes(8).toString('hex') // huella perceptual distinta en cada foto
let clave = 0

function datos(extra: Partial<DatosReciclaje> = {}): DatosReciclaje {
  clave += 1
  return {
    idempotencyKey: `prueba-${clave}`,
    usuarioId: ESTUDIANTE,
    codigoPunto: 'ECO-BIB-01',
    categoriaId: 'cat-pet',
    categoriaIa: 'cat-pet',
    confianzaIa: 0.9,
    modeloVersion: 'clip-prueba',
    cantidad: 3,
    foto: 'data:image/jpeg;base64,AAAA',
    fotoHash: huella(),
    ...extra,
  }
}

beforeEach(() => {
  motorServidor.cargar(crearDbSemilla())
})

describe('Registro de reciclaje (RF07–RF11)', () => {
  it('CP-RF10: crea el registro pendiente con la tarifa congelada y sin tocar el saldo', async () => {
    const antes = saldoConfirmado(db(), ESTUDIANTE)
    const { reciclaje } = await registrarReciclaje(datos({ cantidad: 4 }))
    expect(reciclaje.estado).toBe('pendiente')
    expect(reciclaje.puntosPorUnidad).toBe(10)
    expect(reciclaje.puntosEstimados).toBe(40)
    expect(saldoConfirmado(db(), ESTUDIANTE)).toBe(antes)
  })

  it('CP-RNF03: la misma clave de idempotencia no crea un segundo registro', async () => {
    const d = datos()
    const primero = await registrarReciclaje(d)
    const segundo = await registrarReciclaje(d)
    expect(segundo.repetido).toBe(true)
    expect(segundo.reciclaje.id).toBe(primero.reciclaje.id)
    expect(db().reciclajes.filter((r) => r.idempotencyKey === d.idempotencyKey)).toHaveLength(1)
  })

  it('CP-RF11: rechaza una foto casi idéntica y deja una alerta antifraude', async () => {
    const h = 'a1b2c3d4e5f60718'
    await registrarReciclaje(datos({ fotoHash: h }))
    await expect(registrarReciclaje(datos({ fotoHash: 'a1b2c3d4e5f60719' }))).rejects.toThrow(/casi idéntica/)
    expect(db().alertas.some((a) => a.regla === 'Foto duplicada' && a.usuarioId === ESTUDIANTE)).toBe(true)
  })

  it('CP-RF11: aplica el tope diario configurable', async () => {
    // Cuántos registros de hoy trae la semilla depende de la hora y la zona horaria: se cuentan
    db().config.topeDiario = registrosHoy(db(), ESTUDIANTE) + 1
    await registrarReciclaje(datos())
    await expect(registrarReciclaje(datos())).rejects.toThrow(/tope diario/)
  })

  it('CP-RF07: rechaza códigos inexistentes y puntos en mantenimiento', async () => {
    expect(() => puntoPorCodigo('ECO-XXX-99')).toThrow(/no corresponde/)
    const deportes = db().puntos.find((p) => p.id === 'p-deportes')!
    expect(puntoPorCodigo('ECO-DEP-04').id).toBe('p-deportes')
    await guardarPunto(ADMIN, { ...deportes, estado: 'mantenimiento' })
    expect(() => puntoPorCodigo('ECO-DEP-04')).toThrow(/mantenimiento/)
    expect(puntoPorCodigo('eco-bib-01').id).toBe('p-biblioteca')
  })

  it('RN02: el punto debe aceptar la categoría', async () => {
    await expect(registrarReciclaje(datos({ codigoPunto: 'ECO-ING-03', categoriaId: 'cat-vidrio', categoriaIa: 'cat-vidrio' }))).rejects.toThrow(/no acepta/)
  })

  it('CP-RF09: una corrección de categoría o baja confianza va a revisión individual', async () => {
    const corregido = await registrarReciclaje(datos({ categoriaId: 'cat-vidrio', categoriaIa: 'cat-pet', cantidad: 2 }))
    expect(corregido.reciclaje.estado).toBe('en_revision')
    const dudoso = await registrarReciclaje(datos({ confianzaIa: 0.4 }))
    expect(dudoso.reciclaje.estado).toBe('en_revision')
  })

  it('CP-RF09: más unidades que el límite va a revisión para comparar con la foto', async () => {
    const pocas = await registrarReciclaje(datos({ cantidad: 5 }))
    expect(pocas.reciclaje.estado).toBe('pendiente')
    const muchas = await registrarReciclaje(datos({ cantidad: 6 }))
    expect(muchas.reciclaje.estado).toBe('en_revision')
    expect(muchas.reciclaje.motivoRevision).toMatch(/foto/)
  })

  it('RF26: el mismo material en otro punto poco después va a revisión y deja una alerta', async () => {
    const primero = await registrarReciclaje(datos({ cantidad: 1 }))
    expect(primero.reciclaje.estado).toBe('pendiente')
    const otroPunto = await registrarReciclaje(datos({ codigoPunto: 'ECO-ING-03', cantidad: 1 }))
    expect(otroPunto.reciclaje.estado).toBe('en_revision')
    expect(otroPunto.reciclaje.motivoRevision).toMatch(/Biblioteca central/)
    expect(db().alertas.some((a) => a.regla === 'Mismo material en otro punto' && a.reciclajeId === otroPunto.reciclaje.id)).toBe(true)
    // Otro material no levanta la alerta
    const lata = await registrarReciclaje(datos({ codigoPunto: 'ECO-ING-03', categoriaId: 'cat-lata', categoriaIa: 'cat-lata', cantidad: 1 }))
    expect(lata.reciclaje.estado).toBe('pendiente')
  })

  it('RF26: el mismo material dos veces en el mismo punto no levanta esta alerta', async () => {
    await registrarReciclaje(datos({ cantidad: 1 }))
    const segundo = await registrarReciclaje(datos({ cantidad: 1 }))
    expect(segundo.reciclaje.estado).toBe('pendiente')
  })

  it('RF26: el mismo material en otro punto horas después no levanta la alerta', async () => {
    await registrarReciclaje(datos({ cantidad: 1, creadoEn: Date.now() - 3 * 3_600_000 }))
    const despues = await registrarReciclaje(datos({ codigoPunto: 'ECO-ING-03', cantidad: 1 }))
    expect(despues.reciclaje.estado).toBe('pendiente')
  })

  it('RN11: una cuenta bloqueada no puede registrar', async () => {
    await cambiarBloqueo(ADMIN, ESTUDIANTE, true, 'Prueba')
    await expect(registrarReciclaje(datos())).rejects.toThrow(/bloqueada/)
  })
})

describe('Validación por lotes (RF12–RF14, RF29)', () => {
  it('CP-RF14: validar acredita los puntos, crea el movimiento y notifica', async () => {
    const antes = saldoConfirmado(db(), ESTUDIANTE)
    const lote = await cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'validar' }])
    expect(lote.validados).toBe(1)
    expect(saldoConfirmado(db(), ESTUDIANTE)).toBe(antes + 60)
    expect(db().movimientos.some((m) => m.referenciaId === 'r-004' && m.tipo === 'reciclaje')).toBe(true)
    expect(db().notificaciones.some((n) => n.usuarioId === ESTUDIANTE && n.titulo === 'Reciclaje validado')).toBe(true)
  })

  it('CP-RF13: el rechazo exige motivo y no acredita puntos', async () => {
    await expect(cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'rechazar' }])).rejects.toThrow(/motivo/)
    const antes = saldoConfirmado(db(), ESTUDIANTE)
    await cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'rechazar', motivoRechazo: 'No era PET' }])
    expect(db().reciclajes.find((r) => r.id === 'r-004')?.estado).toBe('rechazado')
    expect(saldoConfirmado(db(), ESTUDIANTE)).toBe(antes)
  })

  it('CP-RF29: corregir la cantidad exige motivo y recalcula con la tarifa congelada', async () => {
    await expect(cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'validar', cantidadFinal: 4 }])).rejects.toThrow(/motivo/)
    await cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'validar', cantidadFinal: 4, motivoCantidad: 'Dos no eran PET' }])
    const r = db().reciclajes.find((x) => x.id === 'r-004')!
    expect(r.cantidadFinal).toBe(4)
    expect(r.puntosEstimados).toBe(40)
    // Entregó menos de lo que reportó: queda una alerta para el administrador
    expect(db().alertas.some((a) => a.reciclajeId === 'r-004' && a.regla === 'Cantidad mayor a la entregada' && a.estado === 'abierta')).toBe(true)
  })

  it('CP-RF14: el lote es atómico; si un registro falla no se confirma ninguno', async () => {
    const antes = db().movimientos.length
    await expect(
      cerrarLote(RECOLECTOR, 'p-biblioteca', [
        { reciclajeId: 'r-004', accion: 'validar' },
        { reciclajeId: 'r-005', accion: 'validar' }, // está en revisión: no entra al lote
      ]),
    ).rejects.toThrow(/individualmente/)
    expect(db().movimientos.length).toBe(antes)
    expect(db().reciclajes.find((r) => r.id === 'r-004')?.estado).toBe('pendiente')
  })

  it('RN14: sin asignación vigente no se puede validar en el punto', async () => {
    await expect(cerrarLote(RECOLECTOR, 'p-ingenieria', [{ reciclajeId: 'r-006', accion: 'validar' }])).rejects.toThrow(/asignación/)
  })

  it('CP-RF13: un registro ya decidido no vuelve a cambiar', async () => {
    await cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'validar' }])
    await expect(cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'validar' }])).rejects.toThrow(/pendiente/)
  })
})

describe('EcoPoints y canjes (RF15, RF18–RF20, RN07, RN08, RN15)', () => {
  it('CP-RF15: el saldo es exactamente la suma del libro de movimientos', () => {
    const suma = db().movimientos.filter((m) => m.usuarioId === ESTUDIANTE).reduce((t, m) => t + m.puntos, 0)
    expect(saldoConfirmado(db(), ESTUDIANTE)).toBe(suma)
  })

  it('CP-RF18: canjear descuenta saldo y stock y genera un código único con vencimiento', async () => {
    const saldo = saldoConfirmado(db(), ESTUDIANTE)
    const canje = await crearCanje(ESTUDIANTE, 'rw-cafe', 'canje-1')
    expect(canje.codigo).toMatch(/^ECO-[A-Z0-9]{4}-[A-Z0-9]{4}$/)
    expect(canje.venceEn - canje.creadoEn).toBe(72 * 3_600_000)
    expect(saldoConfirmado(db(), ESTUDIANTE)).toBe(saldo - 60)
    expect(db().recompensas.find((r) => r.id === 'rw-cafe')?.stock).toBe(24)
    const repetido = await crearCanje(ESTUDIANTE, 'rw-cafe', 'canje-1')
    expect(repetido.id).toBe(canje.id)
    expect(db().canjes).toHaveLength(1)
  })

  it('RN08: exige saldo suficiente y stock disponible', async () => {
    await expect(crearCanje(ESTUDIANTE, 'rw-termo', 'canje-2')).rejects.toThrow(/Saldo insuficiente/)
    await expect(crearCanje(ESTUDIANTE, 'rw-bolsa', 'canje-3')).rejects.toThrow(/agotada/)
  })

  it('CP-RF20: cancelar devuelve puntos y stock una sola vez', async () => {
    const saldo = saldoConfirmado(db(), ESTUDIANTE)
    const canje = await crearCanje(ESTUDIANTE, 'rw-cafe', 'canje-4')
    await cancelarCanje(ESTUDIANTE, canje.id)
    expect(saldoConfirmado(db(), ESTUDIANTE)).toBe(saldo)
    await expect(cancelarCanje(ESTUDIANTE, canje.id)).rejects.toThrow(/pendiente/)
    expect(db().movimientos.filter((m) => m.referenciaId === canje.id && m.tipo === 'devolucion')).toHaveLength(1)
  })

  it('RN15: al vencer, el canje devuelve puntos y stock', async () => {
    const saldo = saldoConfirmado(db(), ESTUDIANTE)
    const canje = await crearCanje(ESTUDIANTE, 'rw-cafe', 'canje-5')
    db().canjes.find((c) => c.id === canje.id)!.venceEn = Date.now() - 1000
    procesarVencimientos()
    expect(db().canjes.find((c) => c.id === canje.id)?.estado).toBe('vencido')
    expect(saldoConfirmado(db(), ESTUDIANTE)).toBe(saldo)
    expect(db().recompensas.find((r) => r.id === 'rw-cafe')?.stock).toBe(25)
  })

  it('CP-RF19: un código se entrega una sola vez', async () => {
    const canje = await crearCanje(ESTUDIANTE, 'rw-cafe', 'canje-6')
    expect((await entregarCanje(ADMIN, canje.codigo)).estado).toBe('entregado')
    await expect(entregarCanje(ADMIN, canje.codigo)).rejects.toThrow(/ya fue utilizado/)
  })

  it('RN07: un ajuste no puede dejar el saldo en negativo y solo lo hace la administración', async () => {
    await expect(crearAjuste(ADMIN, ESTUDIANTE, -10_000, 'Corrección')).rejects.toThrow(/negativo/)
    await expect(crearAjuste(ESTUDIANTE, ESTUDIANTE, 500, 'Trampa')).rejects.toThrow(/permiso/)
  })

  it('no se aceptan números negativos en el ajuste, el costo ni el stock', async () => {
    await expect(crearAjuste(ADMIN, ESTUDIANTE, -5, 'Restar')).rejects.toThrow(/negativos/)
    const base = { nombre: 'Negativa', descripcion: '', responsable: 'Admin', activa: false, emoji: '🎁', procedencia: 'Campus', tipo: 'beneficio' as const, vigenciaDesde: '2026-01-01', vigenciaHasta: '2026-12-31' }
    await expect(guardarRecompensa(ADMIN, { ...base, costo: -10, stock: 5 })).rejects.toThrow(/negativos/)
    await expect(guardarRecompensa(ADMIN, { ...base, costo: 10, stock: -1 })).rejects.toThrow(/negativos/)
  })

  it('CP-RF17: no se activa una recompensa sin costo positivo o con vigencia incoherente', async () => {
    const base = { nombre: 'Prueba', descripcion: '', stock: 5, responsable: 'Admin', activa: true, emoji: '🎁', procedencia: 'Campus', tipo: 'beneficio' as const }
    await expect(guardarRecompensa(ADMIN, { ...base, costo: 0, vigenciaDesde: '2026-01-01', vigenciaHasta: '2026-12-31' })).rejects.toThrow(/costo/)
    await expect(guardarRecompensa(ADMIN, { ...base, costo: 10, vigenciaDesde: '2026-12-31', vigenciaHasta: '2026-01-01' })).rejects.toThrow(/vigencia/)
  })
})

describe('Aliado (RF17, RF19 — Fase 2)', () => {
  const base = { nombre: 'Postre del día', descripcion: '', costo: 40, stock: 10, vigenciaDesde: '2026-01-01', vigenciaHasta: '2030-12-31', responsable: 'x', activa: true, emoji: '🍰', procedencia: 'x', tipo: 'sorteo' as const }

  it('CP-RF19: el aliado entrega los canjes de sus recompensas y no los de otros', async () => {
    const cafe = await crearCanje(ESTUDIANTE, 'rw-cafe', 'aliado-1') // la semilla vincula el café al aliado
    expect((await entregarCanje(ALIADO, cafe.codigo)).estado).toBe('entregado')
    await crearAjuste(ADMIN, ESTUDIANTE, 100, 'Saldo para la prueba')
    const impresion = await crearCanje(ESTUDIANTE, 'rw-impresion', 'aliado-2')
    await expect(entregarCanje(ALIADO, impresion.codigo)).rejects.toThrow(/otro responsable/)
  })

  it('CP-RF17: el aliado publica recompensas a su nombre y solo edita las suyas', async () => {
    const r = await guardarRecompensa(ALIADO, base)
    expect(r.aliadoId).toBe(ALIADO)
    expect(r.tipo).toBe('beneficio') // un aliado no crea sorteos ni donaciones
    expect(r.procedencia).toBe('Aliado: Cafetería El Roble')
    const termo = db().recompensas.find((x) => x.id === 'rw-termo')!
    await expect(guardarRecompensa(ALIADO, { ...termo, costo: 1 })).rejects.toThrow(/tus recompensas/)
  })

  it('la administración solo vincula recompensas a cuentas de aliado', async () => {
    await expect(guardarRecompensa(ADMIN, { ...base, tipo: 'beneficio', aliadoId: ESTUDIANTE })).rejects.toThrow(/aliado activa/)
    const r = await guardarRecompensa(ADMIN, { ...base, tipo: 'beneficio', aliadoId: ALIADO })
    expect(r.responsable).toBe('Cafetería El Roble')
  })
})

describe('Configuración (RF16, RN04)', () => {
  it('CP-RF16: versionar una categoría no cambia los registros existentes', async () => {
    const { reciclaje } = await registrarReciclaje(datos({ cantidad: 2 }))
    await actualizarCategoria(ADMIN, 'cat-pet', { unidad: 'botella', puntosPorUnidad: 25, minimo: 1, maximo: 20 })
    expect(db().categorias.find((c) => c.id === 'cat-pet')?.version).toBe(2)
    const viejo = db().reciclajes.find((r) => r.id === reciclaje.id)!
    expect(viejo.puntosPorUnidad).toBe(10)
    expect(viejo.categoriaVersion).toBe(1)
    const nuevo = await registrarReciclaje(datos({ cantidad: 2 }))
    expect(nuevo.reciclaje.puntosEstimados).toBe(50)
  })
})

describe('Privacidad (RNF05)', () => {
  it('CP-RNF05: eliminar la cuenta anonimiza datos, borra fotos y conserva el historial', async () => {
    await crearCanje(ESTUDIANTE, 'rw-cafe', 'canje-7')
    const movimientos = db().movimientos.filter((m) => m.usuarioId === ESTUDIANTE).length
    eliminarCuentaLocal(ESTUDIANTE)
    const u = db().usuarios.find((x) => x.id === ESTUDIANTE)!
    expect(u.nombre).toBe('Cuenta eliminada')
    expect(u.correo).toMatch(/^eliminada-.*@anonimo\.invalid$/)
    expect(u.bloqueado && !!u.eliminadoEn).toBe(true)
    expect(db().reciclajes.filter((r) => r.usuarioId === ESTUDIANTE).every((r) => r.foto === '')).toBe(true)
    expect(db().reciclajes.filter((r) => r.usuarioId === ESTUDIANTE).some((r) => r.estado === 'pendiente' || r.estado === 'en_revision')).toBe(false)
    expect(db().canjes.every((c) => c.estado !== 'pendiente')).toBe(true)
    expect(db().movimientos.filter((m) => m.usuarioId === ESTUDIANTE).length).toBeGreaterThan(movimientos) // la devolución del canje
    expect(db().auditoria.some((a) => a.accion === 'Eliminar cuenta (anonimizada)')).toBe(true)
  })

  it('CP-RNF05: solo el titular de una cuenta de usuario puede eliminarla así', () => {
    expect(() => eliminarCuentaLocal(ADMIN)).toThrow(/administración/)
  })

  it('CP-RNF05: la retención borra solo fotos de registros decididos y antiguos', () => {
    const r = db().reciclajes
    r.find((x) => x.id === 'r-001')!.creadoEn = Date.now() - 100 * DIA // validado y antiguo
    r.find((x) => x.id === 'r-004')!.creadoEn = Date.now() - 100 * DIA // pendiente: se conserva
    aplicarRetencionFotos()
    expect(db().reciclajes.find((x) => x.id === 'r-001')?.foto).toBe('')
    expect(db().reciclajes.find((x) => x.id === 'r-004')?.foto).not.toBe('')
    expect(db().reciclajes.find((x) => x.id === 'r-002')?.foto).not.toBe('')
  })
})

describe('Universidades (RN01 ajustada)', () => {
  it('reconoce la universidad por el dominio exacto del correo', () => {
    expect(institucionPorCorreo(db(), 'ana@espol.edu.ec')?.siglas).toBe('ESPOL')
    expect(institucionPorCorreo(db(), 'beto@cu.ucsg.edu.ec')?.siglas).toBe('UCSG')
    expect(institucionPorCorreo(db(), 'luis@UEES.edu.ec')?.siglas).toBe('UEES')
    expect(institucionPorCorreo(db(), 'x@gmail.com')).toBeUndefined()
    expect(institucionPorCorreo(db(), 'x@falso-espol.edu.ec')).toBeUndefined()
  })

  it('cada persona puede poner o quitar su foto de perfil (solo JPEG pequeño)', () => {
    const foto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=='
    expect(accionesLocales.cambiarFotoPerfil(ESTUDIANTE, foto)).toBe(foto)
    expect(db().usuarios.find((u) => u.id === ESTUDIANTE)?.fotoPerfil).toBe(foto)
    expect(() => accionesLocales.cambiarFotoPerfil(ESTUDIANTE, 'data:image/png;base64,iVBOR')).toThrow(/no se puede usar/)
    expect(() => accionesLocales.cambiarFotoPerfil(ESTUDIANTE, 'data:image/jpeg;base64,/9j/' + 'A'.repeat(300000))).toThrow(/no se puede usar/)
    expect(accionesLocales.cambiarFotoPerfil(ESTUDIANTE, '')).toBe('')
  })

  it('cada persona puede cambiar su nombre desde su perfil', () => {
    expect(accionesLocales.cambiarNombre(ESTUDIANTE, '  Valeria   Gómez Ruiz ')).toBe('Valeria Gómez Ruiz')
    expect(db().usuarios.find((u) => u.id === ESTUDIANTE)?.nombre).toBe('Valeria Gómez Ruiz')
    expect(db().auditoria.some((a) => a.accion === 'Cambiar nombre' && a.entidadId === ESTUDIANTE)).toBe(true)
    expect(() => accionesLocales.cambiarNombre(ESTUDIANTE, ' ')).toThrow(/Escribe tu nombre/)
  })

  it('cambiar la contraseña desde el perfil pide la actual', async () => {
    await registrar({ nombre: 'Luis Pérez', correo: 'luis@gmail.com', facultad: '', password: 'Clave2026x', consentimiento: true })
    await iniciarSesion('luis@gmail.com', 'Clave2026x')
    await expect(cambiarPassword('Equivocada1', 'Nueva2026x')).rejects.toThrow(/actual no es correcta/)
    await expect(cambiarPassword('Clave2026x', 'corta')).rejects.toThrow(/8 caracteres/)
    await expect(cambiarPassword('Clave2026x', 'Clave2026x')).rejects.toThrow(/distinta/)
    await cambiarPassword('Clave2026x', 'Nueva2026x')
    await expect(iniciarSesion('luis@gmail.com', 'Clave2026x')).rejects.toThrow(/incorrectos/)
    expect((await iniciarSesion('luis@gmail.com', 'Nueva2026x')).tipo).toBe('ok')
    expect(db().auditoria.some((a) => a.accion === 'Cambiar contraseña')).toBe(true)
  })

  it('CP-RF01: cualquier correo entra como invitado; los de universidad y del personal solo si la administración los creó', async () => {
    expect(correoValido('x@gmail.com')).toBe(true)
    expect(correoValido('sin-arroba')).toBe(false)
    const datos = { nombre: 'Ana Torres', facultad: '', password: 'Clave2026x', consentimiento: true }
    // Correo de universidad o del personal sin crear: no hay registro
    await expect(registrar({ ...datos, correo: 'ana@espol.edu.ec' })).rejects.toThrow(/no está habilitado/)
    await expect(registrar({ ...datos, correo: 'ana@recolector.eco.smart.com' })).rejects.toThrow(/no está habilitado/)
    // Cualquier otro correo entra como invitado, sin facultad
    expect(await registrar({ ...datos, facultad: 'Ingeniería', correo: 'ana@gmail.com' })).toMatchObject({ rol: 'usuario', institucionId: 'inst-invitados', facultad: '', verificado: true })
    // Solo la administración crea correos
    expect(() => crearCuentaInterna__local(ESTUDIANTE, { nombre: '', usuario: 'ana', rol: 'usuario', institucionId: 'inst-espol', facultad: '' })).toThrow(/permiso/)
    const { correo } = crearCuentaInterna__local(ADMIN, { nombre: '', usuario: 'ana.torres', rol: 'usuario', institucionId: 'inst-espol', facultad: 'Ingeniería' })
    expect(correo).toBe('ana.torres@eco.smart.com')
    expect(() => crearCuentaInterna__local(ADMIN, { nombre: '', usuario: 'ana.torres', rol: 'usuario', institucionId: 'inst-espol', facultad: '' })).toThrow(/Ya existe/)
    // Antes de registrarse no puede entrar
    await expect(iniciarSesion(correo, 'Cualquiera1')).rejects.toThrow(/aún no está registrada/)
    const u = await registrar({ ...datos, correo })
    // @eco.smart.com no es de una universidad: queda en Invitados, sin facultad
    expect(u).toMatchObject({ nombre: 'Ana Torres', rol: 'usuario', institucionId: 'inst-invitados', facultad: '', verificado: true })
    await expect(registrar({ ...datos, correo })).rejects.toThrow(/ya está registrada/)
    // También para recolectores, aliados y administradores
    expect(crearCuentaInterna__local(ADMIN, { nombre: '', usuario: 'rosa', rol: 'recolector', institucionId: 'inst-invitados', facultad: '' }).correo).toBe('rosa@recolector.eco.smart.com')
    // Los invitados no llevan facultad
    const { correo: invitado } = crearCuentaInterna__local(ADMIN, { nombre: '', usuario: 'pepe', rol: 'usuario', institucionId: 'inst-invitados', facultad: 'Ingeniería' })
    expect(motorServidor.db().usuarios.find((x) => x.correo === invitado)?.facultad).toBe('')
    // Con el correo de su universidad, el dominio decide la universidad y lleva facultad
    const { correo: deEspol } = crearCuentaInterna__local(ADMIN, { nombre: '', usuario: 'luis.paz@espol.edu.ec', rol: 'usuario', institucionId: 'inst-invitados', facultad: 'Educación' })
    expect(motorServidor.db().usuarios.find((x) => x.correo === deEspol)).toMatchObject({ institucionId: 'inst-espol', facultad: 'Educación' })
    const { correo: deGmail } = crearCuentaInterna__local(ADMIN, { nombre: '', usuario: 'luis.paz@gmail.com', rol: 'usuario', institucionId: 'inst-espol', facultad: 'Educación' })
    expect(motorServidor.db().usuarios.find((x) => x.correo === deGmail)).toMatchObject({ institucionId: 'inst-invitados', facultad: '' })
  })

  it('un dominio pertenece a una sola universidad', async () => {
    await expect(guardarInstitucion(ADMIN, { nombre: 'Otra', siglas: 'OTRA', dominios: ['espol.edu.ec'], activa: true })).rejects.toThrow(/ya pertenece/)
  })
})

describe('Reportes (RF24, RF27)', () => {
  it('CP-RF24: los totales del reporte coinciden con los registros de origen', async () => {
    await cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'validar' }])
    const hoy = new Date().toISOString().slice(0, 10)
    const hace30 = new Date(Date.now() - 30 * DIA).toISOString().slice(0, 10)
    const filtros = { desde: hace30, hasta: hoy, puntoId: 'todos', categoriaId: 'todas', institucionId: 'todas' }
    const reporte = REPORTES.find((r) => r.id === 'reciclajes')!.generar(db(), filtros)
    expect(reporte.filas).toHaveLength(db().reciclajes.length)
    // Concilia con los movimientos que nacen de un reciclaje registrado (la semilla trae historial sin registro)
    const ids = new Set(db().reciclajes.map((r) => r.id))
    const acreditados = db().movimientos.filter((m) => m.tipo === 'reciclaje' && ids.has(m.referenciaId)).reduce((t, m) => t + m.puntos, 0)
    expect(reporte.totales?.puntos).toBe(acreditados)
    expect(REPORTES).toHaveLength(8)
  })

  it('CP-RF22: el reporte de impacto suma cantidad validada × factor de cada material', () => {
    const hoy = new Date().toISOString().slice(0, 10)
    const hace30 = new Date(Date.now() - 30 * DIA).toISOString().slice(0, 10)
    const filtros = { desde: hace30, hasta: hoy, puntoId: 'todos', categoriaId: 'todas', institucionId: 'todas' }
    const reporte = REPORTES.find((r) => r.id === 'impacto')!.generar(db(), filtros)
    const desde = new Date(hace30 + 'T00:00:00').getTime()
    const esperado = db()
      .reciclajes.filter((r) => r.estado === 'validado' && r.creadoEn >= desde)
      .reduce((t, r) => t + (r.cantidadFinal ?? r.cantidadReportada) * db().categorias.find((c) => c.id === r.categoriaId)!.impacto.co2Kg, 0)
    expect(reporte.totales?.co2).toBeCloseTo(esperado, 0)
    expect(reporte.filas.every((f) => Number(f.validados) > 0)).toBe(true)
  })

  it('el filtro por universidad deja fuera a las demás', () => {
    const hoy = new Date().toISOString().slice(0, 10)
    const filtros = { desde: '2020-01-01', hasta: hoy, puntoId: 'todos', categoriaId: 'todas', institucionId: 'inst-espol' }
    expect(REPORTES.find((r) => r.id === 'reciclajes')!.generar(db(), filtros).filas).toHaveLength(0)
    expect(db().usuarios.find((u) => u.id === DIEGO)?.institucionId).toBe('inst-demo')
  })
})

describe('Transacciones del servidor con registros congelados (RNF09)', () => {
  beforeEach(() => {
    motorServidor.cargar(crearDbSemilla(), { congelar: true })
  })

  it('CP-RNF09: registrar un reciclaje no copia las filas existentes y deja el nuevo de solo lectura', async () => {
    const antes = db()
    const total = antes.reciclajes.length
    const { reciclaje } = await registrarReciclaje(datos())
    expect(db().reciclajes).toHaveLength(total + 1)
    expect(antes.reciclajes).toHaveLength(total) // el estado anterior no cambió
    expect(db().reciclajes[0]).toBe(antes.reciclajes[0]) // misma fila, sin copiar
    expect(db().movimientos).toBe(antes.movimientos) // tabla que la acción no tocó
    expect(Object.isFrozen(db().reciclajes.find((r) => r.id === reciclaje.id))).toBe(true)
  })

  it('CP-RNF09: una acción que cambia registros existentes se repite con copia completa', async () => {
    const antes = db()
    const original = antes.reciclajes.find((r) => r.id === 'r-004')!
    const lote = await cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'validar' }])
    expect(lote.validados).toBe(1)
    expect(db().reciclajes.find((r) => r.id === 'r-004')?.estado).toBe('validado')
    expect(original.estado).toBe('pendiente') // la fila de antes sigue intacta
    expect(Object.isFrozen(db().reciclajes.find((r) => r.id === 'r-004'))).toBe(true)
  })

  it('CP-RNF09: una regla que rechaza la acción no deja cambios a medias', async () => {
    const antes = db()
    await expect(cerrarLote(RECOLECTOR, 'p-biblioteca', [{ reciclajeId: 'r-004', accion: 'rechazar' }])).rejects.toThrow(/motivo/)
    expect(db()).toBe(antes)
  })
})
