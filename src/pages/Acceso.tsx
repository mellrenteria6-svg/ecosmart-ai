import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Rol } from '../data/types'
import {
  INSTITUCION_INVITADOS,
  institucionPorCorreo,
  MODO_SERVIDOR,
  iniciarSesion,
  registrar,
  restablecerPassword,
  solicitarRestablecimiento,
  useStore,
} from '../data/store'
import { Marca } from '../components/Shell'
import { Alerta, Campo, EnlaceVolver, EntradaContrasena, useAccion } from '../components/ui'
import { hace } from '../lib/formato'
import { FACULTADES } from '../data/analitica'
import { navegar, useRuta } from '../lib/router'
import { useAvisoCorreo, useCorreoReal } from '../lib/correo-real'


function MarcoAcceso({ titulo, subtitulo, children }: { titulo: ReactNode; subtitulo?: ReactNode; children: ReactNode }) {
  const { db, sesion } = useStore()
  const yo = sesion ? db.usuarios.find((u) => u.id === sesion.usuarioId) : undefined
  const volver = yo ? { href: yo.rol === 'usuario' ? '#/app/perfil' : '#/perfil', texto: '← Volver' } : { href: '#/', texto: '← Volver' }
  return (
    <div className="acceso">
      <aside className="acceso-lado">
        <Marca />
        <blockquote>
          <p>
            “Lo que se mide <em>se cuida</em>. Lo que se valida, <em>se premia</em>.”
          </p>
        </blockquote>
        <ul className="acceso-chips" aria-hidden="true">
          <li>QR por punto</li>
          <li>IA con confianza</li>
          <li>Validación humana</li>
          <li>Libro inmutable</li>
        </ul>
        <div className="acceso-hoja" aria-hidden="true" />
      </aside>
      <main className="acceso-main">
        <div className="acceso-caja">
          <EnlaceVolver porDefecto={volver.href}>{volver.texto}</EnlaceVolver>
          <h1>{titulo}</h1>
          {subtitulo && <p className="acceso-sub">{subtitulo}</p>}
          {children}
        </div>
      </main>
    </div>
  )
}

function enfocarAlMontar() {
  return (el: HTMLInputElement | null) => el?.focus()
}

const INICIO_POR_ROL: Record<Rol, string> = { usuario: '/app', recolector: '/rec', admin: '/admin', aliado: '/aliado' }

export function Ingresar() {
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const cuentaEliminada = useRuta().query.get('eliminada') === '1'
  const { error, cargando, ejecutar } = useAccion()

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const r = await ejecutar(() => iniciarSesion(correo, password))
    if (r) navegar(INICIO_POR_ROL[r.usuario.rol])
  }

  return (
    <MarcoAcceso titulo={<>Hola de <em>nuevo</em>.</>} subtitulo="Ingresa con tu correo y tu contraseña.">
      {cuentaEliminada && <Alerta tono="ok" titulo="Tu cuenta fue eliminada">Borramos tus datos personales y tus fotos. Gracias por reciclar con EcoSmart AI.</Alerta>}
      <form onSubmit={enviar} className="form">
        {error && <Alerta tono="error">{error}</Alerta>}
        <Campo etiqueta="Correo">
          {(id) => <input id={id} className="input" type="email" name="username" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} required />}
        </Campo>
        <Campo etiqueta="Contraseña">
          {(id) => <EntradaContrasena id={id} className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
        </Campo>
        <div className="form-fila-fin">
          <a href="#/recuperar">¿Olvidaste tu contraseña?</a>
        </div>
        <button className="btn btn-tinta btn-bloque btn-lg" disabled={cargando}>{cargando ? 'Ingresando…' : 'Ingresar'}</button>
        <p className="form-pie">
          ¿No tienes cuenta? <a href="#/registro">Regístrate</a>
        </p>
      </form>
    </MarcoAcceso>
  )
}

export function Registro() {
  const { db } = useStore()
  const [f, setF] = useState({ nombre: '', correo: '', facultad: '', password: '', consentimiento: false })
  const { error, cargando, ejecutar } = useAccion()
  const universidad = institucionPorCorreo(db, f.correo)
  const conFacultad = !!universidad && universidad.id !== INSTITUCION_INVITADOS

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const u = await ejecutar(() => registrar({ ...f, facultad: conFacultad ? f.facultad : '' }))
    if (u) navegar(INICIO_POR_ROL[u.rol])
  }

  return (
    <MarcoAcceso titulo={<>Crea tu cuenta <em>verde</em>.</>} subtitulo="Regístrate con tu correo y empieza a sumar EcoPoints por reciclar.">
      <form onSubmit={enviar} className="form">
        {error && <Alerta tono="error">{error}</Alerta>}
        <Campo etiqueta="Nombre completo">
          {(id) => <input id={id} className="input" autoComplete="name" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required />}
        </Campo>
        <Campo etiqueta="Correo">
          {(id, d) => <input id={id} aria-describedby={d} className="input" type="email" autoComplete="email" value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} required />}
        </Campo>
        {conFacultad && (
          <Campo etiqueta="Facultad" ayuda={`Tu correo es de ${universidad.nombre}.`}>
            {(id, d) => (
              <select id={id} aria-describedby={d} className="input" value={f.facultad} onChange={(e) => setF({ ...f, facultad: e.target.value })} required>
                <option value="" disabled>Elige tu facultad</option>
                {FACULTADES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            )}
          </Campo>
        )}
        <Campo etiqueta="Contraseña" ayuda="Mínimo 8 caracteres, con letras y números.">
          {(id, d) => <EntradaContrasena id={id} aria-describedby={d} className="input" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />}
        </Campo>
        <label className="check">
          <input type="checkbox" checked={f.consentimiento} onChange={(e) => setF({ ...f, consentimiento: e.target.checked })} />
          <span>
            Acepto el <a href="#/privacidad" target="_blank" rel="noreferrer">aviso de privacidad</a>: mis fotos solo las ven el recolector y el administrador autorizados y se conservan {db.config.diasRetencionFotos} días.
          </span>
        </label>
        <button className="btn btn-tinta btn-bloque btn-lg" disabled={cargando}>Crear cuenta</button>
        <p className="form-pie">
          ¿Ya tienes cuenta? <a href="#/ingresar">Ingresa</a>
        </p>
      </form>
    </MarcoAcceso>
  )
}

