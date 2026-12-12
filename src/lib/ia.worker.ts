import { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } from '@huggingface/transformers'
import type { PreTrainedModel, Processor } from '@huggingface/transformers'

const MODELO = 'Xenova/clip-vit-base-patch32'

const fetchOriginal = self.fetch.bind(self)
const fetchConDetalle: typeof fetch = async (entrada, init) => {
  try {
    return await fetchOriginal(entrada, init)
  } catch (e) {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
    throw new Error(`${e instanceof Error ? e.message : String(e)} (${url.split('?')[0]})`)
  }
}
self.fetch = fetchConDetalle
env.fetch = fetchConDetalle
env.allowLocalModels = false


const LOCAL = `${import.meta.env.BASE_URL}ia-local/`
async function existe(url: string) {
  try {
    const r = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')
  } catch {
    return false
  }
}
async function usarCopiaLocal() {
  const [modelo, motor] = await Promise.all([existe(`${LOCAL}modelos/${MODELO}/onnx/vision_model_quantized.onnx`), existe(`${LOCAL}ort/ort-wasm-simd-threaded.asyncify.wasm`)])
  if (modelo) {
    env.allowLocalModels = true
    env.localModelPath = `${LOCAL}modelos/`
  }
  const wasm = env.backends.onnx.wasm
  if (motor && wasm) {
    wasm.wasmPaths = { mjs: new URL(`${LOCAL}ort/ort-wasm-simd-threaded.asyncify.mjs`, self.location.origin).href, wasm: new URL(`${LOCAL}ort/ort-wasm-simd-threaded.asyncify.wasm`, self.location.origin).href }
  }
}

let carga: Promise<{ proc: Processor; vis: PreTrainedModel }> | null = null

function cargar() {
  if (!carga) {
    const progreso = (p: { status: string; progress?: number; file?: string }) => {
      if (p.status === 'progress' && p.file?.endsWith('.onnx')) self.postMessage({ tipo: 'progreso', valor: Math.round(p.progress ?? 0) })
    }
    const dispositivo = 'gpu' in navigator ? 'webgpu' : 'wasm'
    const conReintentos = async <T,>(fn: () => Promise<T>): Promise<T> => {
      for (let intento = 1; ; intento++) {
        try {
          return await fn()
        } catch (e) {
          if (intento >= 3) throw e
          await new Promise((r) => setTimeout(r, 2000 * intento))
        }
      }
    }
    carga = (async () => {
      await usarCopiaLocal()
      const proc = await conReintentos(() => AutoProcessor.from_pretrained(MODELO))
      let vis: PreTrainedModel
      try {
        vis = await CLIPVisionModelWithProjection.from_pretrained(MODELO, { dtype: 'q8', device: dispositivo, progress_callback: progreso })
      } catch {
        vis = await conReintentos(() => CLIPVisionModelWithProjection.from_pretrained(MODELO, { dtype: 'q8', device: 'wasm', progress_callback: progreso }))
      }
      
      try {
        await vis(await proc(new RawImage(new Uint8ClampedArray(224 * 224 * 3).fill(255), 224, 224, 3)))
      } catch {
      }
      self.postMessage({ tipo: 'listo' })
      return { proc, vis }
    })()
    carga.catch((e) => {
      carga = null
      self.postMessage({ tipo: 'error', mensaje: e instanceof Error ? e.message : String(e) })
    })
  }
  return carga
}

self.onmessage = async (e: MessageEvent<{ tipo: 'precargar' } | { tipo: 'clasificar'; id: number; imagen: string }>) => {
  const msg = e.data
  if (msg.tipo === 'precargar') {
    void cargar().catch(() => {})
    return
  }
  try {
    const { proc, vis } = await cargar()
    
    const [cabecera, base64] = msg.imagen.split(',')
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const img = await RawImage.fromBlob(new Blob([bytes], { type: cabecera.match(/^data:([^;]+)/)?.[1] ?? 'image/jpeg' }))
    const { image_embeds } = await vis(await proc(img))
    const v = Array.from(image_embeds.data as Float32Array)
    const n = Math.hypot(...v)
    self.postMessage({ tipo: 'resultado', id: msg.id, embedding: v.map((x) => x / n) })
  } catch (err) {
    self.postMessage({ tipo: 'fallo', id: msg.id, mensaje: err instanceof Error ? err.message : String(err) })
  }
}
