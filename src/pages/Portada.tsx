import { useStore } from '../data/store'
import { Marca } from '../components/Shell'

const PASOS = [
  {
    titulo: 'Escanea el QR',
    texto: 'Cada punto de reciclaje del campus tiene su código QR.',
    icono: (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path d="M6 16V8a2 2 0 0 1 2-2h8M32 6h8a2 2 0 0 1 2 2v8M42 32v8a2 2 0 0 1-2 2h-8M16 42H8a2 2 0 0 1-2-2v-8" />
        <rect x="15" y="15" width="7" height="7" />
        <rect x="26" y="15" width="7" height="7" />
        <rect x="15" y="26" width="7" height="7" />
        <path d="M26 26h3v3M33 33h-4" />
      </svg>
    ),
  },
  {
    titulo: 'Toma una foto',
    texto: 'Fotografía el residuo en el momento, desde la cámara.',
    icono: (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path d="M6 16a3 3 0 0 1 3-3h6l3-5h12l3 5h6a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3Z" />
        <circle cx="24" cy="25" r="8" />
      </svg>
    ),
  },
  {
    titulo: 'La IA lo reconoce',
    texto: 'Te dice qué material es. Si la foto no es de algo reciclable, te avisa.',
    icono: (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <rect x="12" y="12" width="24" height="24" rx="4" />
        <path d="M18 6v6M30 6v6M18 36v6M30 36v6M6 18h6M6 30h6M36 18h6M36 30h6" />
        <path d="m19 25 4 4 7-8" />
      </svg>
    ),
  },
  {
    titulo: 'Ganas EcoPoints',
    texto: 'Cuando el recolector valida tu reciclaje, los puntos llegan a tu saldo y los canjeas.',
    icono: (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="17" />
        <path d="M24 14v20M18 19c0-2.5 2.7-4 6-4s6 1.5 6 4-2.7 3.5-6 4-6 1.8-6 4.5 2.7 4 6 4 6-1.5 6-4" />
      </svg>
    ),
  },
]

const ROLES = [
  { nombre: 'Estudiante', texto: 'Recicla, junta EcoPoints y los canjea por recompensas.', color: 'var(--moss)' },
  { nombre: 'Recolector', texto: 'Revisa los reciclajes de sus puntos y los valida.', color: 'var(--info)' },
  { nombre: 'Administrador', texto: 'Crea los correos para entrar y gestiona puntos, recompensas y reportes.', color: 'var(--accent)' },
  { nombre: 'Aliado', texto: 'Ofrece recompensas y entrega los canjes.', color: 'var(--warn)' },
]

/** Tres tachos de reciclaje dibujados de forma simple. */
function Tachos() {
  const tacho = (x: number, color: string, etiqueta: string) => (
    <g transform={`translate(${x} 0)`}>
      <rect x="4" y="34" width="72" height="10" rx="4" fill={color} />
      <path d="M10 46h60l-6 74a6 6 0 0 1-6 5.5H22a6 6 0 0 1-6-5.5Z" fill={color} />
      <rect x="30" y="26" width="20" height="10" rx="4" fill={color} />
      <path d="M40 66l9 15H31Z M31 81l-5 9h28l-5-9" fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" opacity="0.9" />
      <text x="40" y="112" textAnchor="middle" fill="#fff" fontSize="9.5" fontWeight="700" fontFamily="system-ui, sans-serif">{etiqueta}</text>
    </g>
  )
  return (
    <svg className="inicio-tachos" viewBox="0 0 280 140" role="img" aria-label="Tachos de reciclaje">
      {tacho(0, '#2f6fa8', 'PAPEL')}
      {tacho(100, '#e0a21b', 'PLÁSTICO')}
      {tacho(200, '#2f7d4f', 'VIDRIO')}
    </svg>
  )
}

export function Portada() {
  const { db } = useStore()
  const materiales = db.categorias.filter((c) => c.activa)

  return (
    <div className="inicio">
      <header className="inicio-cabecera">
        <Marca />
        <div className="inicio-botones">
          <a className="btn btn-fantasma" href="#/ingresar">Ingresar</a>
          <a className="btn btn-tinta" href="#/registro">Crear cuenta</a>
        </div>
      </header>

      <main>
        <section className="inicio-hero">
          <div>
            <p className="inicio-etiqueta">Proyecto de reciclaje en el campus</p>
            <h1>Recicla en el campus y gana EcoPoints</h1>
            <p>
              Lleva tus botellas, latas, papel o cartón a un punto de reciclaje, toma una foto y la IA reconoce el material.
              Después canjeas tus puntos por recompensas.
            </p>
            <div className="inicio-botones">
              <a className="btn btn-acento btn-lg" href="#/registro">Crear cuenta</a>
              <a className="btn btn-linea btn-lg" href="#/ingresar">Ya tengo cuenta</a>
            </div>
          </div>
          <Tachos />
        </section>

        <section className="inicio-seccion">
          <h2>¿Cómo funciona?</h2>
          <ol className="inicio-pasos">
            {PASOS.map((p, i) => (
              <li key={p.titulo}>
                <span className="inicio-paso-icono">{p.icono}</span>
                <h3>
                  {i + 1}. {p.titulo}
                </h3>
                <p>{p.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="inicio-seccion">
          <h2>¿Qué puedes reciclar?</h2>
          <ul className="inicio-materiales">
            {materiales.map((m) => (
              <li key={m.id}>
                <i style={{ background: m.color }} />
                {m.nombre}
              </li>
            ))}
          </ul>
        </section>

        <section className="inicio-seccion">
          <h2>¿Quién usa EcoSmart AI?</h2>
          <ul className="inicio-roles">
            {ROLES.map((r) => (
              <li key={r.nombre} style={{ borderTopColor: r.color }}>
                <h3>{r.nombre}</h3>
                <p>{r.texto}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="inicio-final">
          <h2>¿Listo para tu primer reciclaje?</h2>
          <a className="btn btn-acento btn-lg" href="#/registro">Crear cuenta</a>
        </section>
      </main>

      <footer className="inicio-pie">
        <p>EcoSmart AI · Diseño de Sistemas e Ingeniería de Software II · 2026</p>
        <p>Pablo Andrés Perea Bohorquez · Mell Eunice Rentería Alcivar · César Emilio Regalado Sandoval</p>
      </footer>
    </div>
  )
}
