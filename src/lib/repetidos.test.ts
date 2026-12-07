import { describe, expect, it } from 'vitest'
import {
  cicloAnterior,
  gastosDelArranque,
  gastosDelMes,
  mesAnterior,
  omitidosVigentes,
} from './repetidos'
import { gasto, lote } from '../test/fixtures'

describe('cicloAnterior', () => {
  it('el último que empezó antes, del mismo galpón si lo hay', () => {
    const nuevo = lote({ id: 5, fechaInicio: '2026-12-01', galponId: 'g2' })
    const lotes = [
      lote({ id: 1, fechaInicio: '2026-08-01', galponId: 'g2' }),
      lote({ id: 2, fechaInicio: '2026-10-01', galponId: 'g1' }),
      lote({ id: 3, fechaInicio: '2026-10-15', galponId: 'g2' }),
      lote({ id: 4, fechaInicio: '2026-12-01', galponId: 'g2' }),
      nuevo,
    ]
    expect(cicloAnterior(nuevo, lotes)?.id).toBe(3)
    expect(cicloAnterior(lote({ id: 9, fechaInicio: '2026-12-10', galponId: 'g1' }), lotes)?.id).toBe(2)
    // Un galpón sin ciclos de antes: el último de cualquiera.
    expect(cicloAnterior(lote({ id: 9, fechaInicio: '2026-11-01', galponId: 'g9' }), lotes)?.id).toBe(3)
    expect(cicloAnterior(lote({ id: 9, fechaInicio: '2026-01-01' }), lotes)).toBeUndefined()
  })

  it('no cuenta los ciclos que mandó un socio', () => {
    const nuevo = lote({ id: 5, fechaInicio: '2026-12-01' })
    const socio = lote({ id: 6, fechaInicio: '2026-11-01', compartido: { de: 'Pedro', exportado: '', origen: '' } })
    expect(cicloAnterior(nuevo, [socio, nuevo])).toBeUndefined()
  })
})

describe('gastosDelArranque', () => {
  const anterior = lote({ id: 1, fechaInicio: '2026-10-01' })
  const nuevo = lote({ id: 2, fechaInicio: '2026-12-01' })
  const delAnterior = [
    gasto({ id: 1, loteId: 1, categoria: 'cama', descripcion: 'Cascarilla', monto: 3500, fecha: '2026-09-28' }),
    gasto({ id: 2, loteId: 1, categoria: 'transporte', descripcion: 'Flete de los pollitos', monto: 1500, fecha: '2026-10-01' }),
    gasto({ id: 3, loteId: 1, categoria: 'energia', descripcion: 'Gas', monto: 2000, fecha: '2026-10-01' }),
    gasto({ id: 4, loteId: 1, categoria: 'energia', descripcion: 'Gas', monto: 2000, fecha: '2026-10-05' }),
    // Lo que no se repite: el alimento, los pollitos, el equipo y lo de después.
    gasto({ id: 5, loteId: 1, categoria: 'alimento', descripcion: 'Iniciador', monto: 30000, fecha: '2026-10-01' }),
    gasto({ id: 6, loteId: 1, categoria: 'aves', monto: 38000, fecha: '2026-10-01' }),
    gasto({ id: 7, loteId: 1, categoria: 'equipo', descripcion: 'Bebederos', monto: 9000, fecha: '2026-10-02' }),
    gasto({ id: 8, loteId: 1, categoria: 'medicina', descripcion: 'Antibiótico', monto: 2500, fecha: '2026-10-20' }),
    gasto({ id: 9, loteId: 1, categoria: 'otros', descripcion: 'Viejo', monto: 100, fecha: '2026-08-01' }),
  ]

  it('propone lo del arranque del anterior en el mismo día del ciclo', () => {
    const p = gastosDelArranque(nuevo, anterior, delAnterior, [], '2026-12-03')
    expect(p.map((g) => [g.descripcion, g.monto, g.fecha])).toEqual([
      ['Cascarilla', 3500, '2026-11-28'],
      ['Flete de los pollitos', 1500, '2026-12-01'],
      ['Gas', 2000, '2026-12-01'],
      // El segundo gas todavía no toca: con la fecha de hoy.
      ['Gas', 2000, '2026-12-03'],
    ])
    expect(p.every((g) => g.loteId === 2)).toBe(true)
  })

  it('lo ya anotado en este ciclo no se propone, contando las veces', () => {
    const ya = [
      gasto({ id: 20, loteId: 2, categoria: 'energia', descripcion: 'GAS', monto: 2100, fecha: '2026-12-01' }),
      gasto({ id: 21, loteId: 2, categoria: 'cama', descripcion: 'cascarilla', monto: 3600, fecha: '2026-11-29' }),
    ]
    const p = gastosDelArranque(nuevo, anterior, delAnterior, ya, '2026-12-08')
    expect(p.map((g) => [g.descripcion, g.fecha])).toEqual([
      ['Flete de los pollitos', '2026-12-01'],
      ['Gas', '2026-12-05'],
    ])
  })

  it('sin ciclo anterior no hay nada que proponer', () => {
    expect(gastosDelArranque(nuevo, undefined, delAnterior, [], '2026-12-03')).toEqual([])
  })
})

