import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const destino = path.join(raiz, 'public', 'ia-local')
const MODELO = 'Xenova/clip-vit-base-patch32'
const ARCHIVOS = ['config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/vision_model_quantized.onnx']

for (const archivo of ARCHIVOS) {
  const salida = path.join(destino, 'modelos', MODELO, archivo)
  if (existsSync(salida) && statSync(salida).size > 0) {
    console.log(`✓ ya estaba: ${archivo}`)
    continue
  }
  mkdirSync(path.dirname(salida), { recursive: true })
  process.stdout.write(`↓ descargando ${archivo}… `)
  const r = await fetch(`https://huggingface.co/${MODELO}/resolve/main/${archivo}`)
  if (!r.ok) throw new Error(`No se pudo descargar ${archivo} (${r.status})`)
  const datos = Buffer.from(await r.arrayBuffer())
  writeFileSync(salida, datos)
  console.log(`${(datos.length / 1e6).toFixed(1)} MB`)
}


const ort = path.join(raiz, 'node_modules', 'onnxruntime-web', 'dist')
mkdirSync(path.join(destino, 'ort'), { recursive: true })
for (const archivo of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
  copyFileSync(path.join(ort, archivo), path.join(destino, 'ort', archivo))
  console.log(`✓ copiado: ${archivo}`)
}
console.log('Listo: la IA queda guardada en public/ia-local.')
