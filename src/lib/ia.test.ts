import { describe, expect, it } from 'vitest'
import EMBEDDINGS from './ia-embeddings.json'
import { VERSION_MODELO, normalizar, puntuar } from './ia-puntaje'
import { calcularMetricas, incumplimientosRnf11 } from './ia-metricas'
import { entrenarSonda, logitsSonda } from './ia-sonda'

describe('Puntaje zero-shot (RF09)', () => {
  const clases = { a: [1, 0, 0], b: [0, 1, 0], ninguno: [0, 0, 1] }

  it('elige la categoría más parecida y suma 1 entre todas las opciones', () => {
    const p = puntuar(normalizar([0.9, 0.1, 0]), clases, ['a', 'b'])
    expect(p.reales[0].categoriaId).toBe('a')
    expect(p.reales.reduce((t, x) => t + x.confianza, 0) + p.ninguno).toBeCloseTo(1, 10)
  })

  it('marca "otra cosa" cuando la foto se parece más a ninguno', () => {
    const p = puntuar(normalizar([0.1, 0.1, 0.9]), clases, ['a', 'b'])
    expect(p.ninguno).toBeGreaterThan(p.reales[0].confianza)
  })

  it('ignora categorías sin descripción (por ejemplo, una nueva aún no entrenada)', () => {
    expect(puntuar([1, 0, 0], clases, ['a', 'nueva']).reales.map((r) => r.categoriaId)).toEqual(['a'])
  })

  it('CP-RNF11: las descripciones publicadas corresponden a la versión del modelo', () => {
    expect(EMBEDDINGS.version).toBe(VERSION_MODELO)
    for (const v of Object.values(EMBEDDINGS.clases)) expect(Math.hypot(...v)).toBeCloseTo(1, 3)
  })
})

describe('Métricas de la evaluación formal (RNF11)', () => {
  const pares = [
    ...Array.from({ length: 9 }, () => ({ real: 'A', predicha: 'A' })),
    { real: 'A', predicha: 'B' },
    ...Array.from({ length: 8 }, () => ({ real: 'B', predicha: 'B' })),
    { real: 'B', predicha: 'A' },
    { real: 'B', predicha: 'A' },
  ]
  const buenas = [
    ...Array.from({ length: 9 }, () => ({ real: 'A', predicha: 'A' })),
    { real: 'A', predicha: 'B' },
    ...Array.from({ length: 9 }, () => ({ real: 'B', predicha: 'B' })),
    { real: 'B', predicha: 'A' },
  ]
  const m = calcularMetricas(pares, ['A', 'B'])

  it('arma la matriz de confusión real × predicha', () => {
    expect(m.matriz).toEqual({ A: { A: 9, B: 1 }, B: { A: 2, B: 8 } })
  })

  it('calcula precisión, recall, F1 por categoría y F1 macro', () => {
    expect(m.porClase.A.recall).toBeCloseTo(0.9)
    expect(m.porClase.A.precision).toBeCloseTo(9 / 11)
    expect(m.porClase.B.recall).toBeCloseTo(0.8)
    expect(m.porClase.B.precision).toBeCloseTo(8 / 9)
    const f1A = (2 * (9 / 11) * 0.9) / (9 / 11 + 0.9)
    const f1B = (2 * (8 / 9) * 0.8) / (8 / 9 + 0.8)
    expect(m.f1Macro).toBeCloseTo((f1A + f1B) / 2)
    expect(m.exactitud).toBeCloseTo(17 / 20)
  })

  it('CP-RNF11: aprueba con F1 macro ≥ 85 % y recall ≥ 80 % en cada categoría', () => {
    const b = calcularMetricas(buenas, ['A', 'B'])
    expect(b.f1Macro).toBeCloseTo(0.9)
    expect(incumplimientosRnf11(b)).toEqual([])
  })

  it('CP-RNF11: rechaza un F1 macro apenas por debajo del 85 % aunque cada recall llegue al 80 %', () => {
    expect(m.f1Macro).toBeLessThan(0.85) // 84,96 %
    expect(incumplimientosRnf11(m)).toEqual(['F1 macro 84.96 % < 85.00 %'])
  })

  it('CP-RNF11: rechaza si una categoría no llega al recall o no tiene fotos', () => {
    const peor = calcularMetricas([...pares, { real: 'B', predicha: 'A' }], ['A', 'B', 'C'])
    expect(incumplimientosRnf11(peor)).toEqual(expect.arrayContaining([expect.stringMatching(/^B: recall/), 'C: sin fotos en el conjunto de prueba']))
  })
})

