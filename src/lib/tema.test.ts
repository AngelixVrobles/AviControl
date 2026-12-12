import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PALETA } from '../../tailwind.config.js'
import { CLAVE_TEMA, FONDO, colorDeLaBarra, temaGuardado } from './tema'

describe('el tema de la pantalla', () => {
  it('lo que no es claro ni oscuro es automático', () => {
    expect(temaGuardado('claro')).toBe('claro')
    expect(temaGuardado('oscuro')).toBe('oscuro')
    expect(temaGuardado(null)).toBe('auto')
    expect(temaGuardado('dark')).toBe('auto')
  })

  it('la barra del navegador va del color del fondo', () => {
    const claro = '(prefers-color-scheme: light)'
    const oscuro = '(prefers-color-scheme: dark)'
    // En automático, cada meta con el suyo; fijado, las dos con el elegido.
    expect(colorDeLaBarra('auto', claro)).toBe(FONDO.claro)
    expect(colorDeLaBarra('auto', oscuro)).toBe(FONDO.oscuro)
    expect(colorDeLaBarra('oscuro', claro)).toBe(FONDO.oscuro)
    expect(colorDeLaBarra('claro', oscuro)).toBe(FONDO.claro)
  })

  it('los fondos son los de la paleta', () => {
    expect(FONDO).toEqual({ claro: PALETA.claro.paper, oscuro: PALETA.oscuro.paper })
  })

  // index.html pone el tema antes de pintar con su propio script: si la clave
  // o los colores se apartan de los de aquí, volvería el destello al abrir.
  it('index.html lo pone igual antes de pintar', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html).toContain(`localStorage.getItem('${CLAVE_TEMA}')`)
    expect(html).toContain(`content="${FONDO.claro}" media="(prefers-color-scheme: light)"`)
    expect(html).toContain(`content="${FONDO.oscuro}" media="(prefers-color-scheme: dark)"`)
    expect(html).toContain(`tema === 'oscuro' ? '${FONDO.oscuro}' : '${FONDO.claro}'`)
  })
})
