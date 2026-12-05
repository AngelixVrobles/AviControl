import { describe, expect, it } from 'vitest'
import {
  ESQUEMA_FACTURA,
  alimentosConocidos,
  avisosFiscales,
  avisosLectura,
  avisosQr,
  buscarDuplicada,
  cambioDePrecio,
  cicloPara,
  ciclosPosibles,
  detalleAlimento,
  instruccionesFactura,
  lbEnElNombre,
  limpiarLectura,
  precioAnterior,
  quintalesDe,
  repartir,
  revisarFactura,
  tolerancia,
  type LecturaFactura,
  type LineaLeida,
  type LoteParaFactura,
} from './factura'
import { fecha as fechaCorta, money } from './format'
import type { QrDgii } from './rd'
import { gasto } from '../test/fixtures'

// El 20 de noviembre: un ciclo va por el día 24 y el otro recibió los pollitos hace dos días.
const HOY = '2026-11-20'
const viejo: LoteParaFactura = {
  id: 1,
  nombre: 'Pollada de octubre',
  fechaInicio: '2026-10-27',
  estado: 'activo',
  costoInicial: 38000,
}
const nuevo: LoteParaFactura = {
  id: 2,
  nombre: 'Pollada de noviembre',
  fechaInicio: '2026-11-18',
  estado: 'activo',
  costoInicial: 0,
}
const LOTES = [viejo, nuevo]

const linea = (o: Partial<LineaLeida>): LineaLeida => ({
  unidad: '',
  descripcion: '',
  tachada: false,
  categoria: 'otros',
  conItbis: false,
  dudosa: false,
  ...o,
})

const lectura = (o: Partial<LecturaFactura>): LecturaFactura => ({
  esFactura: true,
  documento: 'factura',
  proveedor: 'Agropecuaria del Cibao',
  lineas: [],
  ...o,
})

const lineaApi = (o: Record<string, unknown>) => ({
  cantidad: '',
  unidad: '',
  descripcion: '',
  precio: '',
  importe: '',
  tachada: false,
  categoria: 'otros',
  tipo_alimento: '',
  libras_por_unidad: '',
  lleva_itbis: false,
  dudosa: false,
  ...o,
})

describe('lo que se le pide a la API', () => {
  it('el esquema pide todos sus campos y ninguno más', () => {
    const { properties, required, additionalProperties } = ESQUEMA_FACTURA
    expect([...required].sort()).toEqual(Object.keys(properties).sort())
    expect(additionalProperties).toBe(false)
    const renglon = properties.lineas.items
    expect([...renglon.required].sort()).toEqual(Object.keys(renglon.properties).sort())
    expect(renglon.additionalProperties).toBe(false)
  })

  it('con varias páginas lo dice, y pasa los alimentos que ya se compraron', () => {
    const t = instruccionesFactura({ paginas: 2, alimentos: ['MEGA BROILER CRECIMIENTO'] })
    expect(t).toContain('son las páginas de la misma factura')
    expect(t).toContain('["MEGA BROILER CRECIMIENTO"]')
    const una = instruccionesFactura({ paginas: 1, alimentos: [] })
    expect(una).toContain('La imagen adjunta es una foto de la factura')
    expect(una).not.toContain('ya ha comprado')
  })
})

describe('limpiarLectura', () => {
  it('convierte los textos de la API en números, fechas y categorías', () => {
    const l = limpiarLectura({
      es_factura: true,
      documento: 'factura',
      proveedor: '  Agropecuaria   del Cibao, S.R.L. ',
      rnc_proveedor: '1-01-01234-1',
      ncf: 'B01-0000-4521',
      ncf_vence: '31/12/2027',
      fecha: '2026-11-19',
      numero: 'F-20931',
      condicion_pago: 'credito',
      moneda: 'DOP',
      subtotal: '46,725.00',
      descuento: '',
      itbis: '306.00',
      otros_cargos: '',
      total: 'RD$47,031.00',
      total_corregido: '',
      lineas: [
        lineaApi({
          cantidad: '5',
          unidad: 'sacos',
          descripcion: 'PREINICIO POLLO 100 LBS',
          precio: '1,985.00',
          categoria: 'alimento',
        }),
        lineaApi({
          cantidad: '20',
          unidad: 'sacos',
          descripcion: 'MEGA BROILER',
          precio: '1755.00',
          importe: '35100.00',
          categoria: 'alimento',
          tipo_alimento: 'crecimiento',
          libras_por_unidad: '0',
          dudosa: true,
        }),
        lineaApi({
          descripcion: 'ENROFLOXACINA',
          importe: '1700',
          categoria: 'antibiotico',
          tipo_alimento: 'engorde',
          lleva_itbis: true,
        }),
        lineaApi({}),
      ],
      dudas: '',
    })
    expect(l).toMatchObject({
      esFactura: true,
      documento: 'factura',
      proveedor: 'Agropecuaria del Cibao, S.R.L.',
      rnc: '101012341',
      ncf: 'B0100004521',
      ncfVence: '2027-12-31',
      fecha: '2026-11-19',
      numero: 'F-20931',
      condicion: 'credito',
      moneda: 'DOP',
      subtotal: 46725,
      itbis: 306,
      total: 47031,
    })
    expect(l.descuento).toBeUndefined()
    expect(l.totalCorregido).toBeUndefined()
    expect(l.dudas).toBeUndefined()
    // El renglón vacío no pasa.
    expect(l.lineas).toHaveLength(3)
    // Sin importe, sale de la cantidad por el precio; sin tipo, lo dice el nombre.
    expect(l.lineas[0]).toMatchObject({ cantidad: 5, precio: 1985, importe: 9925, fase: 'preinicio' })
    expect(l.lineas[1]).toMatchObject({ fase: 'crecimiento', dudosa: true })
    expect(l.lineas[1].lbPorUnidad).toBeUndefined()
    // Una categoría inventada es «otros», y solo el alimento lleva tipo.
    expect(l.lineas[2]).toMatchObject({ categoria: 'otros', conItbis: true })
    expect(l.lineas[2].fase).toBeUndefined()
  })

  it('lo que no tiene forma no pasa', () => {
    const l = limpiarLectura({
      es_factura: false,
      documento: 'pagare',
      rnc_proveedor: '12345',
      ncf: '',
      fecha: '31/02/2026',
      total: 'mucho',
      subtotal: '99999999999',
      moneda: 'EUR',
      condicion_pago: 'a plazos',
      lineas: 'nada',
    })
    expect(l).toMatchObject({ esFactura: false, documento: 'factura', proveedor: '', lineas: [] })
    for (const k of ['rnc', 'ncf', 'fecha', 'total', 'subtotal', 'moneda', 'condicion'] as const)
      expect(l[k]).toBeUndefined()
  })

  it('si la respuesta no es un objeto, queda vacía', () => {
    expect(limpiarLectura(null)).toMatchObject({ esFactura: true, documento: 'factura', proveedor: '', lineas: [] })
  })
})

