import { describe, expect, it } from 'vitest'
import { codigoDelEnlace, codigoValido, enlaceGranja, mostrarCodigo, normalizarCodigo, nuevoCodigo } from './codigoGranja'

describe('el código de la granja', () => {
  it('sale al azar: 24 letras de Crockford, sin I, L, O ni U', () => {
    const codigos = new Set(Array.from({ length: 200 }, () => nuevoCodigo()))
    expect(codigos.size).toBe(200)
    for (const c of codigos) expect(codigoValido(c)).toBe(true)
    // 15 bytes, 120 bits: de los ceros salen ceros y de los unos, la última letra.
    expect(nuevoCodigo(new Uint8Array(15))).toBe('0'.repeat(24))
    expect(nuevoCodigo(new Uint8Array(15).fill(255))).toBe('Z'.repeat(24))
  })

  it('se entiende como lo escriba la persona', () => {
    expect(normalizarCodigo(' 7q2m-abcd efgh ')).toBe('7Q2MABCDEFGH')
    // La O es cero; la I y la L, uno.
    expect(normalizarCodigo('OIL')).toBe('011')
    expect(codigoValido(normalizarCodigo('0123-4567-89ab-cdef-ghjk-mnpq'))).toBe(true)
    expect(codigoValido('0123456789ABCDEFGHJKMNPU')).toBe(false)
    expect(codigoValido('0123')).toBe(false)
  })

  it('va de cuatro en cuatro, y en un enlace que no lo manda al servidor', () => {
    const c = '0123456789ABCDEFGHJKMNPQ'
    expect(mostrarCodigo(c)).toBe('0123-4567-89AB-CDEF-GHJK-MNPQ')
    const enlace = enlaceGranja('https://avicontrol.vercel.app/', c)
    expect(enlace).toBe('https://avicontrol.vercel.app/#granja=0123456789ABCDEFGHJKMNPQ')
    expect(codigoDelEnlace(new URL(enlace).hash)).toBe(c)
    // Pegar el enlace entero en la casilla también sirve.
    expect(normalizarCodigo(enlace)).toBe(c)
    expect(codigoDelEnlace('#granja=corto')).toBeUndefined()
    expect(codigoDelEnlace('#otra-cosa')).toBeUndefined()
  })
})
