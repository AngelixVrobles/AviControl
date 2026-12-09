import { describe, expect, it } from 'vitest'
import {
  diasParaDictar,
  ESQUEMA_DICTADO,
  hayAlgo,
  instruccionesDictado,
  juntarNota,
  leerDictado,
  mensajeErrorDictado,
  resumenDictado,
  type ContextoDictado,
} from './dictado'
import { ErrorLectura } from './claude'

const ctx: ContextoDictado = { hoy: '2026-12-08', fechaInicio: '2026-11-10', tope: '2026-12-08', unidad: 'qq' }

/** Lo que devuelve la API, con todo en «» menos lo que se pasa. */
const respuesta = (o: Record<string, unknown>) => ({
  fecha: '',
  muertos: '',
  causa: '',
  descarte: '',
  alimento: '',
  unidad_alimento: '',
  tipo_alimento: '',
  agua: '',
  unidad_agua: '',
  temperatura: '',
  unidad_temperatura: '',
  humedad: '',
  peso: '',
  unidad_peso: '',
  sin_pesar: false,
  nota: '',
  ...o,
})

describe('dictar el día', () => {
  it('el esquema pide todos sus campos', () => {
    expect(ESQUEMA_DICTADO.required.sort()).toEqual(Object.keys(ESQUEMA_DICTADO.properties).sort())
  })

  it('nombra los días que se pueden decir, con hoy y ayer', () => {
    const dias = diasParaDictar(ctx)
    expect(dias).toHaveLength(8)
    expect(dias[0]).toEqual({ fecha: '2026-12-08', dia: 28, nombre: 'hoy, martes 8 de diciembre' })
    expect(dias[1].nombre).toBe('ayer, lunes 7 de diciembre')
    expect(dias[2].nombre).toBe('anteayer, domingo 6 de diciembre')
    expect(dias[3].nombre).toBe('sábado 5 de diciembre')
    // Un ciclo que empezó hace tres días no tiene días de antes.
    expect(diasParaDictar({ ...ctx, fechaInicio: '2026-12-06' }).map((d) => d.dia)).toEqual([2, 1, 0])
  })

  it('las instrucciones llevan los días y lo dicho entre marcas', () => {
    const t = instruccionesDictado('  murieron 3, se dieron 9 sacos ', ctx)
    expect(t).toContain('ayer, lunes 7 de diciembre = 2026-12-07 (día 27 del ciclo)')
    expect(t).toContain('<dicho>murieron 3, se dieron 9 sacos</dicho>')
  })

  it('pasa todo a las unidades del registro', () => {
    expect(
      leerDictado(
        respuesta({
          muertos: '3',
          causa: 'calor',
          alimento: '9',
          unidad_alimento: 'quintales',
          tipo_alimento: 'engorde',
          agua: '150',
          unidad_agua: 'galones',
          temperatura: '95',
          unidad_temperatura: 'F',
          humedad: '70',
          peso: '2',
          unidad_peso: 'kilos',
        }),
        ctx,
      ),
    ).toEqual({
      mortalidad: 3,
      causa: 'calor',
      alimentoLb: 900,
      alimentoFase: 'engorde',
      aguaL: 568,
      aguaGalones: 150,
      tempMaxC: 35,
      humedadPct: 70,
      pesoLb: 4.41,
    })
    expect(leerDictado(respuesta({ alimento: '20', unidad_alimento: 'kilos', peso: '70', unidad_peso: 'onzas' }), ctx)).toEqual({
      alimentoLb: 44.1,
      pesoLb: 4.38,
    })
  })

  it('sin unidad, el alimento va en la del productor y el agua en litros', () => {
    expect(leerDictado(respuesta({ alimento: '2.5', agua: '600' }), ctx)).toEqual({ alimentoLb: 250, aguaL: 600 })
    expect(leerDictado(respuesta({ alimento: '250' }), { ...ctx, unidad: 'lb' })).toEqual({ alimentoLb: 250 })
  })

  it('lo que no puede ser no pasa', () => {
    expect(
      leerDictado(
        respuesta({
          muertos: '2.5',
          descarte: '-1',
          temperatura: '330',
          humedad: '140',
          peso: '45',
          causa: 'brujeria',
          tipo_alimento: 'maiz',
          fecha: '2026-11-01',
        }),
        ctx,
      ),
    ).toEqual({})
    expect(leerDictado('no es un objeto', ctx)).toEqual({})
  })

  it('cero muertos cuenta: se dijo que no murió ninguno', () => {
    expect(leerDictado(respuesta({ muertos: '0' }), ctx)).toEqual({ mortalidad: 0 })
  })

  it('la fecha solo si es de la lista', () => {
    expect(leerDictado(respuesta({ fecha: '2026-12-07' }), ctx)).toEqual({ fecha: '2026-12-07' })
    expect(leerDictado(respuesta({ fecha: '2026-12-09' }), ctx)).toEqual({})
    expect(leerDictado(respuesta({ fecha: 'ayer' }), ctx)).toEqual({})
  })

  it('sin pesar solo si no dijo un peso', () => {
    expect(leerDictado(respuesta({ sin_pesar: true }), ctx)).toEqual({ sinPesar: true })
    expect(leerDictado(respuesta({ sin_pesar: true, peso: '4.2' }), ctx)).toEqual({ pesoLb: 4.2 })
  })

  it('sabe cuándo no entendió nada', () => {
    expect(hayAlgo(leerDictado(respuesta({}), ctx))).toBe(false)
    expect(hayAlgo(leerDictado(respuesta({ nota: 'Se dañó un bebedero' }), ctx))).toBe(true)
  })

  it('dice en una línea lo que puso, sin partir el número de su unidad', () => {
    const resumen = (...a: Parameters<typeof resumenDictado>) => resumenDictado(...a).replace(/\u00a0/g, '_')
    expect(resumen({ mortalidad: 3, causa: 'calor', alimentoLb: 900, aguaL: 600, tempMaxC: 34 }, 'qq')).toBe(
      '3 muertos (calor), 9_qq de alimento, 600_L de agua y 34_°C',
    )
    expect(resumen({ mortalidad: 0, alimentoLb: 250, alimentoFase: 'engorde', sinPesar: true }, 'lb')).toBe(
      'ningún muerto, 250_lb de engorde y sin pesar',
    )
    expect(resumen({ mortalidad: 1, pesoLb: 4.25, nota: 'x' }, 'qq')).toBe('1 muerto, 4.25_lb por ave y una nota')
    expect(resumen({ aguaL: 568, aguaGalones: 150 }, 'qq')).toBe('568_L de agua (150_galones)')
  })

  it('la nota nueva va después de la que había', () => {
    expect(juntarNota('', 'Se dañó un bebedero')).toBe('Se dañó un bebedero')
    expect(juntarNota('Vino el veterinario.', 'Se dañó un bebedero')).toBe('Vino el veterinario. Se dañó un bebedero')
    expect(juntarNota('Se dañó un bebedero', 'se dañó un bebedero')).toBe('Se dañó un bebedero')
  })

  it('los errores se dicen para el registro', () => {
    expect(mensajeErrorDictado(new ErrorLectura('sin_internet'))).toMatch(/anótalo a mano/)
    expect(mensajeErrorDictado(new ErrorLectura('clave_mala'))).toMatch(/clave no es válida/)
    expect(mensajeErrorDictado(new Error('x'))).toMatch(/No se pudo entender/)
  })
})