describe('Sonda aprendida de fotos (RNF11, versión 1.1)', () => {
  const ejemplos = [
    { v: [1, 0.1, 0], clase: 'a' },
    { v: [0.9, 0, 0.1], clase: 'a' },
    { v: [0.1, 1, 0], clase: 'b' },
    { v: [0, 0.9, 0.2], clase: 'b' },
  ].map((e) => ({ ...e, v: normalizar(e.v) }))

  it('aprende a separar las clases de las fotos de práctica', () => {
    const s = entrenarSonda(ejemplos, ['a', 'b'])
    const [la, lb] = logitsSonda(s, normalizar([1, 0, 0]))
    expect(la).toBeGreaterThan(lb)
  })

  it('es determinista: las mismas fotos dan el mismo modelo', () => {
    expect(entrenarSonda(ejemplos, ['a', 'b'])).toEqual(entrenarSonda(ejemplos, ['a', 'b']))
  })

  it('corrige al texto cuando las fotos muestran otra cosa, sin cambiar el aviso de "otra cosa"', () => {
    const clases = { a: normalizar([0.6, 0.8, 0]), b: normalizar([0.65, 0.75, 0]), ninguno: [0, 0, 1] }
    const foto = normalizar([1, 0.05, 0])
    expect(puntuar(foto, clases, ['a', 'b']).reales[0].categoriaId).toBe('b')
    const conSonda = puntuar(foto, clases, ['a', 'b'], entrenarSonda(ejemplos, ['a', 'b']))
    expect(conSonda.reales[0].categoriaId).toBe('a')
    expect(conSonda.noReconocido).toBe(false)
  })

  it('CP-RNF11: el modelo publicado incluye lo aprendido para las 6 categorías', () => {
    const sonda = (EMBEDDINGS as { sonda?: { clases: string[]; W: number[][]; fotos: number } }).sonda
    expect(sonda?.clases.slice(0, 6)).toEqual(['cat-pet', 'cat-papel', 'cat-vidrio', 'cat-lata', 'cat-tetra', 'cat-plastico'])
    expect(sonda?.W.every((w) => w.length === 512)).toBe(true)
    expect(sonda?.fotos).toBeGreaterThanOrEqual(30)
  })
})

describe('Fotos que no son residuos (RF09, versión 1.2)', () => {
  const clases = { a: [1, 0, 0], b: [0, 1, 0] }
  const textos = { frases: { a: [[1, 0, 0]], b: [[0, 1, 0]] }, negativas: [[0, 0, 1], normalizar([0.2, 0, 1])] }

  it('CP-RF09: rechaza la foto cuando se parece más a algo no reciclable (persona, mano, celular…)', () => {
    const p = puntuar(normalizar([0.2, 0.1, 0.9]), clases, ['a', 'b'], null, textos)
    expect(p.noReconocido).toBe(true)
    expect(p.parecido!.noReciclable).toBeGreaterThan(p.parecido!.reciclable)
  })

  it('CP-RF09: acepta el residuo y elige su material', () => {
    const p = puntuar(normalizar([0.9, 0.1, 0.2]), clases, ['a', 'b'], null, textos)
    expect(p.noReconocido).toBe(false)
    expect(p.reales[0].categoriaId).toBe('a')
  })

  it('CP-RF09: si la sonda aprendió de fotos "ninguno", también rechaza', () => {
    const ejemplos = [
      ...[0, 1, 2].map((i) => ({ v: normalizar([1, 0.1 * i, 0]), clase: 'a' })),
      ...[0, 1, 2].map((i) => ({ v: normalizar([0, 1, 0.1 * i]), clase: 'b' })),
      ...[0, 1, 2].map((i) => ({ v: normalizar([0.1 * i, 0.3, 1]), clase: 'ninguno' })),
    ]
    const sonda = entrenarSonda(ejemplos, ['a', 'b', 'ninguno'])
    expect(puntuar(normalizar([0.05, 0.3, 1]), clases, ['a', 'b'], sonda).noReconocido).toBe(true)
    expect(puntuar(normalizar([1, 0.05, 0]), clases, ['a', 'b'], sonda).noReconocido).toBe(false)
  })

  it('el modelo publicado describe cada material frase por frase y trae las cosas no reciclables', () => {
    const datos = EMBEDDINGS as unknown as { frases: Record<string, number[][]>; negativas: number[][] }
    expect(Object.keys(datos.frases).sort()).toEqual(Object.keys(EMBEDDINGS.clases).sort())
    expect(datos.negativas.length).toBeGreaterThanOrEqual(50)
    for (const v of datos.negativas) expect(Math.hypot(...v)).toBeCloseTo(1, 2)
  })
})
