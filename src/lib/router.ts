// E

import { useSyncExternalStore } from 'react'

function suscribir(fn: () => void) {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}

const leerHash = () => window.location.hash || '#/'

export interface Ruta {
  path: string
  partes: string[]
  query: URLSearchParams
}

export function parsearRuta(hash: string): Ruta {
  const sinNumeral = hash.replace(/^#/, '') || '/'
  const [path, qs = ''] = sinNumeral.split('?')
  return { path, partes: path.split('/').filter(Boolean), query: new URLSearchParams(qs) }
}

export function useRuta(): Ruta {
  const hash = useSyncExternalStore(suscribir, leerHash)
  return parsearRuta(hash)
}

// Cada página dentro de la app lleva un número de paso en el historial del navegador. Así el botón
// "Volver" regresa a la página donde estaba la persona (perfil, reciclar…) y no siempre al inicio.
type EstadoHistorial = { pasoEco?: number }
const pasoActual = () => (window.history.state as EstadoHistorial | null)?.pasoEco
let pasoAnterior = 0
let reemplazando: number | null = null
if (typeof window !== 'undefined') {
  if (pasoActual() === undefined) window.history.replaceState({ ...(window.history.state ?? {}), pasoEco: 0 }, '')
  pasoAnterior = pasoActual() ?? 0
  window.addEventListener('hashchange', () => {
    let paso = pasoActual()
    if (paso === undefined) {
      paso = reemplazando ?? pasoAnterior + 1
      window.history.replaceState({ pasoEco: paso }, '')
    }
    reemplazando = null
    pasoAnterior = paso
  })
}

/** true si la página anterior del historial también es de EcoSmart AI. */
export const hayPaginaAnterior = () => (pasoActual() ?? 0) > 0

/** Vuelve a la página anterior; si se entró directo a esta página, va a `porDefecto`. */
export function volverAtras(porDefecto: string) {
  if (hayPaginaAnterior()) window.history.back()
  else navegar(porDefecto, { reemplazar: true })
}

export function navegar(destino: string, { reemplazar = false }: { reemplazar?: boolean } = {}) {
  const hash = destino.startsWith('#') ? destino : '#' + destino
  if (!reemplazar) {
    window.location.hash = hash
    return
  }
  reemplazando = pasoActual() ?? 0
  window.location.replace(hash)
}