describe('los quintales', () => {
  it('el peso del saco, si el nombre lo dice', () => {
    expect(lbEnElNombre('PREINICIO POLLO 100 LBS')).toBe(100)
    expect(lbEnElNombre('Iniciador 45,5 libras')).toBe(45.5)
    expect(lbEnElNombre('Iniciador saco 50 kg')).toBeCloseTo(110.23, 2)
    expect(lbEnElNombre('MEGA BROILER CRECIMIENTO')).toBeUndefined()
    expect(lbEnElNombre('Maíz 5000 lb')).toBeUndefined()
  })

  it('en quintales, libras, kilos o toneladas se convierte', () => {
    const q = (cantidad: number, unidad: string) => quintalesDe({ cantidad, unidad, descripcion: '' })
    expect(q(20, 'QQ')).toEqual({ qq: 20, supuesto: false })
    expect(q(20, 'Quintales')).toEqual({ qq: 20, supuesto: false })
    expect(q(500, 'lbs')).toEqual({ qq: 5, supuesto: false })
    expect(q(1000, 'kg')).toEqual({ qq: 22.046, supuesto: false })
    expect(q(1, 'ton')).toEqual({ qq: 22.046, supuesto: false })
  })

  it('por sacos, con lo que pesa el saco; si no lo dice, se suponen de 100 lb', () => {
    expect(quintalesDe({ cantidad: 20, unidad: 'sacos', descripcion: '', lbPorUnidad: 110.23 })).toEqual({
      qq: 22.046,
      supuesto: false,
    })
    expect(quintalesDe({ cantidad: 4, unidad: 'sacos', descripcion: 'Iniciador 50 lb' })).toEqual({
      qq: 2,
      supuesto: false,
    })
    expect(quintalesDe({ cantidad: 20, unidad: 'sacos', descripcion: 'MEGA BROILER CRECIMIENTO' })).toEqual({
      qq: 20,
      supuesto: true,
    })
  })

  it('sin cantidad no hay quintales', () => {
    expect(quintalesDe({ unidad: 'qq', descripcion: '' })).toEqual({ supuesto: false })
  })
})

