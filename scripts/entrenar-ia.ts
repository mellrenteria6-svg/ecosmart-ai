
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } from '@huggingface/transformers'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CLASE_NINGUNO, VERSION_MODELO, normalizar, puntuar } from '../src/lib/ia-puntaje'
import { calcularMetricas } from '../src/lib/ia-metricas'
import { entrenarSonda } from '../src/lib/ia-sonda'
import type { Sonda } from '../src/lib/ia-sonda'
import type { Textos } from '../src/lib/ia-puntaje'

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const carpeta = path.resolve(args.datos ?? path.join('ia', 'entrenamiento'))
const archivoModelo = path.join('src', 'lib', 'ia-embeddings.json')
const salida = args.salida ?? path.join('docs', 'evidencias', 'entrenamiento-ia.json')
env.cacheDir = process.env.IA_CACHE ?? path.join(os.homedir(), '.cache', 'ecosmart-ia')

const MODELO = JSON.parse(readFileSync(archivoModelo, 'utf8'))
const CLASES = MODELO.clases as Record<string, number[]>
const CATEGORIAS = Object.keys(CLASES).filter((c) => c !== CLASE_NINGUNO)
const TEXTOS: Textos | null = MODELO.negativas ? { frases: MODELO.frases, negativas: MODELO.negativas } : null

const fotos: { archivo: string; clase: string; huella: string }[] = []
// La carpeta "ninguno" (fotos que NO son residuos: personas, manos, celulares…) es opcional
for (const clase of [...CATEGORIAS, CLASE_NINGUNO]) {
  const dir = path.join(carpeta, clase)
  if (!existsSync(dir)) continue
  for (const nombre of readdirSync(dir).sort()) {
    if (!/\.(jpe?g|png|webp)$/i.test(nombre)) continue
    const archivo = path.join(dir, nombre)
    fotos.push({ archivo, clase, huella: createHash('sha256').update(readFileSync(archivo)).digest('hex') })
  }
}
const clasesPorHuella = new Map<string, Set<string>>()
for (const f of fotos) clasesPorHuella.set(f.huella, (clasesPorHuella.get(f.huella) ?? new Set()).add(f.clase))
const conflicto = (f: (typeof fotos)[number]) => clasesPorHuella.get(f.huella)!.size > 1
const omitidas = fotos.filter(conflicto)
const vistas = new Set<string>()
const usables = fotos.filter((f) => !conflicto(f) && !vistas.has(f.huella) && vistas.add(f.huella))
const NEGATIVAS_FOTOS = usables.filter((f) => f.clase === CLASE_NINGUNO).length
// La sonda aprende "ninguno" solo si hay al menos 3 fotos de cosas no reciclables
const CLASES_SONDA = NEGATIVAS_FOTOS >= 3 ? [...CATEGORIAS, CLASE_NINGUNO] : CATEGORIAS
const fotosUsables = CLASES_SONDA.includes(CLASE_NINGUNO) ? usables : usables.filter((f) => f.clase !== CLASE_NINGUNO)
if (fotosUsables.length < CATEGORIAS.length * 3) {
  console.error(`Muy pocas fotos en ${carpeta} (${usables.length}). Pon al menos 3 por categoría: ${CATEGORIAS.join(', ')}.`)
  process.exit(2)
}

console.log(`Calculando ${fotosUsables.length} fotos de práctica (${NEGATIVAS_FOTOS} que no son residuos)…`)
const procesador = await AutoProcessor.from_pretrained(MODELO.modelo)
const vision = await CLIPVisionModelWithProjection.from_pretrained(MODELO.modelo, { dtype: MODELO.dtype as 'q8' })
const ejemplos: { v: number[]; clase: string; archivo: string }[] = []
for (const f of fotosUsables) {
  const { image_embeds } = await vision(await procesador(await RawImage.read(f.archivo)))
  ejemplos.push({ v: normalizar(image_embeds.data as Float32Array), clase: f.clase, archivo: path.relative(carpeta, f.archivo).replace(/\\/g, '/') })
}

