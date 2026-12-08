import { describe, expect, it } from 'vitest'
import type { Aplicacion } from '../db/schema'
import { gasto, hace, ingreso, lote, registro } from '../test/fixtures'
import { computeMetrics } from './metrics'
import type { Proyeccion } from './proyeccion'
import { sumarDias } from './format'
import { armarAgenda, cuandoEs, type CicloDeAgenda, type EntradaAgenda } from './agenda'

const HOY = hace(0)

/** Un ciclo en su día `dia`, con un registro por día hasta ayer. */
function ciclo(dia: number, patch: Partial<CicloDeAgenda> = {}, idLote = 1): CicloDeAgenda {
  const l = lote({ id: idLote, nombre: idLote === 1 ? 'Pollada 12' : `Pollada ${idLote}`, fechaInicio: hace(dia), cantidadInicial: 1000 })
  const registros = Array.from({ length: dia - 1 }, (_, i) =>
    registro(i + 1, { id: idLote * 1000 + i, loteId: idLote, fecha: sumarDias(l.fechaInicio, i + 1), mortalidad: 1 }),
  )
  const c: CicloDeAgenda = {
    lote: l,
    registros,
    gastos: [],
    pesajes: [],
    aplicaciones: [],
    metrics: computeMetrics(l, registros, [], []),
    proyeccion: null,
    alertas: [],
    ...patch,
  }
  return { ...c, metrics: patch.metrics ?? computeMetrics(c.lote, c.registros, c.gastos, []) }
}

function entrada(patch: Partial<EntradaAgenda> = {}): EntradaAgenda {
  return {
    hoy: HOY,
    zona: 'America/Santo_Domingo',
    granja: 'Granja Los Robles',
    plan: [
      { nombre: 'Newcastle', dia: 7 },
      { nombre: 'Gumboro', dia: 14 },
    ],
    ciclos: [],
    ingresos: [],
    lotes: [],
    ...patch,
  }
}

const aplicacion = (p: Partial<Aplicacion>): Aplicacion => ({
  id: 1,
  loteId: 1,
  fecha: HOY,
  nombre: 'Newcastle',
  tipo: 'vacuna',
  creado: 0,
  ...p,
})

describe('cuándo es, dicho como se dice', () => {
  it('hoy, mañana, el día de la semana, y con el número si es más lejos', () => {
    // El 8 de diciembre de 2026 es martes.
    expect(cuandoEs('2026-12-08', '2026-12-08')).toBe('hoy')
    expect(cuandoEs('2026-12-09', '2026-12-08')).toBe('mañana')
    expect(cuandoEs('2026-12-10', '2026-12-08')).toBe('el jueves')
    expect(cuandoEs('2026-12-14', '2026-12-08')).toBe('el lunes')
    expect(cuandoEs('2026-12-17', '2026-12-08')).toBe('el jueves 17')
  })
})