describe('el ciclo de cada cosa', () => {
  it('los ciclos de la fecha: en curso, o cerrados después; no el de un socio', () => {
    const cerrado: LoteParaFactura = {
      id: 3,
      nombre: 'Pollada de septiembre',
      fechaInicio: '2026-09-01',
      fechaCierre: '2026-10-20',
      estado: 'cerrado',
      costoInicial: 30000,
    }
    const compartido: LoteParaFactura = {
      ...nuevo,
      id: 4,
      compartido: { de: 'Amado', exportado: '2026-11-18', origen: 'x' },
    }
    expect(ciclosPosibles([viejo, nuevo, cerrado, compartido], HOY)).toEqual([viejo, nuevo])
    expect(ciclosPosibles([cerrado], '2026-10-15')).toEqual([cerrado])
  })

  it('el alimento se compra hasta una semana antes de que lleguen los pollitos', () => {
    const en7 = { ...nuevo, fechaInicio: '2026-11-27' }
    const en8 = { ...nuevo, fechaInicio: '2026-11-28' }
    expect(ciclosPosibles([en7], HOY)).toEqual([en7])
    expect(ciclosPosibles([en8], HOY)).toEqual([])
  })

  it('el alimento va al ciclo que en esa fecha da ese tipo', () => {
    expect(cicloPara({ categoria: 'alimento', fase: 'preinicio' }, HOY, LOTES)).toEqual({
      loteId: 2,
      motivo: 'Es pre-inicio: Pollada de noviembre va por el día 2',
    })
    expect(cicloPara({ categoria: 'alimento', fase: 'crecimiento' }, HOY, LOTES)).toEqual({
      loteId: 1,
      motivo: 'Es crecimiento: Pollada de octubre va por el día 24',
    })
  })

  it('si ningún ciclo está por usar ese tipo, lo dice', () => {
    expect(cicloPara({ categoria: 'alimento', fase: 'engorde' }, HOY, LOTES)).toEqual({
      loteId: 1,
      motivo: 'Es engorde y Pollada de octubre va por el día 24: ¿es para otro ciclo?',
      dudoso: true,
    })
  })

  it('el pre-inicio de un ciclo que todavía no recibe los pollitos', () => {
    const proximo = { ...nuevo, id: 5, nombre: 'Pollada de diciembre', fechaInicio: '2026-11-25' }
    expect(cicloPara({ categoria: 'alimento', fase: 'preinicio' }, HOY, [viejo, proximo])).toEqual({
      loteId: 5,
      motivo: `Es pre-inicio: Pollada de diciembre recibe los pollitos el ${fechaCorta('2026-11-25')}`,
    })
  })

  it('entre dos ciclos que dan lo mismo, el de donde se leyó; si no, el más viejo', () => {
    const a = { ...viejo, id: 10, nombre: 'A', fechaInicio: '2026-11-08' }
    const b = { ...viejo, id: 11, nombre: 'B', fechaInicio: '2026-11-05' }
    const iniciador = { categoria: 'alimento' as const, fase: 'iniciador' as const }
    expect(cicloPara(iniciador, HOY, [a, b], { desde: 10 }).loteId).toBe(10)
    expect(cicloPara(iniciador, HOY, [a, b], { desde: 11 }).loteId).toBe(11)
    expect(cicloPara(iniciador, HOY, [a, b]).loteId).toBe(11)
  })

  it('los pollitos y la cama van al ciclo que empieza', () => {
    expect(cicloPara({ categoria: 'aves' }, HOY, LOTES, { desde: 1 })).toEqual({
      loteId: 2,
      motivo: `Pollada de noviembre recibió los pollitos el ${fechaCorta('2026-11-18')}`,
    })
    expect(cicloPara({ categoria: 'cama' }, HOY, LOTES, { desde: 1 })).toEqual({
      loteId: 2,
      motivo: 'La cama se pone al empezar: Pollada de noviembre va por el día 2',
    })
  })

  it('lo demás, al ciclo de donde se leyó o al del alimento de la factura', () => {
    expect(cicloPara({ categoria: 'medicina' }, HOY, LOTES, { desde: 1 })).toEqual({ loteId: 1 })
    expect(cicloPara({ categoria: 'medicina' }, HOY, LOTES, { principal: 2 })).toEqual({
      loteId: 2,
      motivo: 'Va con el alimento de esta factura',
    })
    // Sin pistas, se propone uno y se pide escoger.
    expect(cicloPara({ categoria: 'medicina' }, HOY, LOTES)).toEqual({
      loteId: 2,
      motivo: 'Elige el ciclo de esta compra',
      dudoso: true,
    })
    // Con un solo ciclo no hay nada que explicar.
    expect(cicloPara({ categoria: 'medicina' }, HOY, [viejo])).toEqual({ loteId: 1, dudoso: false })
  })

  it('si la fecha no cae en ningún ciclo, se queda el de donde se leyó y se avisa', () => {
    expect(cicloPara({ categoria: 'medicina' }, '2026-01-10', LOTES, { desde: 1 })).toEqual({
      loteId: 1,
      motivo: 'La fecha no cae en Pollada de octubre',
      dudoso: true,
    })
    expect(cicloPara({ categoria: 'medicina' }, '2026-01-10', LOTES)).toEqual({})
  })
})

describe('repartir', () => {
  it('según el peso de cada monto, y la suma cuadra exacta', () => {
    expect(repartir([100, 200], 30)).toEqual([110, 220])
    expect(repartir([1000, 3000], -400)).toEqual([900, 2700])
    expect(repartir([1, 1, 1], 1)).toEqual([1.34, 1.33, 1.33])
  })

  it('con otros pesos, o en partes iguales si no pesan', () => {
    expect(repartir([100, 200], 30, [0, 200])).toEqual([100, 230])
    expect(repartir([100, 200], 30, [0, 0])).toEqual([115, 215])
  })

  it('sin nada que repartir, los mismos montos', () => {
    expect(repartir([100, 200], 0)).toEqual([100, 200])
    expect(repartir([], 30)).toEqual([])
  })

  it('la tolerancia: centavos, o el 1 % en lo grande', () => {
    expect(tolerancia(100)).toBe(2)
    expect(tolerancia(47031)).toBeCloseTo(470.31)
  })
})