export function Recuperar() {
  const ruta = useRuta()
  const [correo, setCorreo] = useState(ruta.query.get('correo') ?? '')
  const [enviado, setEnviado] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [password, setPassword] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [ok, setOk] = useState(false)
  const { error, setError, cargando, ejecutar } = useAccion()
  const { usaBandeja } = useAvisoCorreo(correo)

  if (ok) {
    return (
      <MarcoAcceso titulo="Contraseña actualizada" subtitulo="Se cerraron tus sesiones abiertas en otros equipos.">
        <div className="form">
          <a className="btn btn-tinta btn-bloque" href="#/ingresar">Ingresar con la nueva contraseña</a>
        </div>
      </MarcoAcceso>
    )
  }

  return (
    <MarcoAcceso titulo="Cambia tu contraseña" subtitulo={enviado ? <>Enviamos un código de 6 dígitos a <b>{correo}</b>. Vence en 15 minutos.</> : 'Te enviaremos un código de 6 dígitos a tu correo.'}>
      {!enviado ? (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            solicitarRestablecimiento(correo)
            setEnviado(true)
          }}
        >
          <Campo etiqueta="Correo">
            {(id) => <input id={id} className="input" type="email" autoComplete="email" value={correo} onChange={(e) => setCorreo(e.target.value)} required />}
          </Campo>
          <button className="btn btn-tinta btn-bloque">Enviar código</button>
        </form>
      ) : (
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (password !== confirmacion) return setError('Las contraseñas no coinciden.')
            const r = await ejecutar(async () => {
              await restablecerPassword(correo, codigo, password)
              return true
            })
            if (r) setOk(true)
          }}
        >
          {error && <Alerta tono="error">{error}</Alerta>}
          <Campo
            etiqueta="Código de verificación"
            ayuda={usaBandeja ? <>Revísalo en la <a href="#/correo" target="_blank">bandeja de correo simulada</a>.</> : 'Si el correo está registrado, llega en unos segundos. Revisa también la carpeta de Spam.'}
          >
            {(id, d) => <input id={id} aria-describedby={d} className="input input-codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} ref={enfocarAlMontar()} required />}
          </Campo>
          <Campo etiqueta="Nueva contraseña" ayuda="Mínimo 8 caracteres, con letras y números.">
            {(id, d) => <EntradaContrasena id={id} aria-describedby={d} className="input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
          </Campo>
          <Campo etiqueta="Confirmar contraseña">
            {(id) => <EntradaContrasena id={id} className="input" autoComplete="new-password" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} required />}
          </Campo>
          <button className="btn btn-tinta btn-bloque" disabled={cargando || codigo.length !== 6}>Guardar contraseña</button>
          <button
            type="button"
            className="btn btn-fantasma btn-bloque"
            onClick={() => {
              solicitarRestablecimiento(correo)
              setCodigo('')
            }}
          >
            Enviar otro código
          </button>
        </form>
      )}
    </MarcoAcceso>
  )
}

export function BandejaCorreo() {
  const { db } = useStore()
  const correoReal = useCorreoReal()
  const [remotos, setRemotos] = useState<typeof db.correos | null>(null)
  useEffect(() => {
    if (!MODO_SERVIDOR) return
    const cargar = () =>
      fetch('/api/correos')
        .then((r) => r.json())
        .then((d) => setRemotos(d.correos ?? []))
        .catch(() => setRemotos([]))
    cargar()
    const t = setInterval(cargar, 4000)
    return () => clearInterval(t)
  }, [])
  const correos = MODO_SERVIDOR ? (remotos ?? []) : [...db.correos].reverse()
  return (
    <div className="bandeja">
      <header className="bandeja-cab">
        <Marca />
        <a href="#/ingresar" className="btn btn-fantasma btn-sm">Ir a ingresar</a>
      </header>
      <div className="bandeja-cuerpo">
        <h1>Bandeja de correo simulada</h1>
        <p className="encabezado-desc">
          {correoReal
            ? 'Los correos ya se envían de verdad al buzón de cada persona. Aquí solo aparecen los de las cuentas de demostración (@universidad.edu.ec), que no tienen buzón real.'
            : 'El prototipo no envía correos reales. Aquí aparecen los enlaces de verificación, recuperación y códigos de segundo factor.'}
        </p>
        {correos.length === 0 ? (
          <p className="vacio-texto">Todavía no hay correos. Crea una cuenta, recupera una contraseña o ingresa como administrador.</p>
        ) : (
          <ul className="correos">
            {correos.map((c) => (
              <li key={c.id} className="correo">
                <div className="correo-meta">
                  <span>Para: {c.para}</span>
                  <span>{hace(c.creadoEn)}</span>
                </div>
                <h2>{c.asunto}</h2>
                <p>{c.cuerpo}</p>
                {c.enlace && (
                  <a className="btn btn-acento btn-sm" href={c.enlace}>
                    Abrir enlace
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
