import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gasto, hace, lote, registro } from '../test/fixtures'
import { memoriaStorage } from '../test/storage'
import { computeMetrics } from './metrics'
import {
  ESQUEMA_REVISION,
  guardarRevision,
  instruccionesRevision,
  leerRevision,
  mensajeErrorRevision,
  resumenParaRevision,
  revisionGuardada,
  type CicloParaRevisar,
} from './revision'
import { ErrorLectura } from './claude'

function ciclo(patch: Partial<CicloParaRevisar> = {}): CicloParaRevisar {
  const l = lote({ nombre: 'Pollada de noviembre', cantidadInicial: 1000, costoInicial: 38000 })
  const registros = Array.from({ length: 29 }, (_, i) =>
    registro(i + 1, {
      id: i + 1,
      mortalidad: i === 27 ? 9 : 1,
      causa: i === 27 ? 'calor' : undefined,
      alimentoLb: 40 + i * 9,
      tempMaxC: i === 27 ? 35 : undefined,
    }),
  )
  const gastos = [gasto({ categoria: 'alimento', monto: 52000 }), gasto({ id: 2, categoria: 'cama', monto: 3500 })]
  const metrics = computeMetrics(l, registros, gastos, [])
  return {
    lote: l,
    registros,
    gastos,
    ingresos: [],
    pesajes: [{ id: 1, loteId: 1, fecha: hace(4), pesos: [2.9, 3.1, 3.3], creado: 0 }],
    aplicaciones: [],
    metrics,
    alertas: [{ nivel: 'warn', texto: 'Ayer murieron 9: más de lo normal' }],
    hoy: hace(0),
    ...patch,
  }
}

describe('revisión con IA', () => {
  it('el resumen lleva los números del ciclo, por semana y por día', () => {
    const t = resumenParaRevision(ciclo())
    expect(t).toContain(`Ciclo «Pollada de noviembre», en curso: hoy ${hace(0)} es el día 30.`)
    expect(t).toMatch(/Entraron 1000 pollitos\. Vivas 963; muertas 37 \(3\.7 %; lo normal a este día, hasta 2\.7 %\)/)
    expect(t).toContain('- Semana 1: 6 muertas, 0 descartadas')
    expect(t).toContain(`- ${hace(2)}, día 28: 9 muertas (calor), 283 lb de alimento, 35 °C (lo recomendado a su edad,`)
    expect(t).toContain('Pesaje del')
    expect(t).toContain('3 aves, promedio 3.1 lb, de 2.9 a 3.3 lb')
    expect(t).toContain('Dinero: gastado RD$93500 (pollitos RD$38000; alimento RD$52000; cama (cascarilla, viruta) RD$3500). Vendido RD$0.')
    expect(t).toContain('Avisos que da la app hoy: Ayer murieron 9: más de lo normal.')
    expect(t).toContain('falta 1 día por anotar')
    expect(t).toContain(`- ${hace(3)}, día 27: 1 muerta, 274 lb de alimento`)
  })

  it('compara con los ciclos cerrados, sin el mismo', () => {
    const cerrado = lote({ id: 7, nombre: 'Pollada de agosto', estado: 'cerrado', fechaInicio: hace(120), fechaCierre: hace(78) })
    const c = ciclo()
    const t = resumenParaRevision({
      ...c,
      cerrados: [
        { lote: cerrado, metrics: computeMetrics(cerrado, [], [], []) },
        { lote: c.lote, metrics: c.metrics },
      ],
    })
    expect(t).toContain('Sus ciclos anteriores, ya cerrados:')
    expect(t).toContain('- «Pollada de agosto»')
    expect(t.match(/«Pollada de noviembre»/g)).toHaveLength(1)
  })

  it('de un ciclo cerrado dice el resultado y no lo que falta anotar', () => {
    const c = ciclo()
    const l = { ...c.lote, estado: 'cerrado' as const, fechaCierre: hace(1) }
    const t = resumenParaRevision({ ...c, lote: l, metrics: computeMetrics(l, c.registros, c.gastos, []) })
    expect(t).toContain(`cerrado el ${hace(1)} con 29 días`)
    expect(t).toContain('Resultado: ganancia')
    expect(t).not.toContain('por anotar')
    expect(instruccionesRevision('x', false)).toContain('Este ciclo ya cerró')
  })

  it('las instrucciones llevan el resumen entre marcas', () => {
    const t = instruccionesRevision('Ciclo «A»', true)
    expect(t).toContain('<ciclo>\nCiclo «A»\n</ciclo>')
    expect(t).toContain('No recomiendes medicinas por nombre ni dosis')
    expect(ESQUEMA_REVISION.required).toEqual(['titular', 'puntos'])
  })

  it('lo que vuelve se limpia: sin titular no hay revisión, y como mucho cinco puntos', () => {
    expect(leerRevision({ titular: '  ', puntos: [] })).toBeUndefined()
    expect(leerRevision(null)).toBeUndefined()
    const r = leerRevision({
      titular: 'Va bien,   pero ojo con el calor',
      puntos: [
        ...Array.from({ length: 6 }, (_, i) => ({ tipo: 'hacer', texto: `Punto ${i}` })),
        { tipo: 'raro', texto: 'no' },
      ],
    })
    expect(r?.titular).toBe('Va bien, pero ojo con el calor')
    expect(r?.puntos).toHaveLength(5)
  })

  it('los errores se dicen para la revisión', () => {
    expect(mensajeErrorRevision(new ErrorLectura('sin_internet'))).toMatch(/cuando haya señal/)
    expect(mensajeErrorRevision(new ErrorLectura('sin_saldo'))).toMatch(/saldo/)
    expect(mensajeErrorRevision(new Error('x'))).toBe('No salió la revisión. Intenta otra vez.')
  })

  describe('guardada en el aparato', () => {
    beforeEach(() => {
      vi.stubGlobal('localStorage', memoriaStorage())
    })

    it('se guarda la última de cada ciclo y se lee', () => {
      const r = { titular: 'Bien', puntos: [{ tipo: 'bien' as const, texto: 'Todo en orden' }], creado: 5, dia: 20 }
      expect(revisionGuardada(1)).toBeUndefined()
      guardarRevision(1, r)
      expect(revisionGuardada(1)).toEqual(r)
      guardarRevision(1, { ...r, titular: 'Otra', creado: 6 })
      expect(revisionGuardada(1)?.titular).toBe('Otra')
    })

    it('se quedan las veinte más recientes', () => {
      for (let i = 1; i <= 22; i++) guardarRevision(i, { titular: `R${i}`, puntos: [], creado: i, dia: 1 })
      expect(revisionGuardada(1)).toBeUndefined()
      expect(revisionGuardada(2)).toBeUndefined()
      expect(revisionGuardada(3)?.titular).toBe('R3')
      expect(revisionGuardada(22)?.titular).toBe('R22')
    })

    it('lo que no es una revisión no se lee', () => {
      localStorage.setItem('avicontrol.revisiones', JSON.stringify({ 1: { titular: 'x' } }))
      expect(revisionGuardada(1)).toBeUndefined()
      localStorage.setItem('avicontrol.revisiones', 'no es json')
      expect(revisionGuardada(1)).toBeUndefined()
    })
  })
})
