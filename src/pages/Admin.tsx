import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  INSTITUCION_INVITADOS,
  institucionPorCorreo,
  actualizarCategoria,
  actualizarConfig,
  buscarCanje,
  cambiarBloqueo,
  cambiarRol,
  crearAjuste,
  crearCuentaInterna,
  guardarDominiosInternos,
  obtenerDominiosInternos,
  crearAsignacion,
  desactivarAsignacion,
  entregarCanje,
  guardarPunto,
  crearCategoria,
  eliminarCategoria,
  guardarInstitucion,
  guardarRecompensa,
  reactivarCategoria,
  resolverAlerta,
  hoyIso,
  nombreInstitucion,
  realizarSorteo,
  saldoConfirmado,
  useStore,
} from '../data/store'
import type { DominiosInternos } from '../data/store'
import type { AlertaFraude, Canje, CategoriaResiduo, EstadoPunto, Institucion, PuntoReciclaje, Recompensa, Rol, Usuario } from '../data/types'
import { Alerta, Badge, Campo, Encabezado, EntradaNumero, EstadoBadge, Modal, Stat, Vacio, useAccion } from '../components/ui'
import { VERSION_MODELO } from '../lib/ia-puntaje'
import { ChipCategoria, MapaCampus, Qr, enlaceQr, ImagenReciclaje } from '../components/Visual'
import { FACULTADES, facultadDe } from '../data/analitica'
import { Avatar } from '../components/FotoPerfil'
import { ETIQUETA_CANJE, ETIQUETA_PUNTO, ETIQUETA_RECICLAJE, ETIQUETA_ROL, fmtFecha, fmtFechaHora, fmtNumero, fmtPct, hace } from '../lib/formato'

const DIA = 86_400_000