describe('revisarFactura', () => {
  const compra = lectura({
    fecha: '2026-11-19',
    ncf: 'B0100004521',
    rnc: '101012341',
    itbis: 306,
    total: 47031,
    lineas: [
      linea({
        cantidad: 5,
        unidad: 'sacos',
        descripcion: 'PREINICIO POLLO 100 LBS',
        importe: 9925,
        categoria: 'alimento',
        fase: 'preinicio',
      }),
      linea({
        cantidad: 20,
        unidad: 'sacos',
        descripcion: 'MEGA BROILER CRECIMIENTO',
        importe: 35100,
        categoria: 'alimento',
        fase: 'crecimiento',
      }),
      linea({ descripcion: 'ENROFLOXACINA 10%', importe: 1700, categoria: 'medicina', conItbis: true }),
      linea({ descripcion: 'VITAMINAS', importe: 450, categoria: 'vitamina', tachada: true }),
    ],
  })

  it('cada alimento a su ciclo, el ITBIS a lo que lo lleva y lo tachado fuera', () => {
    const r = revisarFactura(compra, { lotes: LOTES, desde: 1, hoy: HOY })
    expect(r).toMatchObject({
      fecha: '2026-11-19',
      fechaSupuesta: false,
      total: 47031,
      sumaLineas: 46725,
      itbis: 306,
      descuento: 0,
      otros: 0,
      sinExplicar: 0,
      signo: 1,
    })
    expect(r.propuestas).toHaveLength(3)
    expect(r.propuestas[0]).toMatchObject({
      clave: 'l0',
      incluir: true,
      categoria: 'alimento',
      monto: 9925,
      cantidadQq: 5,
      fase: 'preinicio',
      loteId: 2,
      motivoLote: 'Es pre-inicio: Pollada de noviembre va por el día 1',
      lineas: [0],
    })
    expect(r.propuestas[0].qqSupuesto).toBeUndefined()
    expect(r.propuestas[1]).toMatchObject({ monto: 35100, cantidadQq: 20, qqSupuesto: true, loteId: 1 })
    expect(r.propuestas[2]).toMatchObject({ categoria: 'medicina', monto: 2006, loteId: 1, lineas: [2] })
    // Lo que se guarda suma lo que se pagó.
    expect(r.propuestas.reduce((a, p) => a + p.monto, 0)).toBe(47031)
  })

  it('el descuento se resta de cada cosa y el flete va aparte, con el ciclo del alimento', () => {
    const r = revisarFactura(
      lectura({
        fecha: '2026-11-19',
        descuento: 400,
        otrosCargos: 500,
        total: 4100,
        lineas: [
          linea({ descripcion: 'INICIADOR', cantidad: 1, unidad: 'qq', importe: 1000, categoria: 'alimento', fase: 'iniciador' }),
          linea({ descripcion: 'CASCARILLA', importe: 3000, categoria: 'cama' }),
        ],
      }),
      { lotes: LOTES, hoy: HOY },
    )
    expect(r).toMatchObject({ descuento: 400, otros: 500, sinExplicar: 0 })
    expect(r.propuestas.map((p) => [p.categoria, p.monto, p.loteId])).toEqual([
      ['alimento', 900, 1],
      ['cama', 2700, 2],
      ['transporte', 500, 1],
    ])
    expect(r.propuestas[2]).toMatchObject({ clave: 'flete', motivoLote: 'Va con el alimento de esta factura' })
  })

  it('si el flete ya es un renglón, no se cuenta dos veces', () => {
    const r = revisarFactura(
      lectura({
        total: 1500,
        otrosCargos: 500,
        lineas: [
          linea({ descripcion: 'ENGORDE', importe: 1000, categoria: 'alimento', fase: 'engorde' }),
          linea({ descripcion: 'FLETE', importe: 500, categoria: 'transporte' }),
        ],
      }),
      { lotes: LOTES, desde: 1, hoy: HOY },
    )
    expect(r.otros).toBe(0)
    expect(r.sinExplicar).toBe(0)
    expect(r.propuestas.map((p) => p.clave)).toEqual(['l0', 'c1'])
  })

  it('lo que va en la misma categoría y el mismo ciclo se junta', () => {
    const r = revisarFactura(
      lectura({
        total: 2600,
        lineas: [
          linea({ descripcion: 'ENROFLOXACINA', importe: 1700, categoria: 'medicina' }),
          linea({ descripcion: 'NEWCASTLE', importe: 900, categoria: 'vacuna', dudosa: true }),
        ],
      }),
      { lotes: LOTES, desde: 1, hoy: HOY },
    )
    expect(r.propuestas).toHaveLength(1)
    expect(r.propuestas[0]).toMatchObject({
      categoria: 'medicina',
      descripcion: 'ENROFLOXACINA, NEWCASTLE',
      monto: 2600,
      lineas: [0, 1],
      dudosa: true,
      loteId: 1,
    })
  })

  it('los centavos que faltan se reparten; lo grande queda a la vista', () => {
    const renglones = [
      linea({ descripcion: 'ENGORDE', importe: 1000, categoria: 'alimento', fase: 'engorde' }),
      linea({ descripcion: 'ENROFLOXACINA', importe: 2000, categoria: 'medicina' }),
    ]
    const poco = revisarFactura(lectura({ total: 3001, lineas: renglones }), { lotes: LOTES, desde: 1, hoy: HOY })
    expect(poco.sinExplicar).toBe(0)
    expect(poco.propuestas.map((p) => p.monto)).toEqual([1000.33, 2000.67])
    const mucho = revisarFactura(lectura({ total: 8000, lineas: renglones }), { lotes: LOTES, desde: 1, hoy: HOY })
    expect(mucho.sinExplicar).toBe(5000)
    expect(mucho.propuestas.map((p) => p.monto)).toEqual([1000, 2000])
  })

  it('una nota de crédito va en negativo, por el documento o por su NCF', () => {
    const devolucion = [linea({ descripcion: 'CRECIMIENTO', importe: 1755, categoria: 'alimento', fase: 'crecimiento' })]
    const r = revisarFactura(lectura({ documento: 'nota_credito', total: 1755, lineas: devolucion }), {
      lotes: LOTES,
      hoy: HOY,
    })
    expect(r.signo).toBe(-1)
    expect(r.total).toBe(1755)
    expect(r.propuestas[0].monto).toBe(1755)
    expect(revisarFactura(lectura({ ncf: 'B0400000012', lineas: devolucion }), { lotes: LOTES, hoy: HOY }).signo).toBe(-1)
  })

  it('los pollitos de un ciclo que ya tiene su costo no se cuentan dos veces', () => {
    const pollitos = lectura({
      total: 30400,
      lineas: [linea({ descripcion: '800 POLLITOS COBB', importe: 30400, categoria: 'pollitos' })],
    })
    const sinCosto = revisarFactura(pollitos, { lotes: LOTES, desde: 1, hoy: HOY })
    expect(sinCosto.propuestas[0]).toMatchObject({ categoria: 'aves', loteId: 2, incluir: true })
    expect(sinCosto.propuestas[0].nota).toBeUndefined()

    const conCosto = revisarFactura(pollitos, {
      lotes: [viejo, { ...nuevo, costoInicial: 30400 }],
      desde: 1,
      hoy: HOY,
    })
    expect(conCosto.propuestas[0]).toMatchObject({
      incluir: false,
      nota: `Pollada de noviembre ya tiene el costo de sus pollitos (${money(30400)})`,
    })
  })

  it('sin fecha, o con una de después de hoy, se pone la de hoy', () => {
    const sinFecha = revisarFactura(lectura({ total: 100 }), { lotes: LOTES, hoy: HOY })
    expect(sinFecha).toMatchObject({ fecha: HOY, fechaSupuesta: true })
    const futura = revisarFactura(lectura({ fecha: '2026-11-25', total: 100 }), { lotes: LOTES, hoy: HOY })
    expect(futura).toMatchObject({ fecha: HOY, fechaSupuesta: true })
  })

  it('sin renglones que se lean, un solo gasto por el total', () => {
    const r = revisarFactura(lectura({ proveedor: 'Ferretería Ochoa', total: 2500 }), {
      lotes: LOTES,
      desde: 1,
      hoy: HOY,
    })
    expect(r.propuestas).toEqual([
      expect.objectContaining({
        clave: 'total',
        categoria: 'otros',
        descripcion: 'Ferretería Ochoa',
        monto: 2500,
        loteId: 1,
        dudosa: true,
      }),
    ])
  })
})

