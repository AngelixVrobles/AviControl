import { describe, expect, it } from 'vitest'
import { cuentasPorCobrar } from './cobros'
import {
  comprarParaPedido,
  comprarSinPesaje,
  enlaceWhatsApp,
  mensajeCobro,
  mensajePedido,
  numeroWhatsApp,
  quintalesAPedir,
} from './whatsapp'
import { alimentoPorTipo } from './alimentos'
import { computeMetrics } from './metrics'
import { alimentoAcumEstandarLb } from './standards'
import { gasto, hace, ingreso, lote, registro } from '../test/fixtures'

describe('numeroWhatsApp', () => {
  it('a los números de aquí les pone el 1 del país', () => {
    expect(numeroWhatsApp('809-555-1234')).toBe('18095551234')
    expect(numeroWhatsApp('(829) 555 1234')).toBe('18295551234')
    expect(numeroWhatsApp('849.555.1234')).toBe('18495551234')
  })

  it('deja los que ya traen el país, con + o con 00', () => {
    expect(numeroWhatsApp('+1 809 555 1234')).toBe('18095551234')
    expect(numeroWhatsApp('1-809-555-1234')).toBe('18095551234')
    expect(numeroWhatsApp('00 34 612 345 678')).toBe('34612345678')
  })

  it('sin el código de área no se adivina', () => {
    expect(numeroWhatsApp('555-1234')).toBeUndefined()
    expect(numeroWhatsApp('')).toBeUndefined()
    expect(numeroWhatsApp(undefined)).toBeUndefined()
    expect(numeroWhatsApp('0809555123')).toBeUndefined()
  })
})

describe('enlaceWhatsApp', () => {
  it('lleva el número y el mensaje con sus acentos y saltos de línea', () => {
    expect(enlaceWhatsApp('Hola, ¿cómo estás?\nGracias', '809 555 1234')).toBe(
      'https://wa.me/18095551234?text=Hola%2C%20%C2%BFc%C3%B3mo%20est%C3%A1s%3F%0AGracias',
    )
  })

  it('sin número, WhatsApp pregunta a quién mandarlo', () => {
    expect(enlaceWhatsApp('Hola')).toBe('https://wa.me/?text=Hola')
    expect(enlaceWhatsApp('Hola', '555')).toBe('https://wa.me/?text=Hola')
  })
})

describe('mensajeCobro', () => {
  const hoy = '2026-11-30'
  const lotes = [lote({ id: 1, nombre: 'Galpón 1' })]

  it('cada venta con sus libras y su precio, lo abonado y el total', () => {
    const { compradores } = cuentasPorCobrar(
      [
        ingreso({ id: 1, fecha: '2026-11-12', comprador: 'Juan', credito: true, cobros: [], pesoLb: 250, precioLb: 65, monto: 16250 }),
        ingreso({
          id: 2,
          fecha: '2026-11-20',
          comprador: 'Juan',
          credito: true,
          pesoLb: 180,
          precioLb: 95,
          monto: 17100,
          arreglado: { rindePct: 75 },
          cobros: [{ fecha: '2026-11-25', monto: 5000 }],
        }),
      ],
      lotes,
      hoy,
    )
    expect(mensajeCobro(compradores[0])).toBe(
      [
        'Hola Juan, saludos. Te paso la cuenta de lo que queda pendiente:',
        '',
        '• 12 nov: 250 lb a RD$65 = RD$16,250',
        '• 20 nov: 180 lb arregladas a RD$95 = RD$17,100; abonaste RD$5,000, quedan RD$12,100',
        '',
        'Total pendiente: RD$28,350.',
        'Gracias.',
      ].join('\n'),
    )
  })

  it('sin peso, cuenta los pollos; sin nombre, saluda sin nombre', () => {
    const { compradores } = cuentasPorCobrar(
      [ingreso({ fecha: '2026-11-12', credito: true, cobros: [], cantidad: 12, monto: 6000 })],
      lotes,
      hoy,
    )
    const texto = mensajeCobro(compradores[0])
    expect(texto.startsWith('Hola, saludos.')).toBe(true)
    expect(texto).toContain('• 12 nov: 12 pollos = RD$6,000')
  })

  it('lo que no es de pollos va con lo que se escribió', () => {
    const { compradores } = cuentasPorCobrar(
      [ingreso({ tipo: 'otros', descripcion: 'Gallinaza', fecha: '2026-11-12', comprador: 'Pedro', credito: true, cobros: [], monto: 3000 })],
      lotes,
      hoy,
    )
    expect(mensajeCobro(compradores[0])).toContain('• 12 nov: Gallinaza = RD$3,000')
  })
})

