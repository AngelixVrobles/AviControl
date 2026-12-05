import { describe, expect, it } from 'vitest'
import type { Gasto, Ingreso, Lote, Registro } from '../db/schema'
import { celda, columnasDias, columnasGastos, columnasVentas, fechaTabla, ordenar, totalDe, type Contexto } from './tablas'

const lote = { id: 1, nombre: 'Pollada de noviembre', fechaInicio: '2026-11-01' } as Lote
const otro = { id: 2, nombre: 'Pollada de diciembre', fechaInicio: '2026-12-01' } as Lote
const ctx: Contexto = { lotes: new Map([[1, lote], [2, otro]]), unidad: 'qq', conCiclo: false, hoy: '2026-12-04' }

const dia = (fecha: string, patch: Partial<Registro> = {}) =>
  ({ id: Math.random(), loteId: 1, fecha, mortalidad: 0, descarte: 0, alimentoLb: 0, creado: 1, ...patch }) as Registro

describe('las tablas', () => {
  const dias = [
    dia('2026-11-03', { mortalidad: 4, alimentoLb: 150, pesoPromedio: 0.31 }),
    dia('2026-11-02', { mortalidad: 9, alimentoLb: 120 }),
    dia('2026-11-04', { mortalidad: 2, alimentoLb: 180, pesoPromedio: 0.4 }),
    dia('2026-11-05', { soloPeso: true, pesoPromedio: 0.48 }),
  ]
  const cols = columnasDias(dias, ctx)
  const col = (id: string) => cols.find((c) => c.id === id)!

  it('salen solo las columnas que tienen algo, con el alimento en la unidad del productor', () => {
    expect(cols.map((c) => c.titulo)).toEqual(['Fecha', 'Día', 'Bajas', 'Alimento (qq)', 'Peso (lb)', 'Nota'])
    expect(columnasDias(dias, { ...ctx, unidad: 'lb', conCiclo: true }).map((c) => c.titulo)).toEqual([
      'Fecha',
      'Día',
      'Ciclo',
      'Bajas',
      'Alimento (lb)',
      'Peso (lb)',
      'Nota',
    ])
  })

  it('cada celda se escribe como se lee, y el día del ciclo sale de la fecha', () => {
    const r = dias[0]
    expect(celda(r, col('fecha'))).toBe('3 nov')
    expect(celda(r, col('dia'))).toBe('2')
    expect(celda(r, col('alimento'))).toBe('1.5')
    expect(celda(r, col('peso'))).toBe('0.31')
    // El día que solo se pesó no tiene bajas ni alimento: vacío, no cero.
    expect(celda(dias[3], col('bajas'))).toBe('')
    expect(celda(dias[3], col('nota'))).toBe('Solo pesaje')
  })

  it('ordena por la columna, y lo vacío va al final en los dos sentidos', () => {
    const fechas = (fs: Registro[]) => fs.map((r) => r.fecha.slice(8))
    expect(fechas(ordenar(dias, col('fecha'), true))).toEqual(['02', '03', '04', '05'])
    expect(fechas(ordenar(dias, col('fecha'), false))).toEqual(['05', '04', '03', '02'])
    expect(fechas(ordenar(dias, col('bajas'), false))).toEqual(['02', '03', '04', '05'])
    expect(fechas(ordenar(dias, col('bajas'), true))).toEqual(['04', '03', '02', '05'])
    expect(fechas(ordenar(dias, col('peso'), true))).toEqual(['03', '04', '05', '02'])
  })

  it('abajo, las sumas; del peso, el último que se tomó', () => {
    expect(totalDe(dias, col('bajas'))).toBe('15')
    expect(totalDe(dias, col('alimento'))).toBe('4.5')
    expect(totalDe(dias, col('peso'))).toBe('0.48 el 5 nov')
    expect(totalDe(dias, col('fecha'))).toBeUndefined()
  })

  it('el mismo día, en el orden en que se anotó', () => {
    const a = dia('2026-11-02', { creado: 5 })
    const b = dia('2026-11-02', { creado: 9 })
    expect(ordenar([b, a], col('fecha'), true)).toEqual([a, b])
    expect(ordenar([a, b], col('fecha'), false)).toEqual([b, a])
  })

  it('los gastos, con los quintales y la factura si alguno los tiene', () => {
    const gastos = [
      { id: 1, loteId: 1, categoria: 'alimento', monto: 35100, cantidadQq: 20, fase: 'crecimiento', fecha: '2026-11-10', creado: 1 },
      { id: 2, loteId: 2, categoria: 'medicina', monto: 2006, fecha: '2026-12-02', descripcion: 'Vitaminas', factura: { ncf: 'B0100004521' }, creado: 2 },
    ] as Gasto[]
    const cg = columnasGastos(gastos, { ...ctx, conCiclo: true })
    expect(cg.map((c) => c.titulo)).toEqual(['Fecha', 'Ciclo', 'Categoría', 'Descripción', 'Quintales', 'Monto', 'Factura'])
    const g = (id: string) => cg.find((c) => c.id === id)!
    expect(celda(gastos[0], g('descripcion'))).toBe('Crecimiento')
    expect(celda(gastos[1], g('ciclo'))).toBe('Pollada de diciembre')
    expect(totalDe(gastos, g('monto'))).toBe('RD$37,106')
    expect(columnasGastos([gastos[1]], ctx).map((c) => c.id)).toEqual(['fecha', 'categoria', 'descripcion', 'monto', 'factura'])
  })

  it('las ventas: el precio de todas juntas es lo que entró entre las libras', () => {
    const ventas = [
      { id: 1, loteId: 1, tipo: 'aves', cantidad: 300, pesoLb: 1500, precioLb: 55, monto: 82500, fecha: '2026-12-01', creado: 1 },
      { id: 2, loteId: 1, tipo: 'aves', cantidad: 200, pesoLb: 1000, monto: 60000, credito: true, cobros: [{ fecha: '2026-12-02', monto: 20000 }], fecha: '2026-12-02', creado: 2 },
      { id: 3, loteId: 1, tipo: 'otros', cantidad: 1, monto: 3000, descripcion: 'Gallinaza', fecha: '2026-12-03', creado: 3 },
    ] as Ingreso[]
    const cv = columnasVentas(ventas, ctx)
    const v = (id: string) => cv.find((c) => c.id === id)!
    expect(cv.map((c) => c.titulo)).toEqual(['Fecha', 'Qué', 'Comprador', 'Aves', 'Libras', 'Precio por lb', 'Monto', 'Por cobrar'])
    expect(celda(ventas[1], v('precio'))).toBe('RD$60.00')
    expect(celda(ventas[2], v('tipo'))).toBe('Gallinaza')
    expect(celda(ventas[2], v('aves'))).toBe('')
    expect(totalDe(ventas, v('aves'))).toBe('500')
    expect(totalDe(ventas, v('precio'))).toBe('RD$57.00')
    expect(totalDe(ventas, v('cobrar'))).toBe('RD$40,000')
  })

  it('de otro año, la fecha lo dice', () => {
    expect(fechaTabla('2026-03-09', '2026-12-04')).toBe('9 mar')
    expect(fechaTabla('2025-12-30', '2026-01-02')).toBe('30 dic 2025')
  })
})
