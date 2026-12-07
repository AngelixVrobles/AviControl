import { describe, expect, it } from 'vitest'
import { ARRANQUE_MS, momentoSeguro, type Momento } from './momentoSeguro'

const quieta: Momento = { oculta: false, hojaAbierta: false, escribiendo: false, tocada: false, msDesdeQueSeVe: 1000 }

describe('cuándo se pone sola la versión nueva', () => {
  it('al salir de la app, que es cuando menos estorba', () => {
    expect(momentoSeguro({ ...quieta, oculta: true, tocada: true, msDesdeQueSeVe: 3_600_000 })).toBe(true)
  })

  it('recién abierta o recién vuelta, antes de tocar nada', () => {
    expect(momentoSeguro(quieta)).toBe(true)
    expect(momentoSeguro({ ...quieta, msDesdeQueSeVe: ARRANQUE_MS - 1 })).toBe(true)
  })

  it('no si ya se tocó la pantalla o pasaron los primeros segundos: sale el aviso', () => {
    expect(momentoSeguro({ ...quieta, tocada: true })).toBe(false)
    expect(momentoSeguro({ ...quieta, msDesdeQueSeVe: ARRANQUE_MS })).toBe(false)
  })

  it('nunca con una hoja abierta ni escribiendo, aunque la app esté fuera de la vista', () => {
    expect(momentoSeguro({ ...quieta, hojaAbierta: true })).toBe(false)
    expect(momentoSeguro({ ...quieta, escribiendo: true })).toBe(false)
    expect(momentoSeguro({ ...quieta, oculta: true, hojaAbierta: true })).toBe(false)
    expect(momentoSeguro({ ...quieta, oculta: true, escribiendo: true })).toBe(false)
  })
})
