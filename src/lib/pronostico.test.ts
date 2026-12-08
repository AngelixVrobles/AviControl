import { describe, expect, it } from 'vitest'
import {
  calorQueViene,
  DIFERENCIA_SUPUESTA,
  diferenciaDelGalpon,
  horaEnPalabras,
  leerPronostico,
  queHacer,
  rangoDeHoras,
} from './pronostico'
import { lote } from '../test/fixtures'

// Un día de la costa: 24 °C de madrugada, lo más caliente a las 2 de la tarde.
const curva = (max: number) =>
  Array.from({ length: 24 }, (_, h) => Math.round((max - 9 + 9 * Math.max(0, Math.cos(((h - 14) / 10) * Math.PI))) * 10) / 10)

function openMeteo(maxHoy: number, maxManana: number) {
  const dias = ['2026-12-07', '2026-12-08']
  const temps = [...curva(maxHoy), ...curva(maxManana)]
  return {
    latitude: 19.45,
    longitude: -70.69,
    hourly: {
      time: dias.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`)),
      temperature_2m: temps,
      relative_humidity_2m: temps.map(() => 55),
    },
    daily: {
      time: ['2026-12-04', '2026-12-05', '2026-12-06', ...dias],
      temperature_2m_max: [31, 32, null, maxHoy, maxManana],
    },
  }
}

describe('leerPronostico', () => {
  it('saca las horas y las máximas, y deja fuera lo que falta', () => {
    const p = leerPronostico(openMeteo(30, 33))!
    expect(p.horas).toHaveLength(48)
    expect(p.horas[14]).toEqual({ hora: '2026-12-07T14:00', tempC: 30, humedad: 55 })
    expect(p.maximas).toEqual({ '2026-12-04': 31, '2026-12-05': 32, '2026-12-07': 30, '2026-12-08': 33 })
  })

  it('lo que no es un pronóstico no se lee', () => {
    expect(leerPronostico({ error: true, reason: 'limit' })).toBeUndefined()
    expect(leerPronostico(null)).toBeUndefined()
    expect(leerPronostico({ hourly: { time: ['x'], temperature_2m: [null] } })).toBeUndefined()
  })
})

describe('diferenciaDelGalpon', () => {
  const maximas = { '2026-12-01': 32, '2026-12-02': 31, '2026-12-03': 33, '2026-12-04': 32 }

  it('sin tres días anotados, la supuesta', () => {
    expect(diferenciaDelGalpon([{ fecha: '2026-12-01', tempMaxC: 35 }], maximas)).toEqual({
      grados: DIFERENCIA_SUPUESTA,
      dias: 0,
    })
  })

  it('la del medio de lo anotado contra afuera: un día anotado temprano no la tuerce', () => {
    const registros = [
      { fecha: '2026-12-01', tempMaxC: 35 },
      { fecha: '2026-12-02', tempMaxC: 34 },
      { fecha: '2026-12-03', tempMaxC: 36.5 },
      // Anotada a las 8 de la mañana.
      { fecha: '2026-12-04', tempMaxC: 25 },
      // Sin la de afuera, no cuenta.
      { fecha: '2026-11-01', tempMaxC: 40 },
    ]
    expect(diferenciaDelGalpon(registros, maximas)).toEqual({ grados: 3, dias: 4 })
  })
})

describe('calorQueViene', () => {
  const p = leerPronostico(openMeteo(30, 33))!
  // El día 30 mañana: pollo grande.
  const grande = lote({ id: 1, nombre: 'Pollada', fechaInicio: '2026-11-08' })
  const supuesta = { grados: 2, dias: 0 }

  it('avisa el día antes si el galpón va a pasar de 34 °C con pollo grande, con las horas', () => {
    const c = calorQueViene(p, [grande], supuesta, { fecha: '2026-12-07', hora: 18 })!
    expect(c).toMatchObject({ fecha: '2026-12-08', cuando: 'mañana', afueraC: 33, hora: 14, galponC: 35 })
    expect(c.ciclos).toHaveLength(1)
    expect(c.ciclos[0].juicio).toMatchObject({ nivel: 'peligro', dia: 30 })
    // Afuera a 32 o más: de la 1 a las 3, y hasta las 4 que se acaba esa hora.
    expect([c.ciclos[0].desde, c.ciclos[0].hasta]).toEqual([13, 15])
  })

  it('con un galpón que no sube tanto, no es peligro', () => {
    expect(calorQueViene(p, [grande], { grados: 0.5, dias: 10 }, { fecha: '2026-12-07', hora: 18 })).toBeUndefined()
  })

  it('lo que queda de hoy va primero, hasta las 3 de la tarde', () => {
    const caliente = leerPronostico(openMeteo(34, 33))!
    expect(calorQueViene(caliente, [grande], supuesta, { fecha: '2026-12-07', hora: 9 })?.cuando).toBe('hoy')
    expect(calorQueViene(caliente, [grande], supuesta, { fecha: '2026-12-07', hora: 16 })?.cuando).toBe('mañana')
  })

  it('los ciclos cerrados o de un socio no cuentan', () => {
    const cerrado = { ...grande, estado: 'cerrado' as const }
    expect(calorQueViene(p, [cerrado], supuesta, { fecha: '2026-12-07', hora: 18 })).toBeUndefined()
  })
})

describe('las palabras', () => {
  it('las horas como se dicen', () => {
    expect(horaEnPalabras(11)).toBe('las 11 de la mañana')
    expect(horaEnPalabras(12)).toBe('las 12 del mediodía')
    expect(horaEnPalabras(13)).toBe('la 1 de la tarde')
    expect(horaEnPalabras(16)).toBe('las 4 de la tarde')
    expect(horaEnPalabras(20)).toBe('las 8 de la noche')
    expect(rangoDeHoras(11, 15)).toBe('de las 11 de la mañana a las 3 de la tarde')
    expect(rangoDeHoras(13, 16)).toBe('de la 1 a las 4 de la tarde')
    expect(rangoDeHoras(12, 16)).toBe('de las 12 del mediodía a las 4 de la tarde')
  })

  it('qué preparar, con las horas sin comida', () => {
    const p = leerPronostico(openMeteo(30, 33))!
    const c = calorQueViene(p, [lote({ fechaInicio: '2026-11-08' })], { grados: 2, dias: 0 }, { fecha: '2026-12-07', hora: 18 })!
    expect(queHacer(c.ciclos[0], 'mañana')).toBe(
      'Prepara desde hoy el agua fresca con electrolitos, los ventiladores y las cortinas abiertas. De la 1 a las 4 de la tarde, sin comida.',
    )
  })
})