describe('la factura que ya se anotó', () => {
  const meta = {
    id: 'f1',
    ncf: 'B0100004521',
    rnc: '101012341',
    proveedor: 'Agropecuaria del Cibao, S.R.L.',
    total: 47031,
  }
  const gastos = [
    gasto({ id: 1, loteId: 1, categoria: 'alimento', monto: 35100, fecha: '2026-11-19', factura: meta }),
    gasto({ id: 2, loteId: 2, categoria: 'alimento', monto: 9925, fecha: '2026-11-19', factura: meta }),
    gasto({ id: 3, loteId: 1, categoria: 'medicina', monto: 800, fecha: '2026-11-19' }),
  ]

  it('se encuentra por su NCF y su RNC', () => {
    expect(buscarDuplicada({ ncf: 'B0100004521', rnc: '101012341', fecha: HOY, total: 47031 }, gastos)).toEqual({
      fecha: '2026-11-19',
      lotes: [1, 2],
      monto: 45025,
    })
    // Sin el RNC en una de las dos, basta el NCF.
    expect(buscarDuplicada({ ncf: 'B0100004521', fecha: HOY, total: 1 }, gastos)).toBeDefined()
    // El mismo NCF de otro proveedor es otra factura.
    expect(buscarDuplicada({ ncf: 'B0100004521', rnc: '131246796', fecha: HOY, total: 47031 }, gastos)).toBeUndefined()
  })

  it('la misma factura que se está revisando no cuenta', () => {
    expect(buscarDuplicada({ ncf: 'B0100004521', fecha: HOY, total: 47031 }, gastos, 'f1')).toBeUndefined()
  })

  it('sin NCF, por el proveedor, la fecha y el total', () => {
    const ochoa = [
      gasto({
        id: 4,
        loteId: 1,
        monto: 2500,
        fecha: '2026-11-19',
        factura: { id: 'f2', proveedor: 'Ferretería Ochoa SRL', total: 2500 },
      }),
    ]
    const c = { proveedor: 'FERRETERIA OCHOA', fecha: '2026-11-19', total: 2500.5 }
    expect(buscarDuplicada(c, ochoa)).toMatchObject({ lotes: [1], monto: 2500 })
    expect(buscarDuplicada({ ...c, fecha: HOY }, ochoa)).toBeUndefined()
    expect(buscarDuplicada({ ...c, total: 2600 }, ochoa)).toBeUndefined()
  })
})