export function Dashboard() {
  const { db } = useStore()
  const [dias, setDias] = useState(30)
  const [punto, setPunto] = useState('todos')
  const [categoria, setCategoria] = useState('todas')

  const datos = useMemo(() => {
    const desde = Date.now() - dias * DIA
    const rs = db.reciclajes.filter((r) => r.creadoEn >= desde && (punto === 'todos' || r.puntoId === punto) && (categoria === 'todas' || r.categoriaId === categoria))
    const por = (e: string) => rs.filter((r) => r.estado === e).length
    const validados = rs.filter((r) => r.estado === 'validado')
    const puntos = validados.reduce((t, r) => t + r.puntosEstimados, 0)
    const decididos = rs.filter((r) => r.estado === 'validado' || r.estado === 'rechazado')
    const aciertos = decididos.filter((r) => r.categoriaIa === r.categoriaId && r.estado === 'validado').length
    const porCat = db.categorias.map((c) => ({ c, n: rs.filter((r) => r.categoriaId === c.id).length, cant: validados.filter((r) => r.categoriaId === c.id).reduce((t, r) => t + (r.cantidadFinal ?? 0), 0) }))
    const canjes = db.canjes.filter((c) => c.creadoEn >= desde)
    const serie = Array.from({ length: 14 }, (_, i) => {
      const inicio = new Date(Date.now() - (13 - i) * DIA).setHours(0, 0, 0, 0)
      return { dia: inicio, n: rs.filter((r) => r.creadoEn >= inicio && r.creadoEn < inicio + DIA).length }
    })
    return { rs, por, puntos, decididos, aciertos, porCat, canjes, serie, validados }
  }, [db, dias, punto, categoria])

  const max = Math.max(1, ...datos.porCat.map((x) => x.n))
  const maxSerie = Math.max(1, ...datos.serie.map((x) => x.n))
  const usuariosActivos = new Set(datos.rs.map((r) => r.usuarioId)).size

  return (
    <div className="pagina">
      <Encabezado titulo="Dashboard" descripcion="Indicadores conciliables con los registros de origen." />
      {db.alertas.some((x) => x.estado === 'abierta') && (
        <Alerta tono="warn" titulo={`${db.alertas.filter((x) => x.estado === 'abierta').length} alertas antifraude abiertas`}>
          <a href="#/admin/alertas">Revisar alertas →</a>
        </Alerta>
      )}
      <div className="filtros-panel">
        <Campo etiqueta="Periodo">
          {(id) => (
            <select id={id} className="input" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
              <option value={1}>Hoy</option>
              <option value={7}>Últimos 7 días</option>
              <option value={30}>Últimos 30 días</option>
              <option value={365}>Último año</option>
            </select>
          )}
        </Campo>
        <Campo etiqueta="Punto">
          {(id) => (
            <select id={id} className="input" value={punto} onChange={(e) => setPunto(e.target.value)}>
              <option value="todos">Todos</option>
              {db.puntos.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Categoría">
          {(id) => (
            <select id={id} className="input" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="todas">Todas</option>
              {db.categorias.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          )}
        </Campo>
      </div>

      <div className="stats stats-4">
        <Stat etiqueta="Reciclajes registrados" valor={datos.rs.length} nota={`${usuariosActivos} usuarios activos`} tono="acento" />
        <Stat etiqueta="Validados" valor={datos.por('validado')} nota={`${datos.por('rechazado')} rechazados`} />
        <Stat etiqueta="Por validar" valor={datos.por('pendiente') + datos.por('en_revision')} nota={`${datos.por('en_revision')} en revisión`} />
        <Stat etiqueta="EcoPoints otorgados" valor={fmtNumero(datos.puntos)} nota={`${datos.canjes.length} canjes en el periodo`} />
      </div>

      <div className="dash-grid">
        <section className="bloque">
          <div className="bloque-cab">
            <h2>Registros por día</h2>
            <small>Últimos 14 días</small>
          </div>
          <div className="serie" role="img" aria-label="Gráfico de registros por día">
            {datos.serie.map((d) => (
              <div key={d.dia} className="serie-col" title={`${fmtFecha(d.dia)}: ${d.n}`}>
                <span style={{ height: `${(d.n / maxSerie) * 100}%` }}>{d.n > 0 && <i>{d.n}</i>}</span>
                <small>{new Date(d.dia).getDate()}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="bloque">
          <div className="bloque-cab">
            <h2>Precisión de la IA</h2>
            <small className="mono">{VERSION_MODELO}</small>
          </div>
          <div className="ia-dash">
            <div className="medidor medidor-lg" style={{ ['--v' as string]: datos.decididos.length ? datos.aciertos / datos.decididos.length : 0 }}>
              <span>{datos.decididos.length ? fmtPct(datos.aciertos / datos.decididos.length) : '—'}</span>
            </div>
            <p className="nota">
              Coincidencia entre la categoría propuesta por la IA y la validada por el recolector en {datos.decididos.length} registros decididos. Meta de calidad: F1 macro ≥ 85 % (RNF11).
            </p>
          </div>
        </section>

        <section className="bloque dash-ancho">
          <div className="bloque-cab">
            <h2>Por categoría</h2>
          </div>
          <ul className="barras">
            {datos.porCat.map(({ c, n, cant }) => (
              <li key={c.id}>
                <span className="barras-et">{c.nombre}</span>
                <span className="barras-pista">
                  <span style={{ width: `${(n / max) * 100}%`, background: c.color }} />
                </span>
                <span className="barras-val">
                  {n} <small>· {fmtNumero(cant)} {c.unidad} validados</small>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="bloque dash-ancho">
          <div className="bloque-cab">
            <h2>Pendientes por punto</h2>
          </div>
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Tabla (desplázala con las flechas si no cabe)">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Punto</th>
                  <th>Estado</th>
                  <th className="num">Pendientes</th>
                  <th className="num">En revisión</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {db.puntos.map((p) => (
                  <tr key={p.id}>
                    <td>{p.nombre}</td>
                    <td>
                      <EstadoBadge estado={p.estado} etiqueta={ETIQUETA_PUNTO[p.estado]} />
                    </td>
                    <td className="num">{db.reciclajes.filter((r) => r.puntoId === p.id && r.estado === 'pendiente').length}</td>
                    <td className="num">{db.reciclajes.filter((r) => r.puntoId === p.id && r.estado === 'en_revision').length}</td>
                    <td className="num">
                      <a href={`#/rec/punto/${p.id}`}>Validar (excepción)</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}

const PUNTO_VACIO: Omit<PuntoReciclaje, 'id' | 'codigoQr'> = { nombre: '', ubicacion: '', categorias: [], estado: 'activo', visible: true, mapa: { x: 50, y: 50 } }

export function AdminPuntos({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const [editando, setEditando] = useState<(Omit<PuntoReciclaje, 'id' | 'codigoQr'> & { id?: string }) | null>(null)
  const [qr, setQr] = useState<PuntoReciclaje | null>(null)
  const [asignar, setAsignar] = useState<string | null>(null)
  const { error, setError, ejecutar } = useAccion()
  const recolectores = db.usuarios.filter((u) => u.rol === 'recolector' && !u.bloqueado)
  const [nuevaAsig, setNuevaAsig] = useState({ recolectorId: '', desde: hoyIso(), hasta: hoyIso(), horario: 'Lun a Vie, 08:00 a 16:00' })

  async function guardar(e: FormEvent) {
    e.preventDefault()
    const ok = await ejecutar(() => guardarPunto(usuario.id, editando!))
    if (ok) setEditando(null)
  }

  return (
    <div className="pagina">
      <Encabezado
        titulo="Puntos de reciclaje"
        descripcion="Cada punto tiene un QR único que no contiene datos personales."
        acciones={
          <button type="button" className="btn btn-tinta" onClick={() => { setError(null); setEditando({ ...PUNTO_VACIO }) }}>
            + Nuevo punto
          </button>
        }
      />
      <div className="admin-puntos">
        <MapaCampus puntos={db.puntos} />
        <div className="lista-admin">
          {db.puntos.map((p) => {
            const asigs = db.asignaciones.filter((a) => a.puntoId === p.id && a.activa)
            return (
              <article key={p.id} className="admin-punto">
                <div className="ap-cab">
                  <div>
                    <h3>{p.nombre}</h3>
                    <small>{p.ubicacion}</small>
                  </div>
                  <EstadoBadge estado={p.estado} etiqueta={ETIQUETA_PUNTO[p.estado]} />
                </div>
                <div className="chips">
                  {p.categorias.map((id) => {
                    const c = db.categorias.find((x) => x.id === id)!
                    return <ChipCategoria key={id} nombre={c.nombre} color={c.color} />
                  })}
                </div>
                <div className="ap-asig">
                  <small>Recolectores asignados</small>
                  {asigs.length === 0 ? (
                    <span className="txt-warn">Sin recolector: nadie puede validar aquí</span>
                  ) : (
                    asigs.map((a) => (
                      <span key={a.id} className="asig">
                        {db.usuarios.find((u) => u.id === a.recolectorId)?.nombre} · {a.horario} · hasta {fmtFecha(a.hasta)}
                        <button type="button" className="enlace-boton" onClick={() => void ejecutar(() => desactivarAsignacion(usuario.id, a.id))}>Finalizar</button>
                      </span>
                    ))
                  )}
                </div>
                <div className="ap-acciones">
                  <span className="codigo-mono">{p.codigoQr}</span>
                  <button type="button" className="btn btn-linea btn-sm" onClick={() => setQr(p)}>Ver QR</button>
                  <button type="button" className="btn btn-linea btn-sm" onClick={() => { setError(null); setAsignar(p.id); setNuevaAsig((n) => ({ ...n, recolectorId: recolectores[0]?.id ?? '' })) }}>Asignar</button>
                  <button type="button" className="btn btn-fantasma btn-sm" onClick={() => { setError(null); setEditando({ ...p }) }}>Editar</button>
                </div>
              </article>
            )
          })}
        </div>
      </div>
      {error && !editando && !asignar && <Alerta tono="error">{error}</Alerta>}

      <Modal abierto={!!editando} titulo={editando?.id ? 'Editar punto' : 'Nuevo punto'} onCerrar={() => setEditando(null)}>
        {editando && (
          <form className="form" onSubmit={guardar}>
            <Campo etiqueta="Nombre">{(id) => <input id={id} className="input" value={editando.nombre} onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} required />}</Campo>
            <Campo etiqueta="Ubicación">{(id) => <input id={id} className="input" value={editando.ubicacion} onChange={(e) => setEditando({ ...editando, ubicacion: e.target.value })} />}</Campo>
            <Campo etiqueta="Estado">
              {(id) => (
                <select id={id} className="input" value={editando.estado} onChange={(e) => setEditando({ ...editando, estado: e.target.value as EstadoPunto })}>
                  <option value="activo">Activo</option>
                  <option value="mantenimiento">En mantenimiento</option>
                  <option value="inactivo">Inactivo</option>
                </select>
              )}
            </Campo>
            <fieldset className="fieldset">
              <legend>Categorías aceptadas</legend>
              <div className="opciones-cat">
                {db.categorias.filter((c) => c.activa).map((c) => (
                  <label key={c.id} className={`opcion-cat ${editando.categorias.includes(c.id) ? 'sel' : ''}`}>
                    <input
                      type="checkbox"
                      checked={editando.categorias.includes(c.id)}
                      onChange={(e) => setEditando({ ...editando, categorias: e.target.checked ? [...editando.categorias, c.id] : editando.categorias.filter((x) => x !== c.id) })}
                    />
                    <i style={{ background: c.color }} />
                    {c.nombre}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="form-2">
              <Campo etiqueta="Posición en mapa X (0-100)">{(id) => <EntradaNumero id={id} className="input" min={0} max={100} valor={editando.mapa.x} onValor={(n) => setEditando({ ...editando, mapa: { ...editando.mapa, x: n } })} />}</Campo>
              <Campo etiqueta="Posición en mapa Y (0-100)">{(id) => <EntradaNumero id={id} className="input" min={0} max={100} valor={editando.mapa.y} onValor={(n) => setEditando({ ...editando, mapa: { ...editando.mapa, y: n } })} />}</Campo>
            </div>
            <label className="check">
              <input type="checkbox" checked={editando.visible} onChange={(e) => setEditando({ ...editando, visible: e.target.checked })} />
              <span>Visible para los usuarios</span>
            </label>
            {error && <Alerta tono="error">{error}</Alerta>}
            <button className="btn btn-tinta btn-bloque">Guardar</button>
          </form>
        )}
      </Modal>

      <Modal abierto={!!qr} titulo="QR del punto" onCerrar={() => setQr(null)}>
        {qr && (
          <div className="cartel-qr" id="cartel-imprimible">
            <p className="kicker">EcoSmart AI · Punto de reciclaje</p>
            <h3>{qr.nombre}</h3>
            <Qr valor={enlaceQr(qr.codigoQr)} tamano={220} etiqueta={`Código QR del punto ${qr.nombre}`} />
            <span className="codigo-mono codigo-grande">{qr.codigoQr}</span>
            <p className="nota nota-centro">Escanea con la app o ingresa el código manualmente.</p>
            <button type="button" className="btn btn-tinta no-imprimir" onClick={() => window.print()}>Imprimir cartel</button>
          </div>
        )}
      </Modal>

      <Modal abierto={!!asignar} titulo="Asignar recolector" onCerrar={() => setAsignar(null)}>
        {asignar && (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              const ok = await ejecutar(async () => {
                await crearAsignacion(usuario.id, { ...nuevaAsig, puntoId: asignar })
                return true
              })
              if (ok) setAsignar(null)
            }}
          >
            <p className="nota">Punto: <b>{db.puntos.find((p) => p.id === asignar)?.nombre}</b>. Solo una asignación vigente habilita la validación.</p>
            <Campo etiqueta="Recolector">
              {(id) => (
                <select id={id} className="input" value={nuevaAsig.recolectorId} onChange={(e) => setNuevaAsig({ ...nuevaAsig, recolectorId: e.target.value })}>
                  {recolectores.map((r) => (
                    <option key={r.id} value={r.id}>{r.nombre}</option>
                  ))}
                </select>
              )}
            </Campo>
            <div className="form-2">
              <Campo etiqueta="Desde">{(id) => <input id={id} className="input" type="date" value={nuevaAsig.desde} onChange={(e) => setNuevaAsig({ ...nuevaAsig, desde: e.target.value })} />}</Campo>
              <Campo etiqueta="Hasta">{(id) => <input id={id} className="input" type="date" value={nuevaAsig.hasta} onChange={(e) => setNuevaAsig({ ...nuevaAsig, hasta: e.target.value })} />}</Campo>
            </div>
            <Campo etiqueta="Horario">{(id) => <input id={id} className="input" value={nuevaAsig.horario} onChange={(e) => setNuevaAsig({ ...nuevaAsig, horario: e.target.value })} />}</Campo>
            {error && <Alerta tono="error">{error}</Alerta>}
            <button className="btn btn-tinta btn-bloque">Guardar asignación</button>
          </form>
        )}
      </Modal>
    </div>
  )
}

export function AdminCategorias({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const [sel, setSel] = useState<CategoriaResiduo | null>(null)
  const [nueva, setNueva] = useState<Omit<CategoriaResiduo, 'id' | 'version' | 'activa'> | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [cfg, setCfg] = useState(db.config)
  const [okCfg, setOkCfg] = useState(false)
  const { error, setError, ejecutar } = useAccion()
  const accCfg = useAccion()

  return (
    <div className="pagina">
      <Encabezado
        titulo="Categorías y reglas"
        descripcion="Los cambios aplican solo a registros nuevos; cada versión queda auditada."
        acciones={
          <button
            type="button"
            className="btn btn-tinta"
            onClick={() => {
              setError(null)
              setNueva({ nombre: '', descripcion: '', unidad: 'unidad', puntosPorUnidad: 5, minimo: 1, maximo: 10, color: '#3d7a5c', impacto: { co2Kg: 0, aguaL: 0, energiaKwh: 0 } })
            }}
          >
            + Nueva categoría
          </button>
        }
      />
      {aviso && <Alerta tono="ok">{aviso}</Alerta>}
      {error && !sel && !nueva && <Alerta tono="error">{error}</Alerta>}
      <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Tabla (desplázala con las flechas si no cabe)">
        <table className="tabla">
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Unidad</th>
              <th className="num">Pts / unidad</th>
              <th className="num">Límites</th>
              <th className="num">Versión</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {db.categorias.map((c) => (
              <tr key={c.id} className={c.activa ? '' : 'fila-inactiva'}>
                <td>
                  <ChipCategoria nombre={c.nombre} color={c.color} />
                  {c.descripcion && (
                    <>
                      <br />
                      <small className="txt-muted">{c.descripcion}</small>
                    </>
                  )}
                </td>
                <td>{c.unidad}</td>
                <td className="num">{c.puntosPorUnidad}</td>
                <td className="num">{c.minimo} – {c.maximo}</td>
                <td className="num">v{c.version}</td>
                <td>{c.activa ? <Badge tono="ok">Activa</Badge> : <Badge>Eliminada</Badge>}</td>
                <td className="num acciones-fila">
                  {c.activa ? (
                    <>
                      <button type="button" className="btn btn-fantasma btn-sm" onClick={() => { setError(null); setSel({ ...c }) }}>Editar</button>
                      <button
                        type="button"
                        className="btn btn-fantasma btn-sm txt-error"
                        onClick={async () => {
                          const puntos = db.puntos.filter((p) => p.categorias.includes(c.id)).length
                          if (!confirm(`¿Eliminar "${c.nombre}"? Dejará de aceptarse${puntos ? ` en ${puntos} punto(s)` : ''}. Los registros anteriores se conservan.`)) return
                          setAviso(null)
                          const r = await ejecutar(() => eliminarCategoria(usuario.id, c.id))
                          if (r) setAviso(`"${c.nombre}" eliminada. Su historial se conserva y puedes reactivarla cuando quieras.`)
                        }}
                      >
                        Eliminar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-linea btn-sm"
                      onClick={async () => {
                        setAviso(null)
                        const r = await ejecutar(async () => {
                          await reactivarCategoria(usuario.id, c.id)
                          return true
                        })
                        if (r) setAviso(`"${c.nombre}" reactivada. Agrégala a los puntos que deban recibirla desde "Puntos y QR".`)
                      }}
                    >
                      Reactivar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="bloque">
        <h2 className="h-bloque">Parámetros de la línea base</h2>
        <form
          className="form form-grid"
          onSubmit={async (e) => {
            e.preventDefault()
            setOkCfg(false)
            const ok = await accCfg.ejecutar(async () => {
              await actualizarConfig(usuario.id, { topeDiario: cfg.topeDiario, umbralConfianza: cfg.umbralConfianza, horasVencimientoCanje: cfg.horasVencimientoCanje, revisionDesdeCantidad: cfg.revisionDesdeCantidad ?? 5 })
              return true
            })
            if (ok) setOkCfg(true)
          }}
        >
          <Campo etiqueta="Tope diario por usuario">{(id) => <EntradaNumero id={id} className="input" min={1} valor={cfg.topeDiario} onValor={(n) => setCfg({ ...cfg, topeDiario: n })} />}</Campo>
          <Campo etiqueta="Umbral de confianza IA (%)">{(id) => <EntradaNumero id={id} className="input" min={1} max={99} valor={Math.round(cfg.umbralConfianza * 100)} onValor={(n) => setCfg({ ...cfg, umbralConfianza: n / 100 })} />}</Campo>
          <Campo etiqueta="Revisar con la foto si reporta más de (unidades)">{(id) => <EntradaNumero id={id} className="input" min={1} step={1} valor={cfg.revisionDesdeCantidad ?? 5} onValor={(n) => setCfg({ ...cfg, revisionDesdeCantidad: n })} />}</Campo>
          <Campo etiqueta="Vencimiento de canje (horas)">{(id) => <EntradaNumero id={id} className="input" min={1} valor={cfg.horasVencimientoCanje} onValor={(n) => setCfg({ ...cfg, horasVencimientoCanje: n })} />}</Campo>
          <div className="form-grid-fin">
            <button className="btn btn-tinta">Guardar parámetros</button>
            {okCfg && <span className="txt-ok">Guardado y auditado</span>}
          </div>
          {accCfg.error && <Alerta tono="error">{accCfg.error}</Alerta>}
        </form>
        <p className="nota">Retención de fotos: {db.config.diasRetencionFotos} días · Universidades y dominios de correo: <a href="#/admin/instituciones">gestionar</a></p>
      </section>

      <Modal abierto={!!nueva} titulo="Nueva categoría" onCerrar={() => setNueva(null)}>
        {nueva && (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              setAviso(null)
              const c = await ejecutar(() => crearCategoria(usuario.id, nueva))
              if (c) {
                setNueva(null)
                setAviso(`"${c.nombre}" creada. Agrégala a los puntos que deban recibirla desde "Puntos y QR".`)
              }
            }}
          >
            <div className="form-2 form-2-emoji">
              <Campo etiqueta="Color">{(id) => <input id={id} className="input input-color" type="color" value={nueva.color} onChange={(e) => setNueva({ ...nueva, color: e.target.value })} />}</Campo>
              <Campo etiqueta="Nombre">{(id) => <input id={id} className="input" value={nueva.nombre} onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} placeholder="Ej.: Pilas y baterías" required />}</Campo>
            </div>
            <Campo etiqueta="Qué incluye" ayuda="Se muestra al usuario al reciclar.">
              {(id, d) => <input id={id} aria-describedby={d} className="input" value={nueva.descripcion ?? ''} onChange={(e) => setNueva({ ...nueva, descripcion: e.target.value })} />}
            </Campo>
            <div className="form-2">
              <Campo etiqueta="Unidad de medida">{(id) => <input id={id} className="input" value={nueva.unidad} onChange={(e) => setNueva({ ...nueva, unidad: e.target.value })} />}</Campo>
              <Campo etiqueta="Puntos por unidad">{(id) => <EntradaNumero id={id} className="input" step="0.5" valor={nueva.puntosPorUnidad} onValor={(n) => setNueva({ ...nueva, puntosPorUnidad: n })} />}</Campo>
            </div>
            <div className="form-2">
              <Campo etiqueta="Mínimo por registro">{(id) => <EntradaNumero id={id} className="input" step="0.5" valor={nueva.minimo} onValor={(n) => setNueva({ ...nueva, minimo: n })} />}</Campo>
              <Campo etiqueta="Máximo por registro">{(id) => <EntradaNumero id={id} className="input" step="0.5" valor={nueva.maximo} onValor={(n) => setNueva({ ...nueva, maximo: n })} />}</Campo>
            </div>
            <Alerta tono="info">
              La IA aún no conoce esta categoría: el usuario podrá elegirla a mano y su registro irá a revisión del recolector hasta que se entrene el modelo.
            </Alerta>
            {error && <Alerta tono="error">{error}</Alerta>}
            <button className="btn btn-tinta btn-bloque">Crear categoría</button>
          </form>
        )}
      </Modal>

      <Modal abierto={!!sel} titulo={`Editar ${sel?.nombre ?? ''}`} onCerrar={() => setSel(null)}>
        {sel && (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              const ok = await ejecutar(() => actualizarCategoria(usuario.id, sel.id, sel))
              if (ok) setSel(null)
            }}
          >
            <Campo etiqueta="Qué incluye" ayuda="Se muestra al usuario para que sepa qué residuos van en esta categoría.">
              {(id, d) => <input id={id} aria-describedby={d} className="input" value={sel.descripcion ?? ''} onChange={(e) => setSel({ ...sel, descripcion: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Unidad de medida">{(id) => <input id={id} className="input" value={sel.unidad} onChange={(e) => setSel({ ...sel, unidad: e.target.value })} />}</Campo>
            <Campo etiqueta="Puntos por unidad">{(id) => <EntradaNumero id={id} className="input" step="0.5" valor={sel.puntosPorUnidad} onValor={(n) => setSel({ ...sel, puntosPorUnidad: n })} />}</Campo>
            <div className="form-2">
              <Campo etiqueta="Mínimo">{(id) => <EntradaNumero id={id} className="input" step="0.5" valor={sel.minimo} onValor={(n) => setSel({ ...sel, minimo: n })} />}</Campo>
              <Campo etiqueta="Máximo">{(id) => <EntradaNumero id={id} className="input" step="0.5" valor={sel.maximo} onValor={(n) => setSel({ ...sel, maximo: n })} />}</Campo>
            </div>
            <Alerta tono="info">Se creará la versión v{sel.version + 1}. Los registros existentes conservan la tarifa con la que se crearon.</Alerta>
            {error && <Alerta tono="error">{error}</Alerta>}
            <button className="btn btn-tinta btn-bloque">Guardar nueva versión</button>
          </form>
        )}
      </Modal>
    </div>
  )
}

export function AdminRecompensas({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const [ed, setEd] = useState<(Omit<Recompensa, 'id'> & { id?: string }) | null>(null)
  const { error, setError, ejecutar } = useAccion()
  const esAliado = usuario.rol === 'aliado'
  const aliados = db.usuarios.filter((u) => u.rol === 'aliado' && !u.bloqueado)
  const lista = esAliado ? db.recompensas.filter((r) => r.aliadoId === usuario.id) : db.recompensas
  const vacia: Omit<Recompensa, 'id'> = esAliado
    ? { nombre: '', descripcion: '', costo: 60, stock: 10, vigenciaDesde: hoyIso(), vigenciaHasta: hoyIso(), responsable: usuario.nombre, activa: true, emoji: '🎁', procedencia: `Aliado: ${usuario.nombre}`, tipo: 'beneficio', aliadoId: usuario.id }
    : { nombre: '', descripcion: '', costo: 100, stock: 10, vigenciaDesde: hoyIso(), vigenciaHasta: hoyIso(), responsable: 'Administración', activa: true, emoji: '🎁', procedencia: 'Gestión Ambiental del campus', tipo: 'beneficio' }

  return (
    <div className="pagina">
      <Encabezado
        titulo={esAliado ? 'Mis recompensas' : 'Recompensas'}
        descripcion={esAliado ? 'Publica los beneficios que entregas en tu local. Una recompensa solo se activa con costo positivo, stock válido y vigencia coherente.' : 'Una recompensa solo se activa con costo positivo, stock válido y vigencia coherente.'}
        acciones={<button type="button" className="btn btn-tinta" onClick={() => { setError(null); setEd(vacia) }}>+ Nueva recompensa</button>}
      />
      {esAliado && lista.length === 0 && <Vacio titulo="Aún no publicas recompensas">Crea la primera: aparecerá en el catálogo de los estudiantes.</Vacio>}
      <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Tabla (desplázala con las flechas si no cabe)">
        <table className="tabla">
          <thead>
            <tr>
              <th>Recompensa</th>
              <th className="num">Costo</th>
              <th className="num">Stock</th>
              <th>Vigencia</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((r) => (
              <tr key={r.id}>
                <td>
                  <span aria-hidden="true">{r.emoji}</span> {r.nombre}
                  <br />
                  <small className="txt-muted">
                    {r.procedencia}
                    {r.tipo !== 'beneficio' ? ` · ${r.tipo === 'sorteo' ? 'Sorteo' : 'Donación'}` : ''}
                    {!esAliado && ` · Entrega: ${r.responsable}`}
                  </small>
                </td>
                <td className="num">{r.costo}</td>
                <td className="num">{r.stock === 0 ? <Badge tono="warn">Agotado</Badge> : r.stock}</td>
                <td>{fmtFecha(r.vigenciaDesde)} – {fmtFecha(r.vigenciaHasta)}</td>
                <td>{r.activa ? <Badge tono="ok">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                <td className="num">
                  {!esAliado && r.tipo === 'sorteo' && !r.sorteoRealizado && (
                    <button
                      type="button"
                      className="btn btn-acento btn-sm"
                      onClick={async () => {
                        if (!confirm(`¿Realizar el sorteo de "${r.nombre}" ahora?`)) return
                        const res = await ejecutar(() => realizarSorteo(usuario.id, r.id))
                        if (res) alert(`Ganador: ${res.ganador.nombre} (boleto ${res.boleto.codigo}) entre ${res.participantes} participantes.`)
                      }}
                    >
                      Sortear
                    </button>
                  )}{' '}
                  <button type="button" className="btn btn-fantasma btn-sm" onClick={() => { setError(null); setEd({ ...r }) }}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && !ed && <Alerta tono="error">{error}</Alerta>}
      <Modal abierto={!!ed} titulo={ed?.id ? 'Editar recompensa' : 'Nueva recompensa'} onCerrar={() => setEd(null)}>
        {ed && (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              const ok = await ejecutar(() => guardarRecompensa(usuario.id, ed))
              if (ok) setEd(null)
            }}
          >
            <div className="form-2 form-2-emoji">
              <Campo etiqueta="Ícono">{(id) => <input id={id} className="input" value={ed.emoji} maxLength={4} onChange={(e) => setEd({ ...ed, emoji: e.target.value })} />}</Campo>
              <Campo etiqueta="Nombre">{(id) => <input id={id} className="input" value={ed.nombre} onChange={(e) => setEd({ ...ed, nombre: e.target.value })} required />}</Campo>
            </div>
            <Campo etiqueta="Descripción">{(id) => <textarea id={id} className="input" rows={2} value={ed.descripcion} onChange={(e) => setEd({ ...ed, descripcion: e.target.value })} />}</Campo>
            {!esAliado && <div className="form-2">
              <Campo etiqueta="Tipo">
                {(id) => (
                  <select id={id} className="input" value={ed.tipo} onChange={(e) => setEd({ ...ed, tipo: e.target.value as Recompensa['tipo'] })}>
                    <option value="beneficio">Beneficio en el campus</option>
                    <option value="sorteo">Sorteo interno</option>
                    <option value="donacion">Donación a proyecto</option>
                  </select>
                )}
              </Campo>
              <Campo etiqueta="Procedencia">{(id) => <input id={id} className="input" value={ed.procedencia} onChange={(e) => setEd({ ...ed, procedencia: e.target.value })} />}</Campo>
            </div>}
            <div className="form-2">
              <Campo etiqueta="Costo (EcoPoints)">{(id) => <EntradaNumero id={id} className="input" valor={ed.costo} onValor={(n) => setEd({ ...ed, costo: n })} />}</Campo>
              <Campo etiqueta="Stock">{(id) => <EntradaNumero id={id} className="input" valor={ed.stock} onValor={(n) => setEd({ ...ed, stock: n })} />}</Campo>
            </div>
            <div className="form-2">
              <Campo etiqueta="Vigente desde">{(id) => <input id={id} className="input" type="date" value={ed.vigenciaDesde} onChange={(e) => setEd({ ...ed, vigenciaDesde: e.target.value })} />}</Campo>
              <Campo etiqueta="Vigente hasta">{(id) => <input id={id} className="input" type="date" value={ed.vigenciaHasta} onChange={(e) => setEd({ ...ed, vigenciaHasta: e.target.value })} />}</Campo>
            </div>
            {!esAliado && (
              <Campo etiqueta="Quién entrega el premio" ayuda="Si lo entrega un aliado, solo esa cuenta podrá validar sus códigos.">
                {(id, d) => (
                  <select
                    id={id}
                    aria-describedby={d}
                    className="input"
                    value={ed.aliadoId ?? ''}
                    onChange={(e) => {
                      const a = aliados.find((x) => x.id === e.target.value)
                      setEd({ ...ed, aliadoId: a?.id, responsable: a ? a.nombre : 'Administración', procedencia: a ? `Aliado: ${a.nombre}` : ed.procedencia.startsWith('Aliado:') ? 'Gestión Ambiental del campus' : ed.procedencia })
                    }}
                  >
                    <option value="">Administración</option>
                    {aliados.map((a) => (
                      <option key={a.id} value={a.id}>{a.nombre} (aliado)</option>
                    ))}
                  </select>
                )}
              </Campo>
            )}
            <label className="check">
              <input type="checkbox" checked={ed.activa} onChange={(e) => setEd({ ...ed, activa: e.target.checked })} />
              <span>Activa en el catálogo</span>
            </label>
            {error && <Alerta tono="error">{error}</Alerta>}
            <button className="btn btn-tinta btn-bloque">Guardar</button>
          </form>
        )}
      </Modal>
    </div>
  )
}

export function Entregas({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const esAliado = usuario.rol === 'aliado'
  const mias = new Set(db.recompensas.filter((r) => !esAliado || r.aliadoId === usuario.id).map((r) => r.id))
  const [codigo, setCodigo] = useState('')
  const [canje, setCanje] = useState<Canje | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const { error, setError, ejecutar } = useAccion()
  const actual = canje ? db.canjes.find((c) => c.id === canje.id) ?? canje : null
  const rw = actual && db.recompensas.find((r) => r.id === actual.recompensaId)
  const dueno = actual && db.usuarios.find((u) => u.id === actual.usuarioId)
  const recientes = db.canjes.filter((c) => c.estado === 'entregado' && mias.has(c.recompensaId)).sort((a, b) => (b.entregadoEn ?? 0) - (a.entregadoEn ?? 0)).slice(0, 6)

  return (
    <div className="pagina pagina-media">
      <Encabezado titulo="Entrega de recompensas" descripcion="Valida el código que presenta el usuario. Cada código se usa una sola vez." />
      <form
        className="bloque form form-linea"
        onSubmit={async (e) => {
          e.preventDefault()
          setOk(null)
          const c = await ejecutar(() => {
            const encontrado = buscarCanje(codigo)
            if (!mias.has(encontrado.recompensaId)) throw new Error('Este código corresponde a una recompensa que entrega otro responsable.')
            return encontrado
          })
          setCanje(c ?? null)
        }}
      >
        <Campo etiqueta="Código de canje">{(id) => <input id={id} className="input input-mono input-codigo" placeholder="ECO-XXXX-XXXX" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} />}</Campo>
        <button className="btn btn-tinta">Validar código</button>
      </form>
      {error && <Alerta tono="error">{error}</Alerta>}
      {ok && <Alerta tono="ok" titulo="Entregado">{ok}</Alerta>}
      {actual && rw && (
        <section className="bloque entrega">
          <span className="entrega-emoji" aria-hidden="true">{rw.emoji}</span>
          <div className="entrega-info">
            <h2>{rw.nombre}</h2>
            <dl className="dl">
              <dt>Usuario</dt>
              <dd>{dueno?.nombre}{dueno?.correo ? ` · ${dueno.correo}` : ''}</dd>
              <dt>Estado</dt>
              <dd><EstadoBadge estado={actual.estado} etiqueta={ETIQUETA_CANJE[actual.estado]} /></dd>
              <dt>Vence</dt>
              <dd>{fmtFechaHora(actual.venceEn)}</dd>
            </dl>
          </div>
          {actual.estado === 'pendiente' && (
            <button
              type="button"
              className="btn btn-acento btn-lg"
              onClick={async () => {
                const c = await ejecutar(() => entregarCanje(usuario.id, actual.codigo))
                if (c) {
                  setOk(`${rw.nombre} entregado a ${dueno?.nombre}. El código ya no puede reutilizarse.`)
                  setCodigo('')
                  setError(null)
                }
              }}
            >
              Marcar como entregado
            </button>
          )}
        </section>
      )}
      <section className="bloque">
        <h2 className="h-bloque">Últimas entregas</h2>
        {recientes.length === 0 ? (
          <p className="nota">Aún no hay entregas.</p>
        ) : (
          <ul className="lista-simple">
            {recientes.map((c) => (
              <li key={c.id}>
                <span className="codigo-mono">{c.codigo}</span>
                <span>{db.recompensas.find((r) => r.id === c.recompensaId)?.nombre}</span>
                <small>{hace(c.entregadoEn ?? 0)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export function AdminUsuarios({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const [busqueda, setBusqueda] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const [ajuste, setAjuste] = useState({ puntos: 0, motivo: '' })
  const { error, setError, ejecutar } = useAccion()
  const lista = db.usuarios.filter((u) => `${u.nombre} ${u.correo}`.toLowerCase().includes(busqueda.toLowerCase()))
  const u = db.usuarios.find((x) => x.id === sel)
  const [creando, setCreando] = useState(false)

  return (
    <div className="pagina">
      <Encabezado
        titulo="Usuarios"
        descripcion="Cualquier persona puede registrarse como invitada con su correo. Los correos de estudiantes de una universidad y del personal (recolectores, aliados y administradores) los crea la administración aquí. Bloquear una cuenta revoca sus sesiones sin borrar el historial."
        acciones={
          <button type="button" className="btn btn-tinta" onClick={() => setCreando(true)}>
            + Crear cuenta
          </button>
        }
      />
      {creando && <CrearCuentaInterna onCerrar={() => setCreando(false)} />}
      <input className="input buscador" placeholder="Buscar por nombre o correo" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar usuarios" />
      <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Tabla (desplázala con las flechas si no cabe)">
        <table className="tabla">
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Universidad</th>
              <th>Rol</th>
              <th>Estado</th>
              <th className="num">Saldo</th>
              <th className="num">Reciclajes</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((x) => (
              <tr key={x.id}>
                <td>
                  <div className="persona-celda">
                    <Avatar usuario={x} />
                    <div>
                      <b>{x.nombre}</b>
                      <br />
                      <small className="txt-muted">{x.correo}</small>
                    </div>
                  </div>
                </td>
                <td>{nombreInstitucion(db, x.institucionId)}</td>
                <td>{ETIQUETA_ROL[x.rol]}</td>
                <td>{x.eliminadoEn ? <Badge>Eliminada</Badge> : x.bloqueado ? <Badge tono="error">Bloqueado</Badge> : x.verificado ? <Badge tono="ok">Activo</Badge> : <Badge tono="warn">Pendiente de registro</Badge>}</td>
                <td className="num">{x.rol === 'usuario' ? fmtNumero(saldoConfirmado(db, x.id)) : '—'}</td>
                <td className="num">{db.reciclajes.filter((r) => r.usuarioId === x.id).length}</td>
                <td className="num">
                  <button type="button" className="btn btn-fantasma btn-sm" onClick={() => { setError(null); setMotivo(''); setAjuste({ puntos: 0, motivo: '' }); setSel(x.id) }}>Gestionar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal abierto={!!u} titulo={u?.nombre ?? ''} onCerrar={() => setSel(null)}>
        {u && (
          <div className="form">
            <div className="persona-celda">
              <Avatar usuario={u} grande />
              <p className="nota">{u.correo}{facultadDe(u) && ` · ${facultadDe(u)}`}</p>
            </div>
            {error && <Alerta tono="error">{error}</Alerta>}
            <Campo etiqueta="Rol" ayuda="Cambiar el rol revoca las sesiones abiertas del usuario.">
              {(id, d) => (
                <select id={id} aria-describedby={d} className="input" value={u.rol} disabled={u.id === usuario.id} onChange={(e) => void ejecutar(() => cambiarRol(usuario.id, u.id, e.target.value as Rol))}>
                  <option value="usuario">Usuario</option>
                  <option value="recolector">Recolector</option>
                  <option value="admin">Administrador</option>
                  <option value="aliado">Aliado (entrega recompensas)</option>
                </select>
              )}
            </Campo>
            <fieldset className="fieldset">
              <legend>{u.bloqueado ? 'Desbloquear cuenta' : 'Bloquear cuenta'}</legend>
              <div className="form-linea">
                <input className="input" placeholder="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo del bloqueo" />
                <button type="button" className={`btn ${u.bloqueado ? 'btn-tinta' : 'btn-peligro'}`} disabled={u.id === usuario.id} onClick={() => void ejecutar(() => cambiarBloqueo(usuario.id, u.id, !u.bloqueado, motivo))}>
                  {u.bloqueado ? 'Desbloquear' : 'Bloquear'}
                </button>
              </div>
            </fieldset>
            {u.rol === 'usuario' && (
              <fieldset className="fieldset">
                <legend>Ajuste de EcoPoints</legend>
                <p className="nota">Saldo actual: {fmtNumero(saldoConfirmado(db, u.id))} pts. El ajuste se agrega al libro; no modifica movimientos anteriores.</p>
                <div className="form-linea">
                  <EntradaNumero className="input input-num" valor={ajuste.puntos} onValor={(n) => setAjuste({ ...ajuste, puntos: n })} aria-label="Puntos del ajuste" />
                  <input className="input" placeholder="Motivo del ajuste" value={ajuste.motivo} onChange={(e) => setAjuste({ ...ajuste, motivo: e.target.value })} aria-label="Motivo del ajuste" />
                  <button type="button" className="btn btn-tinta" onClick={async () => { const ok = await ejecutar(async () => { await crearAjuste(usuario.id, u.id, ajuste.puntos, ajuste.motivo); return true }); if (ok) setAjuste({ puntos: 0, motivo: '' }) }}>Aplicar</button>
                </div>
              </fieldset>
            )}
            <h3 className="h-bloque">Últimos reciclajes</h3>
            <ul className="lista-simple">
              {db.reciclajes.filter((r) => r.usuarioId === u.id).slice(-5).reverse().map((r) => (
                <li key={r.id}>
                  <span>{db.categorias.find((c) => c.id === r.categoriaId)?.nombre}</span>
                  <EstadoBadge estado={r.estado} etiqueta={ETIQUETA_RECICLAJE[r.estado]} />
                  <small>{hace(r.creadoEn)}</small>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </div>
  )
}

export function Auditoria() {
  const { db } = useStore()
  const [entidad, setEntidad] = useState('todas')
  const entidades = [...new Set(db.auditoria.map((a) => a.entidad))]
  const lista = db.auditoria.filter((a) => entidad === 'todas' || a.entidad === entidad).slice().reverse()
  return (
    <div className="pagina">
      <Encabezado titulo="Auditoría" descripcion="Registro inmutable: ningún evento se puede editar ni borrar." />
      <div className="filtros" role="group" aria-label="Filtrar por entidad">
        <button type="button" className={`filtro ${entidad === 'todas' ? 'activo' : ''}`} onClick={() => setEntidad('todas')}>Todas</button>
        {entidades.map((e) => (
          <button key={e} type="button" className={`filtro ${entidad === e ? 'activo' : ''}`} onClick={() => setEntidad(e)}>{e}</button>
        ))}
      </div>
      {lista.length === 0 ? (
        <Vacio titulo="Sin eventos" />
      ) : (
        <ol className="auditoria">
          {lista.map((a) => (
            <li key={a.id}>
              <time>{fmtFechaHora(a.creadoEn)}</time>
              <div>
                <b>{a.accion}</b> <span className="badge badge-neutral mono">{a.entidad}</span>
                <p>{a.detalle}</p>
                <small>por {a.actorNombre}</small>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function AdminInstituciones({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const [ed, setEd] = useState<(Omit<Institucion, 'id' | 'dominios'> & { id?: string; dominiosTexto: string }) | null>(null)
  const { error, setError, ejecutar } = useAccion()

  return (
    <div className="pagina">
      <Encabezado
        titulo="Universidades"
        descripcion="Universidades del programa, para el EcoRanking. Los correos con el dominio de una universidad solo entran si la administración los creó."
        acciones={
          <button type="button" className="btn btn-tinta" onClick={() => { setError(null); setEd({ nombre: '', siglas: '', dominiosTexto: '', activa: true }) }}>
            + Agregar universidad
          </button>
        }
      />
      <div className="instituciones">
        {db.instituciones.map((i) => {
          const usuarios = db.usuarios.filter((u) => u.institucionId === i.id)
          const ids = new Set(usuarios.map((u) => u.id))
          const reciclajes = db.reciclajes.filter((r) => ids.has(r.usuarioId) && r.estado === 'validado').length
          return (
            <article key={i.id} className={`institucion ${i.activa ? '' : 'institucion-off'}`}>
              <div className="inst-cab">
                <span className="inst-siglas">{i.siglas}</span>
                {i.activa ? <Badge tono="ok">Activa</Badge> : <Badge>Inactiva</Badge>}
              </div>
              <h3>{i.nombre}</h3>
              <div className="chips">
                {i.dominios.map((x) => (
                  <span key={x} className="codigo-mono">@{x}</span>
                ))}
              </div>
              <div className="inst-nums">
                <span>
                  <b>{usuarios.filter((u) => u.rol === 'usuario').length}</b> usuarios
                </span>
                <span>
                  <b>{reciclajes}</b> reciclajes validados
                </span>
              </div>
              <button type="button" className="btn btn-fantasma btn-sm" onClick={() => { setError(null); setEd({ ...i, dominiosTexto: i.dominios.join(', ') }) }}>
                Editar
              </button>
            </article>
          )
        })}
      </div>
      <p className="nota">Desactivar una universidad impide nuevos registros con sus dominios; las cuentas existentes y su historial se conservan.</p>

      <Modal abierto={!!ed} titulo={ed?.id ? 'Editar universidad' : 'Agregar universidad'} onCerrar={() => setEd(null)}>
        {ed && (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              const ok = await ejecutar(() => guardarInstitucion(usuario.id, { id: ed.id, nombre: ed.nombre, siglas: ed.siglas, activa: ed.activa, dominios: ed.dominiosTexto.split(/[\s,;]+/) }))
              if (ok) setEd(null)
            }}
          >
            <Campo etiqueta="Nombre">{(id) => <input id={id} className="input" value={ed.nombre} onChange={(e) => setEd({ ...ed, nombre: e.target.value })} placeholder="Escuela Superior Politécnica del Litoral" required />}</Campo>
            <Campo etiqueta="Siglas">{(id) => <input id={id} className="input" value={ed.siglas} onChange={(e) => setEd({ ...ed, siglas: e.target.value })} placeholder="ESPOL" required />}</Campo>
            {ed.id === INSTITUCION_INVITADOS ? (
              <p className="nota">Invitados agrupa a las personas que no pertenecen a ninguna universidad.</p>
            ) : (
              <Campo etiqueta="Dominios de correo (opcional)" ayuda="Los correos con estos dominios solo pueden registrarse si la administración los creó. Separa con comas, por ejemplo: ucsg.edu.ec">
                {(id, d) => <input id={id} aria-describedby={d} className="input input-mono" value={ed.dominiosTexto} onChange={(e) => setEd({ ...ed, dominiosTexto: e.target.value })} placeholder="espol.edu.ec" />}
              </Campo>
            )}
            <label className="check">
              <input type="checkbox" checked={ed.activa} onChange={(e) => setEd({ ...ed, activa: e.target.checked })} />
              <span>Activa: acepta nuevos registros</span>
            </label>
            {error && <Alerta tono="error">{error}</Alerta>}
            <button className="btn btn-tinta btn-bloque">Guardar</button>
          </form>
        )}
      </Modal>
    </div>
  )
}

const ETIQUETA_ALERTA: Record<AlertaFraude['estado'], string> = { abierta: 'Abierta', resuelta: 'Resuelta', descartada: 'Descartada' }

export function AdminAlertas({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const [filtro, setFiltro] = useState<'abierta' | 'cerradas' | 'todas'>('abierta')
  const [sel, setSel] = useState<{ alerta: AlertaFraude; estado: 'resuelta' | 'descartada' } | null>(null)
  const [nota, setNota] = useState('')
  const { error, setError, ejecutar } = useAccion()
  const lista = [...db.alertas]
    .filter((a) => filtro === 'todas' || (filtro === 'abierta' ? a.estado === 'abierta' : a.estado !== 'abierta'))
    .sort((a, b) => b.creadoEn - a.creadoEn)
  const abiertas = db.alertas.filter((a) => a.estado === 'abierta').length

  return (
    <div className="pagina">
      <Encabezado
        titulo="Alertas antifraude"
        descripcion="El sistema marca comportamientos sospechosos. Una alerta no sanciona a nadie: revisa la evidencia y decide."
      />
      <div className="tabs" role="tablist" aria-label="Estado">
        <button role="tab" aria-selected={filtro === 'abierta'} className={filtro === 'abierta' ? 'activo' : ''} onClick={() => setFiltro('abierta')}>
          Abiertas <span className="tab-num">{abiertas}</span>
        </button>
        <button role="tab" aria-selected={filtro === 'cerradas'} className={filtro === 'cerradas' ? 'activo' : ''} onClick={() => setFiltro('cerradas')}>Resueltas</button>
        <button role="tab" aria-selected={filtro === 'todas'} className={filtro === 'todas' ? 'activo' : ''} onClick={() => setFiltro('todas')}>Todas</button>
      </div>

      {lista.length === 0 ? (
        <Vacio titulo={filtro === 'abierta' ? 'No hay alertas abiertas' : 'Sin alertas'}>Las reglas revisan fotos repetidas, ráfagas de registros y cantidades en el máximo permitido.</Vacio>
      ) : (
        <ul className="alertas">
          {lista.map((a) => {
            const u = db.usuarios.find((x) => x.id === a.usuarioId)
            const r = a.reciclajeId ? db.reciclajes.find((x) => x.id === a.reciclajeId) : undefined
            const historial = db.alertas.filter((x) => x.usuarioId === a.usuarioId).length
            const quien = a.resueltoPor ? db.usuarios.find((x) => x.id === a.resueltoPor)?.nombre : undefined
            return (
              <li key={a.id} className={`alerta-card alerta-card-${a.estado}`}>
                {r ? <ImagenReciclaje reciclaje={r} alt="Foto del registro relacionado" className="miniatura miniatura-lg" /> : <span className="alerta-icono" aria-hidden="true">!</span>}
                <div className="alerta-info">
                  <div className="alerta-cab">
                    <b>{a.regla}</b>
                    <Badge tono={a.estado === 'abierta' ? 'warn' : a.estado === 'resuelta' ? 'ok' : 'neutral'}>{ETIQUETA_ALERTA[a.estado]}</Badge>
                  </div>
                  <p>{a.evidencia}</p>
                  <small>
                    {u ? `${u.nombre} · ${u.correo || nombreInstitucion(db, u.institucionId)}` : 'Usuario'} · {fmtFechaHora(a.creadoEn)}
                    {historial > 1 && ` · ${historial} alertas de este usuario`}
                  </small>
                  {a.resolucion && (
                    <small className="alerta-resolucion">
                      {ETIQUETA_ALERTA[a.estado]} por {quien ?? 'administración'}: {a.resolucion}
                    </small>
                  )}
                </div>
                {a.estado === 'abierta' && (
                  <div className="alerta-acciones">
                    <button type="button" className="btn btn-tinta btn-sm" onClick={() => { setError(null); setNota(''); setSel({ alerta: a, estado: 'resuelta' }) }}>Resolver</button>
                    <button type="button" className="btn btn-fantasma btn-sm" onClick={() => { setError(null); setNota(''); setSel({ alerta: a, estado: 'descartada' }) }}>Descartar</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <Modal abierto={!!sel} titulo={sel?.estado === 'resuelta' ? 'Resolver alerta' : 'Descartar alerta'} onCerrar={() => setSel(null)}>
        {sel && (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              const ok = await ejecutar(async () => {
                await resolverAlerta(usuario.id, sel.alerta.id, sel.estado, nota)
                return true
              })
              if (ok) setSel(null)
            }}
          >
            <p className="nota">
              <b>{sel.alerta.regla}:</b> {sel.alerta.evidencia}
            </p>
            <Campo
              etiqueta={sel.estado === 'resuelta' ? 'Qué se hizo' : 'Por qué se descarta'}
              ayuda={sel.estado === 'resuelta' ? 'Ej.: se habló con el usuario; se rechazó el registro; se bloqueó la cuenta desde Usuarios.' : 'Ej.: era una foto de otro residuo; el usuario recicló un lote grande real.'}
            >
              {(id, d) => <textarea id={id} aria-describedby={d} className="input" rows={3} value={nota} onChange={(e) => setNota(e.target.value)} required />}
            </Campo>
            {error && <Alerta tono="error">{error}</Alerta>}
            <button className="btn btn-tinta btn-bloque">{sel.estado === 'resuelta' ? 'Marcar como resuelta' : 'Descartar alerta'}</button>
          </form>
        )}
      </Modal>
    </div>
  )
}

export function ResumenAliado({ usuario }: { usuario: Usuario }) {
  const { db } = useStore()
  const mias = db.recompensas.filter((r) => r.aliadoId === usuario.id)
  const ids = new Set(mias.map((r) => r.id))
  const canjes = db.canjes.filter((c) => ids.has(c.recompensaId))
  const hoy = new Date().setHours(0, 0, 0, 0)
  const pendientes = canjes.filter((c) => c.estado === 'pendiente')
  const entregadosHoy = canjes.filter((c) => c.estado === 'entregado' && (c.entregadoEn ?? 0) >= hoy).length
  const puntos = canjes.filter((c) => !c.devuelto).reduce((t, c) => t + c.costo, 0)
  const proximos = [...pendientes].sort((a, b) => a.venceEn - b.venceEn).slice(0, 5)

  return (
    <div className="pagina">
      <Encabezado
        titulo={`Hola, ${usuario.nombre}`}
        descripcion="Así van las recompensas que entregas a los estudiantes."
        acciones={<a className="btn btn-acento" href="#/aliado/entregas">Entregar un canje</a>}
      />
      <div className="stats stats-4">
        <Stat etiqueta="Por entregar" valor={pendientes.length} nota="Códigos vigentes" tono="acento" />
        <Stat etiqueta="Entregados hoy" valor={entregadosHoy} />
        <Stat etiqueta="Canjes totales" valor={canjes.length} nota={`${canjes.filter((c) => c.estado === 'entregado').length} entregados`} />
        <Stat etiqueta="EcoPoints canjeados" valor={fmtNumero(puntos)} />
      </div>

      <section className="bloque">
        <div className="bloque-cab">
          <h2>Mis recompensas</h2>
          <a href="#/aliado/recompensas">Gestionar →</a>
        </div>
        {mias.length === 0 ? (
          <Vacio titulo="Aún no publicas recompensas"><a href="#/aliado/recompensas">Crea la primera</a></Vacio>
        ) : (
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Tabla (desplázala con las flechas si no cabe)">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Recompensa</th>
                  <th className="num">Costo</th>
                  <th className="num">Stock</th>
                  <th className="num">Por entregar</th>
                  <th className="num">Entregados</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {mias.map((r) => (
                  <tr key={r.id}>
                    <td><span aria-hidden="true">{r.emoji}</span> {r.nombre}</td>
                    <td className="num">{r.costo}</td>
                    <td className="num">{r.stock === 0 ? <Badge tono="warn">Agotado</Badge> : r.stock}</td>
                    <td className="num">{canjes.filter((c) => c.recompensaId === r.id && c.estado === 'pendiente').length}</td>
                    <td className="num">{canjes.filter((c) => c.recompensaId === r.id && c.estado === 'entregado').length}</td>
                    <td>{r.activa ? <Badge tono="ok">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bloque">
        <h2 className="h-bloque">Próximos a vencer</h2>
        {proximos.length === 0 ? (
          <p className="nota">No hay canjes pendientes de entrega.</p>
        ) : (
          <ul className="lista-simple">
            {proximos.map((c) => (
              <li key={c.id}>
                <span className="codigo-mono">{c.codigo}</span>
                <span>{db.recompensas.find((r) => r.id === c.recompensaId)?.nombre}</span>
                <small>vence {fmtFechaHora(c.venceEn)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const ROLES_INTERNOS: { rol: Rol; texto: string }[] = [
  { rol: 'usuario', texto: 'Estudiante' },
  { rol: 'recolector', texto: 'Recolector' },
  { rol: 'aliado', texto: 'Aliado' },
  { rol: 'admin', texto: 'Administrador' },
]

function useDominiosInternos() {
  const [dominios, setDominios] = useState<DominiosInternos | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  useEffect(() => {
    obtenerDominiosInternos()
      .then(setDominios)
      .catch((e: Error) => setErrorCarga(e.message))
  }, [])
  return { dominios, setDominios, errorCarga }
}

function CrearCuentaInterna({ onCerrar }: { onCerrar: () => void }) {
  const { db } = useStore()
  const { dominios, errorCarga } = useDominiosInternos()
  const [f, setF] = useState({ nombre: '', usuario: '', rol: 'usuario' as Rol, institucionId: INSTITUCION_INVITADOS, facultad: '' })
  const [creada, setCreada] = useState<{ correo: string } | null>(null)
  const [copiado, setCopiado] = useState('')
  const { error, cargando, ejecutar } = useAccion()
  const universidades = db.instituciones.filter((i) => i.activa)
  const esEstudiante = f.rol === 'usuario'
  // Estudiantes: la universidad la decide el dominio del correo; los demás roles la eligen
  const correoVista = f.usuario.includes('@') ? f.usuario : f.usuario && `${f.usuario}@${dominios?.usuario ?? ''}`
  const uniPorCorreo = esEstudiante ? institucionPorCorreo(db, correoVista) : undefined
  const institucionId = esEstudiante ? (uniPorCorreo?.id ?? INSTITUCION_INVITADOS) : f.institucionId
  const conFacultad = institucionId !== INSTITUCION_INVITADOS
  const esInterno = (correo: string) => Object.values(dominios ?? {}).includes(correo.split('@')[1] ?? '')
  const copiar = (texto: string, que: string) => {
    void navigator.clipboard?.writeText(texto).then(() => setCopiado(que))
  }

  return (
    <Modal abierto titulo={creada ? 'Cuenta creada' : 'Crear cuenta'} onCerrar={onCerrar}>
      {creada ? (
        <div className="form">
          <Alerta tono="ok">
            Pásale este correo a la persona. Ella entra a <b>Crear cuenta</b>, lo escribe, pone su nombre y <b>su propia contraseña</b>, y queda lista.
          </Alerta>
          <Campo etiqueta="Correo">
            {(id) => (
              <div className="form-linea">
                <input id={id} className="input input-tecnico" readOnly value={creada.correo} />
                <button type="button" className="btn btn-fantasma" onClick={() => copiar(creada.correo, 'correo')}>{copiado === 'correo' ? '✓ Copiado' : 'Copiar'}</button>
              </div>
            )}
          </Campo>
          {esInterno(creada.correo) && <p className="nota">Este correo no tiene buzón: si la persona cambia su contraseña, el código llega al correo del proyecto con el asunto [{creada.correo}].</p>}
          <button type="button" className="btn btn-tinta btn-bloque" onClick={onCerrar}>Listo</button>
        </div>
      ) : (
        <form
          className="form"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault()
            const r = await ejecutar(() => crearCuentaInterna({ ...f, institucionId, facultad: conFacultad ? f.facultad : '' }))
            if (r) setCreada(r)
          }}
        >
          {(error || errorCarga) && <Alerta tono="error">{error ?? errorCarga}</Alerta>}
          <Campo etiqueta="Nombre (opcional)" ayuda="La persona lo confirma al registrarse.">{(id, d) => <input id={id} aria-describedby={d} className="input" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />}</Campo>
          <Campo etiqueta="Rol">
            {(id) => (
              <select id={id} className="input" value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value as Rol })}>
                {ROLES_INTERNOS.map((r) => (
                  <option key={r.rol} value={r.rol}>{r.texto}</option>
                ))}
              </select>
            )}
          </Campo>
          <Campo
            etiqueta="Correo"
            ayuda={
              esEstudiante
                ? 'Escribe el correo completo de la persona. Si es de una universidad del programa (por ejemplo @espol.edu.ec), se le asigna esa universidad; si no, queda en Invitados.'
                : 'Solo letras, números, punto o guion. El dominio depende del rol.'
            }
          >
            {(id, d) => (
              <div className="campo-correo-interno">
                <input id={id} aria-describedby={d} className="input input-tecnico" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value.toLowerCase().replace(/\s/g, '') })} placeholder={esEstudiante ? 'juan.perez@espol.edu.ec' : 'juan.perez'} autoComplete="off" required />
                {!(esEstudiante && f.usuario.includes('@')) && <span className="campo-correo-dominio">@{dominios?.[f.rol] ?? '…'}</span>}
              </div>
            )}
          </Campo>
          {esEstudiante ? (
            f.usuario && (
              <Alerta tono={uniPorCorreo ? 'ok' : 'info'}>
                {uniPorCorreo ? (
                  <>Universidad: <b>{uniPorCorreo.nombre}</b> (reconocida por el dominio del correo).</>
                ) : (
                  <>Queda en <b>Invitados</b>: el dominio no es de una universidad del programa, así que no lleva facultad.</>
                )}
              </Alerta>
            )
          ) : (
            <Campo etiqueta="Universidad" ayuda="Para el EcoRanking. Si no pertenece a ninguna, déjalo en Invitados.">
              {(id, d) => (
                <select id={id} aria-describedby={d} className="input" value={f.institucionId} onChange={(e) => setF({ ...f, institucionId: e.target.value })}>
                  {universidades.map((i) => (
                    <option key={i.id} value={i.id}>{i.nombre}</option>
                  ))}
                </select>
              )}
            </Campo>
          )}
          {conFacultad && (
            <Campo etiqueta="Facultad">
              {(id) => (
                <select id={id} className="input" value={f.facultad} onChange={(e) => setF({ ...f, facultad: e.target.value })} required={esEstudiante}>
                  <option value="">Elige la facultad</option>
                  {FACULTADES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              )}
            </Campo>
          )}
          <button className="btn btn-tinta btn-bloque" disabled={cargando || !dominios}>Crear cuenta</button>
        </form>
      )}
    </Modal>
  )
}

export function AdminDominios() {
  const { dominios, setDominios, errorCarga } = useDominiosInternos()
  const [ed, setEd] = useState<DominiosInternos | null>(null)
  const [guardado, setGuardado] = useState(false)
  const { error, cargando, ejecutar } = useAccion()
  const valores = ed ?? dominios

  return (
    <div className="pagina">
      <Encabezado
        titulo="Dominios"
        descripcion="Dominio del correo que la administración da a cada rol. Estos correos solo pueden registrarse si la administración los creó."
      />
      {!valores ? (
        errorCarga ? <Alerta tono="error">{errorCarga}</Alerta> : <p className="nota">Cargando…</p>
      ) : (
        <form
          className="form bloque"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault()
            setGuardado(false)
            const r = await ejecutar(() => guardarDominiosInternos(valores))
            if (r) {
              setDominios(r)
              setEd(null)
              setGuardado(true)
            }
          }}
        >
          {error && <Alerta tono="error">{error}</Alerta>}
          {guardado && <Alerta tono="ok">Dominios guardados. Las cuentas ya creadas conservan su correo.</Alerta>}
          {ROLES_INTERNOS.map((r) => (
            <Campo key={r.rol} etiqueta={r.texto}>
              {(id) => (
                <div className="campo-correo-interno">
                  <span className="campo-correo-dominio">nombre@</span>
                  <input id={id} className="input input-tecnico" value={valores[r.rol]} onChange={(e) => setEd({ ...valores, [r.rol]: e.target.value.trim().toLowerCase() })} required />
                </div>
              )}
            </Campo>
          ))}
          <p className="nota">Estos correos no tienen buzón propio: sus códigos se envían al correo del proyecto. Las cuentas se crean en Usuarios → Crear cuenta.</p>
          <button className="btn btn-tinta" disabled={cargando || !ed}>Guardar dominios</button>
        </form>
      )}
    </div>
  )
}