describe('mensajePedido', () => {
  const hoy = '2026-12-07'

  it('los quintales de cada tipo, enteros y hacia arriba', () => {
    expect(quintalesAPedir(1230)).toBe(13)
    expect(quintalesAPedir(1203)).toBe(12)
    expect(quintalesAPedir(20)).toBe(1)
    expect(quintalesAPedir(0)).toBe(0)
  })

  it('pide lo que falta para el día en que se acaba lo del almacén', () => {
    expect(
      mensajePedido({
        comprar: [
          { fase: 'crecimiento', lb: 480 },
          { fase: 'engorde', lb: 1950 },
        ],
        para: '2026-12-12',
        hoy,
      }),
    ).toBe(
      'Hola, saludos. Necesito 5 quintales de crecimiento y 20 quintales de engorde para el sábado 12 de diciembre. ¿Me lo puedes mandar? Gracias.',
    )
  })

  it('si ya no alcanza, lo antes posible; si alcanza hasta hoy, para mañana', () => {
    const comprar = [{ fase: 'engorde' as const, lb: 100 }]
    expect(mensajePedido({ comprar, para: hoy, hoy })).toContain('1 quintal de engorde lo antes posible.')
    expect(mensajePedido({ comprar, hoy })).toContain('lo antes posible.')
    expect(mensajePedido({ comprar, para: '2026-12-08', hoy })).toContain('1 quintal de engorde para mañana.')
  })

  it('reparte lo que falta como la proyección, para que diga lo mismo que la ficha', () => {
    expect(
      comprarParaPedido(
        {
          comprarPorTipo: [
            { fase: 'crecimiento', lb: 400 },
            { fase: 'engorde', lb: 1600 },
          ],
          alimentoPorComprarLb: 2500,
        },
        'crecimiento',
      ),
    ).toEqual([
      { fase: 'crecimiento', lb: 500 },
      { fase: 'engorde', lb: 2000 },
    ])
    expect(comprarParaPedido({ comprarPorTipo: [], alimentoPorComprarLb: 800 }, 'iniciador')).toEqual([
      { fase: 'iniciador', lb: 800 },
    ])
    expect(comprarParaPedido({ comprarPorTipo: [{ fase: 'engorde', lb: 300 }], alimentoPorComprarLb: 0 }, 'engorde')).toEqual([])
  })

  it('sin pesajes, lo que falta hasta el día de venta sale del estándar, con lo del almacén primero', () => {
    const l = lote({ cantidadInicial: 1000, fechaInicio: hace(20) })
    const registros = Array.from({ length: 19 }, (_, i) => registro(i + 1, { fecha: hace(19 - i), alimentoLb: 150 }))
    const gastos = [gasto({ categoria: 'alimento', fase: 'iniciador', cantidadQq: 30, monto: 42000, fecha: hace(20) })]
    const m = computeMetrics(l, registros, gastos, [])
    const pedido = comprarSinPesaje(alimentoPorTipo(l, registros, gastos, m), m)
    // Quedan 150 lb de iniciador; se vende el día 35, al llegar al peso. Lo
    // que falta es el iniciador hasta el día 24 y el crecimiento después.
    expect(m.diaObjetivo).toBe(35)
    expect(pedido.map((c) => c.fase)).toEqual(['iniciador', 'crecimiento'])
    const comer = (alimentoAcumEstandarLb(35) - alimentoAcumEstandarLb(20)) * 1000
    expect(pedido.reduce((a, c) => a + c.lb, 0)).toBeCloseTo(comer - 150, 0)
    expect(comprarSinPesaje(alimentoPorTipo(l, registros, gastos, m), { ...m, avesVivas: 0 })).toEqual([])
  })
})