describe('el precio del quintal', () => {
  const alimento = (o: Parameters<typeof gasto>[0]) => gasto({ categoria: 'alimento', cantidadQq: 20, ...o })
  const gastos = [
    alimento({ id: 1, fase: 'crecimiento', monto: 35100, fecha: '2026-11-01', creado: 1 }),
    // Sin tipo, lo dice el nombre.
    alimento({ id: 2, descripcion: 'MEGA BROILER CRECIMIENTO', monto: 37000, fecha: '2026-11-10', creado: 2 }),
    alimento({ id: 3, fase: 'crecimiento', monto: 40000, fecha: '2026-11-15', traspaso: { loteId: 2 } }),
    alimento({ id: 4, fase: 'crecimiento', monto: 36000, fecha: '2026-11-19', factura: { id: 'f9' } }),
    alimento({ id: 5, fase: 'crecimiento', monto: 39000, fecha: '2026-11-25' }),
    alimento({ id: 6, fase: 'iniciador', monto: 38000, fecha: '2026-11-18' }),
  ]

  it('el de la última compra de ese tipo, antes de la factura', () => {
    expect(precioAnterior('crecimiento', HOY, gastos, 'f9')).toEqual({ precioQq: 1850, fecha: '2026-11-10' })
    expect(precioAnterior('crecimiento', HOY, gastos)).toEqual({ precioQq: 1800, fecha: '2026-11-19' })
    expect(precioAnterior('preinicio', HOY, gastos)).toBeUndefined()
    expect(precioAnterior(undefined, HOY, gastos)).toBeUndefined()
  })

  it('dice cuánto subió o bajó; menos del 1 % no', () => {
    const antes = { precioQq: 1850, fecha: '2026-11-10' }
    expect(cambioDePrecio(1925, antes)).toBe(
      `Subió ${money(75)} desde el ${fechaCorta('2026-11-10')} (${money(1850)})`,
    )
    expect(cambioDePrecio(1750, antes)).toBe(
      `Bajó ${money(100)} desde el ${fechaCorta('2026-11-10')} (${money(1850)})`,
    )
    expect(cambioDePrecio(1860, antes)).toBeUndefined()
    expect(cambioDePrecio(1925, undefined)).toBeUndefined()
    expect(cambioDePrecio(0, antes)).toBeUndefined()
  })

  it('los quintales y el precio, como se dicen', () => {
    expect(detalleAlimento({ cantidadQq: 20, monto: 35100 })).toBe(`20 qq · ${money(1755)} el quintal`)
    expect(detalleAlimento({ cantidadQq: 100, monto: 5000 })).toBe(`100 qq · ${money(50, { decimales: 2 })} el quintal`)
    expect(detalleAlimento({ monto: 100 })).toBeUndefined()
    expect(detalleAlimento({ cantidadQq: 0, monto: 100 })).toBeUndefined()
  })

  it('los alimentos que ya se compraron, el más reciente primero y sin repetir', () => {
    const lista = [
      gasto({ categoria: 'alimento', descripcion: 'MEGA BROILER CRECIMIENTO', fecha: '2026-11-10' }),
      gasto({ categoria: 'alimento', descripcion: 'Mega Broiler Crecimiento ', fecha: '2026-11-15' }),
      gasto({ categoria: 'alimento', descripcion: 'PREINICIO POLLO', fecha: '2026-11-01' }),
      gasto({ categoria: 'medicina', descripcion: 'ENROFLOXACINA', fecha: '2026-11-16' }),
      gasto({ categoria: 'alimento', descripcion: 'INICIADOR', fecha: '2026-11-17', traspaso: { loteId: 2 } }),
      gasto({ categoria: 'alimento', fecha: '2026-11-18' }),
    ]
    expect(alimentosConocidos(lista)).toEqual(['Mega Broiler Crecimiento', 'PREINICIO POLLO'])
    expect(alimentosConocidos(lista, 1)).toEqual(['Mega Broiler Crecimiento'])
  })
})

