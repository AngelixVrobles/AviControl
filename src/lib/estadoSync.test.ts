import { describe, expect, it } from 'vitest'
import { textoEstado } from './estadoSync'
import { haceRato } from './format'

const ahora = Date.UTC(2026, 11, 4, 15, 0)

describe('cómo va la sincronización', () => {
  it('al día, con cuándo fue la última vez', () => {
    expect(textoEstado({ corriendo: false, pendientes: 0, ultima: ahora - 5 * 60_000, ahora })).toEqual({
      texto: 'Al día · hace 5 min',
      tono: 'ok',
    })
    expect(textoEstado({ corriendo: false, pendientes: 0, ahora }).texto).toBe('Al día')
  })

  it('mandando, o con cambios esperando', () => {
    expect(textoEstado({ corriendo: true, pendientes: 1, ahora }).texto).toBe('Mandando 1 cambio…')
    expect(textoEstado({ corriendo: true, pendientes: 0, ahora }).texto).toBe('Sincronizando…')
    expect(textoEstado({ corriendo: false, pendientes: 12, ahora })).toEqual({ texto: '12 cambios por mandar.', tono: 'espera' })
  })

  it('sin internet espera; lo demás es un problema que se dice', () => {
    expect(textoEstado({ corriendo: false, pendientes: 3, error: 'sin_internet', ahora })).toEqual({
      texto: 'Sin internet. Lo anotado se manda cuando vuelva la señal. Faltan 3 cambios por mandar.',
      tono: 'espera',
    })
    expect(textoEstado({ corriendo: false, pendientes: 0, error: 'sin_base', ahora }).tono).toBe('mal')
  })
})

describe('hace cuánto', () => {
  it('en minutos u horas el mismo día; en días después', () => {
    expect(haceRato(ahora - 20_000, ahora)).toBe('hace un momento')
    expect(haceRato(ahora - 59 * 60_000, ahora)).toBe('hace 59 min')
    expect(haceRato(ahora - 3 * 3_600_000, ahora)).toBe('hace 3 h')
    expect(haceRato(ahora - 26 * 3_600_000, ahora)).toBe('ayer')
    expect(haceRato(ahora - 5 * 86_400_000, ahora)).toBe('hace 5 días')
  })
})
