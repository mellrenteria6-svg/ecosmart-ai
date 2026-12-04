
import { AutoTokenizer, CLIPTextModelWithProjection, env } from '@huggingface/transformers'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { VERSION_MODELO } from '../src/lib/ia-puntaje'

const MODELO = 'Xenova/clip-vit-base-patch32'
const DTYPE = 'q8'
env.cacheDir = process.env.IA_CACHE ?? path.join(os.homedir(), '.cache', 'ecosmart-ia')

export const DESCRIPCIONES: Record<string, string[]> = {
  'cat-pet': ['a photo of a plastic bottle', 'a photo of a plastic water bottle', 'a photo of a plastic soda bottle', 'a photo of a crushed plastic bottle', 'a photo of a transparent PET bottle', 'a photo of a light flexible plastic bottle with a plastic cap'],
  'cat-papel': ['a photo of cardboard', 'a photo of a brown corrugated cardboard box', 'a photo of an open cardboard box', 'a photo of sheets of paper', 'a photo of newspaper', 'a photo of a crumpled piece of paper', 'a photo of flattened cardboard'],
  'cat-vidrio': ['a photo of a glass bottle', 'a photo of a glass jar', 'a photo of a green glass beer bottle', 'a photo of a brown glass bottle', 'a photo of a wine bottle', 'a photo of a classic coca-cola glass bottle', 'a photo of a heavy glass bottle with a metal cap', 'a photo of a transparent glass container', 'a photo of colorful glass bottles', 'a photo of glass bottles with swing top lids', 'a photo of empty glass bottles lying on the grass', 'a photo of a thick glass bottle reflecting light'],
  'cat-lata': ['a photo of an aluminum can', 'a photo of a soda can', 'a photo of a crushed aluminum can', 'a photo of a beer can', 'a photo of a metal drink can', 'a photo of a cylindrical drink can with a pull tab', 'a photo of a red soda can', 'a photo of a pile of crushed aluminum cans', 'a photo of shiny metal soda cans'],
  'cat-tetra': ['a photo of a tetra pak carton', 'a photo of a milk carton', 'a photo of a juice box', 'a photo of a beverage carton box', 'a photo of a small rectangular drink carton with a straw', 'a photo of a paperboard drink carton with a printed label', 'a photo of a gable-top milk carton'],
  'cat-plastico': ['a photo of an empty transparent plastic food container', 'a photo of a plastic yogurt cup', 'a photo of a disposable plastic cup', 'a photo of a plastic takeout box', 'a photo of a plastic detergent bottle', 'a photo of a plastic shampoo bottle', 'a photo of plastic bottle caps'],
  'cat-pilas': ['a photo of AA batteries', 'a photo of AAA batteries', 'a photo of a battery', 'a photo of used alkaline batteries', 'a photo of a pile of old batteries', 'a photo of a cylindrical battery', 'a photo of a 9 volt battery', 'a photo of a cell phone battery', 'a photo of a button cell battery'],
}

// Cosas que NO se reciclan. Si la foto se parece más a una de estas que a cualquier material, se
// rechaza. No se incluyen bolsas plásticas, servilletas ni espuma: el equipo las trata como dudosas.
export const NEGATIVAS = [
  'a photo of a person', 'a selfie of a person', 'a photo of a face', 'a photo of a smiling man', 'a photo of a woman', 'a group of friends',
  'a photo of a hand', 'a photo of fingers', 'a photo of a foot', 'a photo of a dog', 'a photo of a cat', 'a photo of a plant', 'a photo of a tree',
  'a photo of flowers', 'a landscape photo', 'a photo of the sky', 'a photo of a beach', 'a photo of mountains', 'a photo of a city street',
  'a photo of a building', 'a photo of a room', 'a photo of a bedroom', 'a photo of a classroom', 'a photo of a ceiling', 'a photo of a floor',
  'a photo of a wall', 'a photo of a door', 'a photo of a window', 'a photo of a desk', 'a photo of a table', 'a photo of a chair', 'a photo of a sofa',
  'a photo of a bed', 'a photo of a cell phone', 'a photo of a laptop', 'a photo of a computer screen', 'a photo of a computer keyboard',
  'a photo of a computer mouse', 'a photo of headphones', 'a photo of a television', 'a photo of a remote control', 'a photo of a charger cable',
  'a photo of a pen', 'a photo of a pencil case', 'a photo of a backpack', 'a photo of a wallet', 'a photo of keys', 'a photo of glasses',
  'a photo of a watch', 'a photo of shoes', 'a photo of a t-shirt', 'a photo of clothes', 'a photo of a cap', 'a photo of food',
  'a photo of a plate of food', 'a photo of fruit', 'a photo of a sandwich', 'a photo of pizza', 'a photo of a car', 'a photo of a bicycle',
  'a photo of a toy', 'a photo of a ball', 'a photo of a book', 'a screenshot', 'a diagram', 'a photo of text', 'a drawing', 'a blurry photo',
  'a dark photo', 'a photo of nothing', 'an abstract image', 'a photo of a cigarette', 'a photo of a light bulb',
]

const tokenizador = await AutoTokenizer.from_pretrained(MODELO)
const modelo = await CLIPTextModelWithProjection.from_pretrained(MODELO, { dtype: DTYPE })
const r4 = (v: number[]) => v.map((x) => +x.toFixed(4))
async function vectores(frases: string[]) {
  const { text_embeds } = await modelo(tokenizador(frases, { padding: true, truncation: true }))
  const dim = text_embeds.dims[1] as number
  const datos = text_embeds.data as Float32Array
  return frases.map((_, i) => {
    const v = Array.from(datos.slice(i * dim, (i + 1) * dim))
    const n = Math.hypot(...v)
    return v.map((x) => x / n)
  })
}
const clases: Record<string, number[]> = {}
const frases: Record<string, number[][]> = {}
for (const [categoria, lista] of Object.entries(DESCRIPCIONES)) {
  const vs = await vectores(lista)
  const media = vs[0].map((_, j) => vs.reduce((t, v) => t + v[j], 0))
  const norma = Math.hypot(...media)
  clases[categoria] = media.map((x) => +(x / norma).toFixed(5))
  frases[categoria] = vs.map(r4)
}
const negativas = (await vectores(NEGATIVAS)).map(r4)

const destino = process.argv[2] ?? path.join('src', 'lib', 'ia-embeddings.json')
const anterior = existsSync(destino) ? JSON.parse(readFileSync(destino, 'utf8')) : {}
writeFileSync(destino, JSON.stringify({ modelo: MODELO, dtype: DTYPE, version: VERSION_MODELO, clases, frases, negativas, ...(anterior.sonda ? { sonda: anterior.sonda } : {}) }))
console.log(`Listo: ${Object.keys(clases).length} materiales y ${negativas.length} cosas no reciclables (${VERSION_MODELO}) → ${destino}`)