describe('la agenda de la granja', () => {
  it('la vacuna que falta, con su aviso de la víspera, del día y del día después', () => {
    const c = ciclo(10, { aplicaciones: [aplicacion({ fecha: hace(3) })] })
    const a = armarAgenda(entrada({ ciclos: [c], lotes: [c.lote] }))
    const vacunas = a.eventos.filter((e) => e.id.startsWith('vacuna-'))
    // Newcastle ya se puso: solo queda Gumboro, el día 14.
    expect(vacunas).toHaveLength(1)
    const g = vacunas[0]
    expect(g).toMatchObject({ id: 'vacuna-1-gumboro-14', fecha: hace(-4), titulo: 'Gumboro · Pollada 12' })
    expect(g.avisos).toEqual({
      [hace(-3)]: 'Mañana toca Gumboro',
      [hace(-4)]: 'Hoy toca Gumboro',
      [hace(-5)]: 'Ayer tocaba Gumboro: si ya se puso, márcala en Sanidad',
    })
  })

  it('con dos ciclos, el aviso dice de cuál', () => {
    const a = armarAgenda(entrada({ ciclos: [ciclo(13), ciclo(5, {}, 2)] }))
    const avisos = a.eventos.flatMap((e) => Object.values(e.avisos ?? {}))
    expect(avisos).toContain('Mañana toca Gumboro en «Pollada 12»')
    expect(avisos).toContain('Mañana toca Newcastle en «Pollada 2»')
  })

  it('sin compras de alimento, los cambios por la edad', () => {
    const c = ciclo(24)
    const a = armarAgenda(entrada({ ciclos: [c] }))
    const cambio = a.eventos.find((e) => e.id === 'fase-1-crecimiento')
    expect(cambio).toMatchObject({ fecha: hace(-1), titulo: 'Cambio a crecimiento · Pollada 12' })
    expect(cambio?.avisos).toEqual({ [HOY]: 'Mañana cambia a alimento crecimiento', [hace(-1)]: 'Hoy cambia a alimento crecimiento' })
  })

  it('con las compras, cuándo se acaba el que se está dando y qué comprar', () => {
    const base = ciclo(30)
    const registros = base.registros.map((r, i) => ({ ...r, alimentoLb: 60 + i * 9 }))
    // Se compró justo hasta el crecimiento: el engorde todavía no.
    const gastos = [
      gasto({ id: 1, categoria: 'alimento', fase: 'preinicio', cantidadQq: 4, monto: 8000, fecha: hace(30) }),
      gasto({ id: 2, categoria: 'alimento', fase: 'iniciador', cantidadQq: 25, monto: 50000, fecha: hace(20) }),
      gasto({ id: 3, categoria: 'alimento', fase: 'crecimiento', cantidadQq: 34, monto: 68000, fecha: hace(6) }),
    ]
    const c = ciclo(30, { registros, gastos })
    const a = armarAgenda(entrada({ ciclos: [c] }))
    const ev = a.eventos.find((e) => e.id === 'alimento-1-crecimiento')
    expect(ev?.titulo).toBe('Se acaba el crecimiento · Pollada 12')
    expect(ev?.detalle).toBe('Lo que sigue es engorde, y todavía no se ha comprado.')
    const avisos = Object.values(ev?.avisos ?? {})
    expect(avisos.length).toBeGreaterThan(0)
    for (const t of avisos) expect(t).toMatch(/^El crecimiento se acaba (hoy|mañana|el \w+): compra engorde$/)
  })

  it('la venta calculada, con el aviso de quitar el medicado y el de ir avisando al comprador', () => {
    const p = { listo: false, fechaEstimada: hace(-12), avesAlVender: 960, pesoVentaLb: 5.5 } as Proyeccion
    const a = armarAgenda(entrada({ ciclos: [ciclo(30, { proyeccion: p })] }))
    expect(a.eventos.find((e) => e.id === 'venta-1')).toMatchObject({
      fecha: hace(-12),
      titulo: 'Venta calculada · Pollada 12',
      detalle: 'Unas 960 aves a 5.5 lb. La fecha se mueve sola con los pesajes y lo que anotas.',
    })
    expect(a.eventos.find((e) => e.id === 'medicado-1')).toMatchObject({
      fecha: hace(-7),
      avisos: { [hace(-7)]: 'Faltan 5 días para la venta: retira el alimento medicado' },
    })
  })

  it('el retiro de una medicina: desde cuándo se puede vender', () => {
    const med = aplicacion({ nombre: 'Enrofloxacina', tipo: 'medicina', fecha: hace(2), diasTratamiento: 3, retiroDias: 7 })
    const a = armarAgenda(entrada({ ciclos: [ciclo(30, { aplicaciones: [med] })] }))
    expect(a.eventos.find((e) => e.id === 'retiro-1-enrofloxacina')).toMatchObject({
      fecha: hace(-7),
      avisos: { [hace(-7)]: 'Desde hoy se puede vender: se cumplió el retiro de Enrofloxacina' },
    })
  })

  it('pesar cada semana desde el último pesaje', () => {
    const c = ciclo(20, { pesajes: [{ id: 1, loteId: 1, fecha: hace(6), pesos: [2, 2.1], creado: 0 }] })
    const a = armarAgenda(entrada({ ciclos: [c] }))
    const ev = a.eventos.find((e) => e.id === 'pesar-1')
    expect(ev?.fecha).toBe(hace(-1))
    expect(Object.values(ev?.avisos ?? {})[0]).toMatch(/^Hoy toca pesar unas \d+ aves$/)
  })

  it('lo que se debe: a los 15 días de la venta, y después cada 15', () => {
    const l = lote({ estado: 'cerrado' })
    const venta = ingreso({ id: 7, comprador: 'Juan Pérez', credito: true, monto: 15000, fecha: hace(20) })
    const pagada = ingreso({ id: 8, comprador: 'Ana', credito: true, monto: 5000, cobros: [{ fecha: hace(1), monto: 5000 }], fecha: hace(20) })
    const a = armarAgenda(entrada({ ingresos: [venta, pagada], lotes: [l] }))
    const cobros = a.eventos.filter((e) => e.id.startsWith('cobro-'))
    expect(cobros).toHaveLength(1)
    expect(cobros[0]).toMatchObject({ fecha: hace(5), titulo: 'Cobrar a Juan Pérez: RD$15,000' })
    // Los 15 días ya pasaron: quedan los que vienen.
    expect(cobros[0].avisos).toEqual({
      [hace(-10)]: 'Juan Pérez lleva 30 días debiendo RD$15,000',
      [hace(-25)]: 'Juan Pérez lleva 45 días debiendo RD$15,000',
      [hace(-40)]: 'Juan Pérez lleva 60 días debiendo RD$15,000',
    })
  })

  it('lo urgente lleva una clave que no cambia mientras sea lo mismo', () => {
    const base = ciclo(20)
    const registros = base.registros.map((r) => ({ ...r, aguaL: 400 }))
    const c = ciclo(20, {
      registros,
      alertas: [
        { nivel: 'bad', urgente: 'agua', texto: 'El agua bajó 35% de golpe: revisa bebederos y aves hoy mismo' },
        { nivel: 'warn', texto: 'Hace 8 días que no pesas: sin peso no hay proyección' },
      ],
    })
    const a = armarAgenda(entrada({ ciclos: [c] }))
    expect(a.urgentes).toEqual([
      {
        clave: `agua-1-${hace(1)}`,
        texto: 'El agua bajó 35% de golpe: revisa bebederos y aves hoy mismo',
        url: '/lotes/1',
      },
    ])
  })

  it('el aviso de la tarde mira solo los ciclos de la granja con aves; la revisión, si se pidió', () => {
    const activo = ciclo(20, { instrucciones: '<ciclo>…</ciclo>' })
    const socio = ciclo(20, {}, 2)
    socio.lote.compartido = { de: 'Pedro', recibido: 0 } as never
    const nuevo = ciclo(2, { instrucciones: '<ciclo>…</ciclo>' }, 3)
    const sinRevisar = armarAgenda(entrada({ ciclos: [activo, socio, nuevo], correo: 'granja@example.com' }))
    expect(sinRevisar.ciclos.map((c) => c.id)).toEqual([1, 3])
    expect(sinRevisar.correo).toBe('granja@example.com')
    expect(sinRevisar.revisiones).toBeUndefined()

    const a = armarAgenda(entrada({ ciclos: [activo, nuevo], revisar: true, esquemaRevision: { type: 'object' } }))
    // Con un día anotado no hay qué revisar.
    expect(a.revisiones).toEqual([{ loteId: 1, nombre: 'Pollada 12', dia: 20, instrucciones: '<ciclo>…</ciclo>' }])
    expect(a.esquemaRevision).toEqual({ type: 'object' })
  })

  it('lo de hace más de una semana sale, y lo de dentro de dos meses todavía no entra', () => {
    const a = armarAgenda(entrada({ ciclos: [ciclo(30)] }))
    for (const e of a.eventos) {
      expect(e.fecha >= hace(7)).toBe(true)
      expect(e.fecha <= hace(-60)).toBe(true)
      for (const d of Object.keys(e.avisos ?? {})) expect(d >= HOY).toBe(true)
    }
  })
})