describe('los avisos', () => {
  const qr: QrDgii = {
    url: 'https://ecf.dgii.gov.do/ecf/ConsultaTimbre',
    rncEmisor: '101012341',
    rncComprador: '',
    encf: 'E310000000012',
    fecha: '2026-11-19',
    monto: 47031,
  }
  const claves = (a: { clave: string }[]) => a.map((x) => x.clave)

  it('el QR de la DGII cuadra, o dice lo que no', () => {
    expect(avisosQr(undefined, { total: 1 })).toEqual([])
    expect(avisosQr(qr, { ncf: 'E310000000012', total: 47031.8, rnc: '101012341' })).toEqual([
      expect.objectContaining({ clave: 'qr', nivel: 'bien' }),
    ])
    const mal = avisosQr(qr, { ncf: 'E310000000013', total: 47000, rnc: '131246796' })
    expect(claves(mal)).toEqual(['qr-ncf', 'qr-monto', 'qr-rnc'])
    expect(mal.every((a) => a.nivel === 'ojo')).toBe(true)
  })

  it('lo fiscal: el NCF, su vencimiento y el RNC', () => {
    const fecha = '2026-11-19'
    expect(avisosFiscales({ ncf: 'B0100004521', ncfVence: '2027-12-31', rnc: '101012341', fecha })).toEqual([])
    expect(avisosFiscales({ ncf: 'B01000045', fecha })).toEqual([expect.objectContaining({ clave: 'ncf', nivel: 'ojo' })])
    expect(avisosFiscales({ ncf: 'B0200001234', fecha })).toEqual([expect.objectContaining({ clave: 'ncf', nivel: 'info' })])
    expect(claves(avisosFiscales({ ncf: 'B0100004521', ncfVence: '2026-10-31', fecha }))).toEqual(['vence'])
    expect(claves(avisosFiscales({ rnc: '101012342', fecha }))).toEqual(['rnc'])
    // La cédula no tiene dígito que revisar.
    expect(avisosFiscales({ rnc: '00112345678', fecha })).toEqual([])
  })

  const avisos = (l: LecturaFactura) => avisosLectura(l, revisarFactura(l, { lotes: LOTES, desde: 1, hoy: HOY }))
  const conFecha = (o: Partial<LecturaFactura>) =>
    lectura({ fecha: '2026-11-19', total: 1000, lineas: [linea({ descripcion: 'ENGORDE', importe: 1000 })], ...o })

  it('una factura que cuadra no tiene nada que decir', () => {
    expect(avisos(conFecha({}))).toEqual([])
  })

  it('lo que no es una compra', () => {
    expect(avisos(conFecha({ esFactura: false }))[0]).toMatchObject({ clave: 'documento', nivel: 'ojo' })
    expect(avisos(conFecha({ documento: 'cotizacion' }))[0]).toMatchObject({
      nivel: 'ojo',
      texto: 'Es una cotización: todavía no es una compra.',
    })
    expect(avisos(conFecha({ documento: 'conduce' }))[0]).toMatchObject({ clave: 'documento', nivel: 'info' })
    expect(claves(avisos(conFecha({ documento: 'nota_credito' })))).toEqual(['credito'])
    expect(claves(avisos(conFecha({ moneda: 'USD' })))).toEqual(['moneda'])
  })

  it('la fecha que se puso', () => {
    expect(avisos(conFecha({ fecha: undefined }))[0].texto).toBe('No se leyó la fecha: puse la de hoy.')
    expect(avisos(conFecha({ fecha: '2026-12-01' }))[0].texto).toBe(
      'La fecha que se leyó es de después de hoy: puse la de hoy.',
    )
  })

  it('lo tachado y el total corregido a mano', () => {
    const l = conFecha({
      total: 1600,
      totalCorregido: 1000,
      lineas: [
        linea({ descripcion: 'ENGORDE', importe: 1000 }),
        linea({ descripcion: 'VITAMINAS', importe: 450, tachada: true }),
        linea({ descripcion: 'CAL', importe: 150, tachada: true }),
      ],
    })
    expect(avisos(l)).toEqual([
      {
        clave: 'tachadas',
        nivel: 'info',
        texto: `2 renglones tachados no se cuentan; se usa el total corregido a mano (${money(1000, { decimales: 2 })}).`,
      },
    ])
  })

  it('si suma o no con el total', () => {
    const d = (n: number) => money(n, { decimales: 2 })
    expect(avisos(conFecha({ total: 5000 }))).toEqual([
      {
        clave: 'suma',
        nivel: 'ojo',
        texto: `Los renglones suman ${d(1000)} y el total es ${d(5000)}: revisa los montos.`,
      },
    ])
    expect(avisos(conFecha({ itbis: 180, descuento: 100, total: 1080 }))).toEqual([
      {
        clave: 'suma',
        nivel: 'bien',
        texto: `Cuadra con el total; el ITBIS (${d(180)}) va repartido en lo que lo lleva; el descuento (${d(100)}) se resta de cada cosa.`,
      },
    ])
  })

  it('las dudas de la lectura', () => {
    expect(avisos(conFecha({ dudas: 'el total está borroso.' }))).toEqual([
      { clave: 'dudas', nivel: 'ojo', texto: 'Al leerla: el total está borroso.' },
    ])
  })
})

