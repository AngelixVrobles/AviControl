import { describe, expect, it } from 'vitest'
import { medidaParaLeer } from './fotoFactura'

// La foto se manda del tamaño más grande que la API lee completo: 2576 px de
// lado y 4784 cuadritos de 28 px.
const cuadros = ({ ancho, alto }: { ancho: number; alto: number }) => Math.ceil(ancho / 28) * Math.ceil(alto / 28)

describe('medidaParaLeer', () => {
  it('una foto chica se manda como está', () => {
    expect(medidaParaLeer(800, 600)).toEqual({ ancho: 800, alto: 600 })
  })

  it('una foto larga se achica por el lado más largo', () => {
    expect(medidaParaLeer(1000, 8000)).toEqual({ ancho: 322, alto: 2576 })
  })

  it('la foto del teléfono cabe en los cuadritos, sin deformarse', () => {
    for (const [ancho, alto] of [
      [4000, 3000],
      [3024, 4032],
      [4284, 5712],
      [2576, 2576],
    ]) {
      const m = medidaParaLeer(ancho, alto)
      expect(Math.max(m.ancho, m.alto)).toBeLessThanOrEqual(2576)
      expect(cuadros(m)).toBeLessThanOrEqual(4784)
      // Lo más grande posible: casi todos los cuadritos.
      expect(cuadros(m)).toBeGreaterThan(4784 * 0.95)
      expect(m.ancho / m.alto).toBeCloseTo(ancho / alto, 2)
    }
  })

  it('sin medidas, la mínima', () => {
    expect(medidaParaLeer(0, 100)).toEqual({ ancho: 1, alto: 1 })
    expect(medidaParaLeer(Number.NaN, 100)).toEqual({ ancho: 1, alto: 1 })
  })
})
