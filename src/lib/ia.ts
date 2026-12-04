
import { useSyncExternalStore } from 'react'
import EMBEDDINGS from './ia-embeddings.json'
import type { CategoriaResiduo } from '../data/types'
import { VERSION_MODELO, puntuar } from './ia-puntaje'
import type { Textos } from './ia-puntaje'
import type { Sonda } from './ia-sonda'
import type { FotoProcesada } from './imagen'

export { VERSION_MODELO }

export type EstadoIa =
  | { fase: 'inactivo' }
  | { fase: 'cargando'; progreso: number }
  | { fase: 'listo' }
  | { fase: 'error'; mensaje: string }

export interface ResultadoIa {
  categoriaId: string
  confianza: number
  version: string
  alternativas: { categoriaId: string; confianza: number }[]
  /** La foto no muestra un objeto reciclable: no se puede registrar. */
  noReconocido: boolean
  /** La IA no pudo analizar la foto (no cargó o falló): no se adivina, no se puede registrar. */
  respaldo: boolean
  /** Motivo en palabras simples cuando respaldo es true. */
  error?: string
  ms: number
}

let estado: EstadoIa = { fase: 'inactivo' }
const oyentes = new Set<() => void>()
const fijar = (e: EstadoIa) => {
  estado = e
  oyentes.forEach((f) => f())
}

export function useEstadoIa() {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f)
      return () => {
        oyentes.delete(f)
      }
    },
    () => estado,
  )
}

let worker: Worker | null = null
let siguienteId = 1
const pendientes = new Map<number, { ok: (v: number[]) => void; error: (e: Error) => void }>()

function obtenerWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./ia.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const m = e.data
    if (m.tipo === 'progreso') fijar({ fase: 'cargando', progreso: m.valor })
    else if (m.tipo === 'listo') fijar({ fase: 'listo' })
    else if (m.tipo === 'error') {
      fijar({ fase: 'error', mensaje: m.mensaje })
      pendientes.forEach((p) => p.error(new Error(m.mensaje)))
      pendientes.clear()
    }
    else if (m.tipo === 'resultado') {
      pendientes.get(m.id)?.ok(m.embedding)
      pendientes.delete(m.id)
    } else if (m.tipo === 'fallo') {
      pendientes.get(m.id)?.error(new Error(m.mensaje))
      pendientes.delete(m.id)
    }
  }
  worker.onerror = (e) => {
    fijar({ fase: 'error', mensaje: e.message || 'No se pudo iniciar el motor de la IA en este navegador.' })
    worker?.terminate()
    worker = null
  }
  return worker
}

export function reintentarIa() {
  if (estado.fase === 'cargando') return
  fijar({ fase: 'inactivo' })
  precargarIa()
}

export function explicarErrorIa(mensaje: string) {
  const m = mensaje.toLowerCase()
  if (/fetch|network|load failed|connection|timed? ?out|aborted.*download/.test(m)) return 'No se pudo descargar el modelo (≈ 90 MB). Revisa la conexión a internet y vuelve a intentar.'
  if (/memory|out of memory|oom|allocation|abort\(/.test(m)) return 'El dispositivo no tuvo memoria suficiente para cargar el modelo. Cierra otras pestañas o apps y vuelve a intentar.'
  if (/tardó/.test(m)) return 'La IA tardó demasiado en analizar la foto. Revisa la conexión y vuelve a intentar.'
  if (/webassembly|wasm/.test(m)) return 'Este navegador no pudo ejecutar el motor de la IA. Prueba con Chrome actualizado.'
  return 'No se pudo cargar el modelo de IA en este dispositivo.'
}

export function precargarIa() {
  if (estado.fase === 'listo' || estado.fase === 'cargando') return
  if (typeof Worker === 'undefined') {
    fijar({ fase: 'error', mensaje: 'El navegador no admite Web Workers.' })
    return
  }
  fijar({ fase: 'cargando', progreso: 0 })
  obtenerWorker().postMessage({ tipo: 'precargar' })
}

function embeddingDe(imagen: string, limiteMs: number) {
  return new Promise<number[]>((ok, error) => {
    const id = siguienteId++
    pendientes.set(id, { ok, error })
    obtenerWorker().postMessage({ tipo: 'clasificar', id, imagen })
    setTimeout(() => {
      if (pendientes.has(id)) {
        pendientes.delete(id)
        error(new Error('La IA tardó demasiado.'))
      }
    }, limiteMs)
  })
}

const CLASES = EMBEDDINGS.clases as Record<string, number[]>
const SONDA = ((EMBEDDINGS as { sonda?: Sonda }).sonda ?? null) as Sonda | null
const DATOS = EMBEDDINGS as unknown as { frases?: Textos['frases']; negativas?: Textos['negativas'] }
const TEXTOS: Textos | null = DATOS.negativas && DATOS.frases ? { frases: DATOS.frases, negativas: DATOS.negativas } : null

export async function clasificar(foto: FotoProcesada, categorias: CategoriaResiduo[]): Promise<ResultadoIa> {
  const t0 = performance.now()
  const conocidas = categorias.filter((c) => c.activa && CLASES[c.id])
  try {
    if (!conocidas.length) throw new Error('Sin categorías entrenadas')
    precargarIa()
    const e = await embeddingDe(foto.dataUrl, estado.fase === 'listo' ? 15000 : 180000)
    const { reales, noReconocido } = puntuar(e, CLASES, conocidas.map((c) => c.id), SONDA, TEXTOS)
    const r2 = (n: number) => Math.round(n * 100) / 100
    return {
      categoriaId: reales[0].categoriaId,
      confianza: r2(reales[0].confianza),
      version: VERSION_MODELO,
      alternativas: reales.slice(1, 3).map((a) => ({ ...a, confianza: r2(a.confianza) })),
      noReconocido,
      respaldo: false,
      ms: Math.round(performance.now() - t0),
    }
  } catch (e) {
    // Antes se adivinaba por el color y casi todo salía "lata". Ahora, sin IA no hay resultado.
    const mensaje = e instanceof Error ? e.message : String(e)
    return { categoriaId: '', confianza: 0, version: VERSION_MODELO, alternativas: [], noReconocido: false, respaldo: true, error: explicarErrorIa(mensaje), ms: Math.round(performance.now() - t0) }
  }
}