describe('una factura de verdad: la de un agroveterinario', () => {
  // Una factura de consumo electrónica a contado, impresa en matricial, con la
  // fecha como «30-Nov-2026». El pre-inicio por unidad, sin decir lo que pesa
  // el saco, y las medicinas de una pollada que empieza.
  const leida = limpiarLectura({
    es_factura: true,
    documento: 'factura',
    proveedor: 'AGROVETERINARIA LA FE SRL',
    rnc_proveedor: '131234569',
    ncf: 'E320000015238',
    ncf_vence: '',
    fecha: '30-Nov-2026',
    numero: '176020',
    condicion_pago: 'contado',
    moneda: 'DOP',
    subtotal: '9,332.00',
    descuento: '',
    itbis: '0.00',
    otros_cargos: '0.00',
    total: '9,332.00',
    total_corregido: '',
    lineas: [
      lineaApi({
        cantidad: '3.00',
        unidad: 'Und',
        descripcion: 'ALIMENTO PREINICIO POLLO',
        precio: '2,015.00',
        importe: '6,045.00',
        categoria: 'alimento',
        tipo_alimento: 'preinicio',
      }),
      lineaApi({
        cantidad: '4.00',
        unidad: 'UNI',
        descripcion: 'NEOTETRAFUR PLUS',
        precio: '166.00',
        importe: '664.00',
        categoria: 'medicina',
      }),
      lineaApi({
        cantidad: '4.00',
        unidad: 'Und',
        descripcion: 'NEOCIN SOBRES',
        precio: '186.00',
        importe: '744.00',
        categoria: 'medicina',
      }),
      lineaApi({
        cantidad: '2.00',
        unidad: 'SOB',
        descripcion: 'AMINOVITAL PLUS (500GR)',
        precio: '635.00',
        importe: '1,270.00',
        categoria: 'vitamina',
      }),
      lineaApi({
        cantidad: '1.00',
        unidad: 'SOB',
        descripcion: 'SANUVIT PLUS 227 GRAMOS',
        precio: '112.00',
        importe: '112.00',
        categoria: 'vitamina',
      }),
      lineaApi({
        cantidad: '1.00',
        unidad: 'Und',
        descripcion: 'RAN ELECTROLITE 1  LITRO',
        precio: '497.00',
        importe: '497.00',
        categoria: 'vitamina',
      }),
    ],
    dudas: '',
  })
  // El 30 de noviembre una pollada va por el día 33 y la otra recibió los pollitos el 28.
  const lotes: LoteParaFactura[] = [
    { id: 1, nombre: 'Pollada de octubre', fechaInicio: '2026-10-28', estado: 'activo', costoInicial: 38000 },
    { id: 2, nombre: 'Pollada de noviembre', fechaInicio: '2026-11-28', estado: 'activo', costoInicial: 41000 },
  ]
  const r = revisarFactura(leida, { lotes, hoy: '2026-12-05' })

  it('se lee entera: la fecha con el mes en letras y los montos con coma', () => {
    expect(leida).toMatchObject({
      proveedor: 'AGROVETERINARIA LA FE SRL',
      rnc: '131234569',
      ncf: 'E320000015238',
      fecha: '2026-11-30',
      numero: '176020',
      condicion: 'contado',
      moneda: 'DOP',
      subtotal: 9332,
      itbis: 0,
      otrosCargos: 0,
      total: 9332,
    })
    expect(leida.ncfVence).toBeUndefined()
    expect(leida.lineas).toHaveLength(6)
    expect(leida.lineas[0]).toMatchObject({ cantidad: 3, unidad: 'Und', precio: 2015, importe: 6045, fase: 'preinicio' })
    expect(leida.lineas[5].descripcion).toBe('RAN ELECTROLITE 1 LITRO')
  })

  it('el pre-inicio a la pollada que empieza y las medicinas juntas, con él', () => {
    expect(r).toMatchObject({ fecha: '2026-11-30', fechaSupuesta: false, total: 9332, sumaLineas: 9332, sinExplicar: 0 })
    expect(r.propuestas).toHaveLength(2)
    expect(r.propuestas[0]).toMatchObject({
      categoria: 'alimento',
      monto: 6045,
      // Tres sacos sin peso: se suponen de 100 lb, a RD$2,015 el quintal.
      cantidadQq: 3,
      qqSupuesto: true,
      fase: 'preinicio',
      loteId: 2,
      motivoLote: 'Es pre-inicio: Pollada de noviembre va por el día 2',
      lineas: [0],
    })
    expect(detalleAlimento(r.propuestas[0])).toBe(`3 qq · ${money(2015)} el quintal`)
    expect(r.propuestas[1]).toMatchObject({
      categoria: 'medicina',
      monto: 3287,
      descripcion: 'NEOTETRAFUR PLUS, NEOCIN SOBRES, AMINOVITAL PLUS (500GR), SANUVIT PLUS 227 GRAMOS, RAN ELECTROLITE 1 LITRO',
      loteId: 2,
      motivoLote: 'Va con el alimento de esta factura',
      lineas: [1, 2, 3, 4, 5],
    })
    expect(r.propuestas.every((p) => p.incluir && !p.loteDudoso)).toBe(true)
  })

  it('solo dice que es de consumo', () => {
    expect(avisosLectura(leida, r)).toEqual([])
    expect(avisosFiscales({ ...leida, fecha: r.fecha })).toEqual([
      { clave: 'ncf', nivel: 'info', texto: 'Es una factura de consumo: no sirve para el crédito fiscal.' },
    ])
    // Su QR, si se deja leer, cuadra con lo leído.
    const qr: QrDgii = {
      url: 'https://fc.dgii.gov.do/eCF/ConsultaTimbreFC',
      rncEmisor: '131234569',
      rncComprador: '',
      encf: 'E320000015238',
      fecha: '',
      monto: 9332,
    }
    expect(avisosQr(qr, { ncf: leida.ncf, total: r.total, rnc: leida.rnc })).toEqual([
      expect.objectContaining({ clave: 'qr', nivel: 'bien' }),
    ])
  })
})