describe('gastosDelMes', () => {
  const activo = lote({ id: 3, fechaInicio: '2026-11-20', galponId: 'g1' })
  const cerrado = lote({ id: 1, fechaInicio: '2026-09-01', estado: 'cerrado', galponId: 'g1' })
  const lotes = [cerrado, activo]
  const luz = (id: number, fecha: string, monto: number, loteId = 1) =>
    gasto({ id, loteId, categoria: 'energia', descripcion: 'Luz', monto, fecha })

  it('lo que se pagó una vez en cada uno de los dos meses pasados, cerca del mismo día', () => {
    const gastos = [luz(1, '2026-10-06', 2200), luz(2, '2026-11-05', 2350)]
    expect(gastosDelMes(gastos, lotes, '2026-12-01')).toEqual([])
    const [p] = gastosDelMes(gastos, lotes, '2026-12-02')
    // El ciclo de noviembre ya cerró: va al que está en curso en el mismo galpón.
    expect(p).toMatchObject({ descripcion: 'Luz', monto: 2350, fecha: '2026-12-02', loteId: 3, dia: 5 })
  })

  it('ya anotado este mes, o dicho que no, no vuelve', () => {
    const gastos = [luz(1, '2026-10-06', 2200), luz(2, '2026-11-05', 2350)]
    expect(gastosDelMes([...gastos, luz(3, '2026-12-04', 2400, 3)], lotes, '2026-12-10')).toEqual([])
    expect(gastosDelMes(gastos, lotes, '2026-12-10', ['energia:luz@2026-12'])).toEqual([])
    expect(gastosDelMes(gastos, lotes, '2026-12-10', ['energia:luz@2026-11'])).toHaveLength(1)
  })

  it('lo de cada ciclo no es del mes, aunque caiga en dos meses seguidos', () => {
    const gas = [
      gasto({ id: 1, loteId: 1, categoria: 'energia', descripcion: 'Gas', monto: 2000, fecha: '2026-10-01' }),
      gasto({ id: 2, loteId: 3, categoria: 'energia', descripcion: 'Gas', monto: 2000, fecha: '2026-11-28' }),
    ]
    expect(gastosDelMes(gas, lotes, '2026-12-29')).toEqual([])
    // Ni lo que se paga cada semana.
    const semanal = ['2026-10-03', '2026-10-10', '2026-11-07', '2026-11-14'].map((f, i) =>
      gasto({ id: 10 + i, loteId: 1, categoria: 'mano_obra', descripcion: 'Ayudante', monto: 3000, fecha: f }),
    )
    expect(gastosDelMes(semanal, lotes, '2026-12-20')).toEqual([])
  })

  it('sin ciclo en curso no hay dónde anotarlo', () => {
    const gastos = [luz(1, '2026-10-06', 2200), luz(2, '2026-11-05', 2350)]
    expect(gastosDelMes(gastos, [cerrado], '2026-12-10')).toEqual([])
  })

  it('en enero, los meses pasados son del año anterior', () => {
    expect(mesAnterior('2027-01')).toBe('2026-12')
    expect(mesAnterior('2026-12')).toBe('2026-11')
    const gastos = [luz(1, '2026-11-06', 2200), luz(2, '2026-12-05', 2350)]
    expect(gastosDelMes(gastos, lotes, '2027-01-04')).toHaveLength(1)
  })

  it('los omitidos de otros meses se olvidan', () => {
    expect(omitidosVigentes(['energia:luz@2026-11', 'energia:luz@2026-12'], '2026-12-10')).toEqual([
      'energia:luz@2026-12',
    ])
  })
})