console.log('Estimando la calidad (dejando una foto fuera cada vez)…')
// Una foto rechazada como "no reciclable" cuenta como predicción "ninguno"
const predecir = (v: number[], sonda?: Sonda) => {
  const p = puntuar(v, CLASES, CATEGORIAS, sonda, TEXTOS)
  return p.noReconocido ? CLASE_NINGUNO : p.reales[0].categoriaId
}
const METRICAS = [...CATEGORIAS, CLASE_NINGUNO]
const soloTexto = ejemplos.map((x) => ({ real: x.clase, predicha: predecir(x.v) }))
const conSonda = ejemplos.map((x, i) => {
  const sonda = entrenarSonda(ejemplos.filter((_, j) => j !== i), CLASES_SONDA)
  return { real: x.clase, predicha: predecir(x.v, sonda), archivo: x.archivo }
})
const mTexto = calcularMetricas(soloTexto, METRICAS)
const mSonda = calcularMetricas(conSonda, METRICAS)
const rechazadas = (r: { real: string; predicha: string }[]) => r.filter((x) => x.real !== CLASE_NINGUNO && x.predicha === CLASE_NINGUNO).length
const pct = (x: number) => `${(x * 100).toFixed(1)} %`
console.log('\nCategoría       Fotos  Recall (texto)  Recall (texto + fotos)')
for (const c of METRICAS.filter((c) => mSonda.porClase[c].soporte > 0)) console.log(`${c.padEnd(15)} ${String(mSonda.porClase[c].soporte).padStart(5)}  ${pct(mTexto.porClase[c].recall).padStart(14)}  ${pct(mSonda.porClase[c].recall).padStart(22)}`)
console.log(`\nF1 macro: ${pct(mTexto.f1Macro)} solo texto → ${pct(mSonda.f1Macro)} con lo aprendido de las fotos`)
if (omitidas.length) console.log(`Omitidas (misma foto en dos categorías): ${omitidas.map((f) => path.relative(carpeta, f.archivo)).join(', ')}`)

const final = entrenarSonda(ejemplos, CLASES_SONDA)
const redondear = (s: Sonda): Sonda => ({ ...s, W: s.W.map((w) => w.map((x) => +x.toFixed(5))), b: s.b.map((x) => +x.toFixed(5)) })
const huellaConjunto = createHash('sha256').update(fotosUsables.map((f) => f.huella).sort().join('\n')).digest('hex')
writeFileSync(archivoModelo, JSON.stringify({ ...MODELO, version: VERSION_MODELO, sonda: { ...redondear(final), fotos: ejemplos.length, huellaSha256: huellaConjunto } }))

mkdirSync(path.dirname(salida), { recursive: true })
writeFileSync(
  salida,
  JSON.stringify(
    {
      fecha: new Date().toISOString(),
      version: VERSION_MODELO,
      nota: 'Estimación con las fotos de práctica dejando una fuera. No es la evaluación formal de RNF11, que requiere fotos nuevas en ia/evaluacion.',
      fotos: { usadas: ejemplos.length, noResiduos: NEGATIVAS_FOTOS, omitidas: omitidas.map((f) => path.relative(carpeta, f.archivo).replace(/\\/g, '/')), huellaSha256: huellaConjunto },
      soloTexto: { f1Macro: +mTexto.f1Macro.toFixed(4), recall: Object.fromEntries(METRICAS.map((c) => [c, +mTexto.porClase[c].recall.toFixed(4)])) },
      residuosRechazadosPorError: rechazadas(conSonda),
      textoMasFotos: { f1Macro: +mSonda.f1Macro.toFixed(4), recall: Object.fromEntries(METRICAS.map((c) => [c, +mSonda.porClase[c].recall.toFixed(4)])), matrizConfusion: mSonda.matriz },
      errores: conSonda.filter((r) => r.real !== r.predicha),
    },
    null,
    2,
  ),
)
console.log(`\nModelo ${VERSION_MODELO} guardado en ${archivoModelo}. Estimación en ${salida}.`)
