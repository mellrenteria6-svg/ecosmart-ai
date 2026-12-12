import { logitsSonda } from './ia-sonda'
import type { Sonda } from './ia-sonda'

export const VERSION_MODELO = 'clip-vit-b32-q8-sonda-1.2'
export const ESCALA_CLIP = 100 
export const CLASE_NINGUNO = 'ninguno'


export interface Textos {
  frases: Record<string, number[][]>
  negativas: number[][]
}
export const MARGEN_RECHAZO = 0

export interface Puntaje {
  reales: { categoriaId: string; confianza: number }[]
  ninguno: number
  noReconocido: boolean
  parecido?: { reciclable: number; noReciclable: number }
}

const softmax = (l: number[]) => {
  const max = Math.max(...l)
  const e = l.map((x) => Math.exp(x - max))
  const z = e.reduce((s, x) => s + x, 0)
  return e.map((x) => x / z)
}

const coseno = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let s = 0
  for (let i = 0; i < b.length; i++) s += a[i] * b[i]
  return s
}

export function puntuar(embedding: ArrayLike<number>, clases: Record<string, number[]>, categorias: string[], sonda?: Sonda | null, textos?: Textos | null): Puntaje {
  const reales = categorias.filter((id) => clases[id])
  const texto = (id: string) => {
    const t = clases[id]
    let s = 0
    for (let i = 0; i < t.length; i++) s += t[i] * embedding[i]
    return ESCALA_CLIP * s
  }
  const conNinguno = clases[CLASE_NINGUNO] ? [...reales, CLASE_NINGUNO] : reales
  const pTexto = softmax(conNinguno.map(texto))
  const ninguno = clases[CLASE_NINGUNO] ? pTexto[pTexto.length - 1] : 0
  let noReconocido = ninguno > Math.max(...pTexto.slice(0, reales.length))
  let parecido: Puntaje['parecido']
  if (textos?.negativas.length) {
    const reciclable = Math.max(...reales.flatMap((id) => (textos.frases[id] ?? [clases[id]]).map((v) => coseno(embedding, v))))
    const noReciclable = Math.max(...textos.negativas.map((v) => coseno(embedding, v)))
    parecido = { reciclable, noReciclable }
    noReconocido = noReciclable > reciclable + MARGEN_RECHAZO
  }
  const ls = sonda ? logitsSonda(sonda, embedding) : null
  const kNinguno = sonda ? sonda.clases.indexOf(CLASE_NINGUNO) : -1
  if (ls && kNinguno >= 0 && ls[kNinguno] === Math.max(...ls)) noReconocido = true
  const extra = (id: string) => {
    const k = sonda ? sonda.clases.indexOf(id) : -1
    return ls && k >= 0 ? ls[k] : 0
  }
  const p = softmax(reales.map((id) => texto(id) + extra(id)))
  return {
    reales: reales.map((categoriaId, i) => ({ categoriaId, confianza: p[i] })).sort((a, b) => b.confianza - a.confianza),
    ninguno,
    noReconocido,
    ...(parecido ? { parecido } : {}),
  }
}

export function normalizar(v: ArrayLike<number>): number[] {
  const arr = Array.from(v)
  const n = Math.hypot(...arr)
  return n ? arr.map((x) => x / n) : arr
}
