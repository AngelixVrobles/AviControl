import { describe, expect, it } from 'vitest'
import { PALETA } from '../../tailwind.config.js'

// La app se usa en el galpón, al sol y con el brazo estirado, y de noche con
// la pantalla oscura: el texto tiene que llegar al contraste AA de las pautas
// WCAG (4.5 a 1) sobre cada papel, en los dos temas, y lo que se tiene que ver
// sin ser texto —un borde de campo, el borde del campo en que se escribe, una
// barra— a 3 a 1. Si alguien cambia un color, esto avisa antes de que no se lea.

type Tema = keyof typeof PALETA
type Color = keyof (typeof PALETA)['claro']

const lineal = (canal: number) => {
  const x = canal / 255
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
}
const luminancia = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => lineal(parseInt(hex.slice(i, i + 2), 16)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contraste = (a: string, b: string) => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const PAPELES: Color[] = ['paper', 'paper-raised', 'paper-sunken']

describe.each<Tema>(['claro', 'oscuro'])('el contraste de la paleta en %s', (tema) => {
  const c = PALETA[tema]
  const llega = (letra: Color, fondo: Color, minimo: number) =>
    expect(contraste(c[letra], c[fondo]), `${letra} sobre ${fondo}`).toBeGreaterThanOrEqual(minimo)

  it.each<[string, Color]>([
    ['la tinta', 'ink'],
    ['la tinta suave', 'ink-soft'],
    ['la tinta tenue', 'ink-faint'],
    ['el verde', 'forest-600'],
    ['el verde de los datos', 'forest-500'],
    ['el ámbar de los avisos', 'amber-text'],
    ['el barro de las pérdidas', 'clay-text'],
  ])('%s se lee sobre cada papel', (_, color) => {
    for (const fondo of PAPELES) llega(color, fondo, 4.5)
  })

  // Lo que más se lee —el nombre del ciclo, los números— pide más que AA.
  it('la tinta llega a 7 sobre cada papel y sobre el verde claro', () => {
    for (const fondo of [...PAPELES, 'forest-50' as const]) llega('ink', fondo, 7)
  })

  it('las tintas se leen sobre el verde claro de lo elegido', () => {
    llega('ink-soft', 'forest-50', 4.5)
    llega('ink-faint', 'forest-50', 4.5)
    llega('forest-600', 'forest-50', 4.5)
    llega('forest-700', 'forest-100', 4.5)
  })

  it('los avisos se leen sobre su tinte', () => {
    llega('amber-text', 'amber-tint', 4.5)
    llega('clay-text', 'clay-tint', 4.5)
    llega('forest-700', 'forest-50', 4.5)
    llega('ink-faint', 'amber-tint', 4.5)
    llega('ink-faint', 'clay-tint', 4.5)
  })

  it('el texto de los botones se lee sobre el verde', () => {
    llega('paper-raised', 'forest-500', 4.5)
    llega('paper-raised', 'forest-600', 4.5)
  })

  // El aviso breve va al revés: la letra del color de las tarjetas sobre el de la tinta.
  it('el aviso breve se lee', () => {
    llega('paper-raised', 'ink', 7)
  })

  it('la tarjeta destacada de Inicio se lee', () => {
    llega('destacada-texto', 'destacada', 7)
    llega('destacada-suave', 'destacada', 4.5)
    llega('destacada-tenue', 'destacada', 4.5)
  })

  it('los bordes de los campos, el del campo en que se escribe y la barra ámbar se ven', () => {
    for (const fondo of PAPELES) {
      llega('borde', fondo, 3)
      llega('forest-600', fondo, 3)
      llega('amber-500', fondo, 3)
      llega('clay', fondo, 3)
    }
  })
})

describe('el modo oscuro', () => {
  it('tiene pareja para cada color del claro', () => {
    expect(Object.keys(PALETA.oscuro).sort()).toEqual(Object.keys(PALETA.claro).sort())
  })

  // Lo que sube del fondo, más claro; lo hundido, más oscuro: la misma regla
  // del claro, al revés de como pinta la luz.
  it('sube hacia lo claro y se hunde hacia lo oscuro', () => {
    const o = PALETA.oscuro
    expect(luminancia(o['paper-raised'])).toBeGreaterThan(luminancia(o.paper))
    expect(luminancia(o['paper-sunken'])).toBeLessThan(luminancia(o.paper))
  })
})
