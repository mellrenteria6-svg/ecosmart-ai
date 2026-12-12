import { useSyncExternalStore } from 'react'
import { MODO_SERVIDOR } from '../data/store'

import { esCorreoFicticio } from '../data/cuentas-demo'

export const DOMINIO_DEMO = 'universidad.edu.ec'
export const esCorreoDemo = (correo: string) => esCorreoFicticio(correo)

let estado = { correoReal: false, demoReal: false }
const oyentes = new Set<() => void>()

if (MODO_SERVIDOR && typeof fetch !== 'undefined') {
  fetch('/api/salud')
    .then((r) => r.json())
    .then((d: { correoReal?: boolean; correoDemoReal?: boolean }) => {
      estado = { correoReal: d.correoReal === true, demoReal: d.correoDemoReal === true }
      oyentes.forEach((f) => f())
    })
    .catch(() => {})
}

const suscribir = (f: () => void) => {
  oyentes.add(f)
  return () => {
    oyentes.delete(f)
  }
}

export function useCorreoReal() {
  return useSyncExternalStore(suscribir, () => estado.correoReal)
}

export function useAvisoCorreo(correo: string) {
  const correoReal = useCorreoReal()
  const demoReal = useSyncExternalStore(suscribir, () => estado.demoReal)
  const demo = esCorreoDemo(correo)
  return { usaBandeja: !correoReal || (demo && !demoReal), demo }
}
