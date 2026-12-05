import type { CategoriaGasto, Gasto, Lote } from '../db/schema'
import { faseDeNombre, nombreFase } from './alimentos'
import { fecha as fechaCorta, money, numCorto } from './format'
import { FASES_ALIMENTO, KG_POR_LB, LB_POR_QUINTAL, type FaseId } from './standards'
import { claveNombre, dmyAIso, esFechaIso, infoNcf, infoRnc, leerMonto, normNcf, normRnc, type QrDgii } from './rd'

// Leer una factura con una foto. Antes cada compra se pasaba a mano: el
// alimento con su nombre, su tipo y sus quintales, y el monto. Ahora la foto va
// a la API de Claude con estas instrucciones y vuelve con los renglones; aquí
// se limpian, se cuentan los quintales, se reparte el ITBIS y se elige a qué
// ciclo va cada cosa. Nada se guarda hasta que el productor lo revisa.

// ---------------------------------------------------------------------------
// Lo que se le pide a la API

/** Lo que puede ser cada renglón, más fino que las categorías de gastos para que la lectura acierte. */
export const CATEGORIAS_LEIDAS = [
  'alimento',
  'pollitos',
  'medicina',
  'vacuna',
  'vitamina',
  'desinfectante',
  'cama',
  'gas',
  'electricidad',
  'combustible',
  'transporte',
  'equipo',
  'empaque',
  'mano_obra',
  'otros',
] as const

export type CategoriaLeida = (typeof CATEGORIAS_LEIDAS)[number]

const A_CATEGORIA: Record<CategoriaLeida, CategoriaGasto> = {
  alimento: 'alimento',
  pollitos: 'aves',
  medicina: 'medicina',
  vacuna: 'medicina',
  vitamina: 'medicina',
  desinfectante: 'medicina',
  cama: 'cama',
  gas: 'energia',
  electricidad: 'energia',
  combustible: 'energia',
  transporte: 'transporte',
  equipo: 'equipo',
  empaque: 'arreglo',
  mano_obra: 'mano_obra',
  otros: 'otros',
}

const FASES_ID = FASES_ALIMENTO.map((f) => f.id)
const DOCUMENTOS = ['factura', 'conduce', 'recibo', 'cotizacion', 'nota_credito', 'otro'] as const
export type Documento = (typeof DOCUMENTOS)[number]

const TEXTO = { type: 'string' } as const

const LINEA = {
  type: 'object',
  properties: {
    cantidad: TEXTO,
    unidad: TEXTO,
    descripcion: TEXTO,
    precio: TEXTO,
    importe: TEXTO,
    tachada: { type: 'boolean' },
    categoria: { type: 'string', enum: [...CATEGORIAS_LEIDAS] },
    tipo_alimento: { type: 'string', enum: [...FASES_ID, ''] },
    libras_por_unidad: TEXTO,
    lleva_itbis: { type: 'boolean' },
    dudosa: { type: 'boolean' },
  },
  required: [
    'cantidad',
    'unidad',
    'descripcion',
    'precio',
    'importe',
    'tachada',
    'categoria',
    'tipo_alimento',
    'libras_por_unidad',
    'lleva_itbis',
    'dudosa',
  ],
  additionalProperties: false,
} as const

const CAMPOS = [
  'es_factura',
  'documento',
  'proveedor',
  'rnc_proveedor',
  'ncf',
  'ncf_vence',
  'fecha',
  'numero',
  'condicion_pago',
  'moneda',
  'subtotal',
  'descuento',
  'itbis',
  'otros_cargos',
  'total',
  'total_corregido',
  'lineas',
  'dudas',
] as const

/** El JSON que devuelve la lectura. Los montos van como texto, como en Facturas: «» si no se leen. */
export const ESQUEMA_FACTURA = {
  type: 'object' as const,
  properties: {
    es_factura: { type: 'boolean' },
    documento: { type: 'string', enum: [...DOCUMENTOS] },
    proveedor: TEXTO,
    rnc_proveedor: TEXTO,
    ncf: TEXTO,
    ncf_vence: TEXTO,
    fecha: TEXTO,
    numero: TEXTO,
    condicion_pago: { type: 'string', enum: ['contado', 'credito', ''] },
    moneda: { type: 'string', enum: ['DOP', 'USD', ''] },
    subtotal: TEXTO,
    descuento: TEXTO,
    itbis: TEXTO,
    otros_cargos: TEXTO,
    total: TEXTO,
    total_corregido: TEXTO,
    lineas: { type: 'array', items: LINEA },
    dudas: TEXTO,
  },
  required: [...CAMPOS],
  additionalProperties: false,
}

/**
 * Las instrucciones de la lectura. Los nombres de los alimentos que la granja
 * ya compró van para que el mismo saco se llame igual en todas las compras:
 * con el nombre, la app sabe qué alimento se da cada día.
 */
export function instruccionesFactura({ paginas, alimentos }: { paginas: number; alimentos: string[] }): string {
  return [
    'Lee esta factura de República Dominicana. Es una compra de una granja de pollos de engorde: alimento, pollitos, medicinas, cama, gas, equipo y cosas así. Saca sus datos para anotarlos como gastos de la granja.',
    paginas > 1
      ? 'Las imágenes adjuntas son las páginas de la misma factura, en orden.'
      : 'La imagen adjunta es una foto de la factura (o del conduce, recibo o nota de compra).',
    alimentos.length
      ? `Alimentos que la granja ya ha comprado: ${JSON.stringify(alimentos.slice(0, 20))}. Si un renglón es uno de estos mismos productos aunque esté escrito distinto, en la descripción escribe el nombre exactamente como está en esta lista.`
      : '',
    'Llena cada campo así (usa "" si el dato no aparece):',
    '- proveedor: nombre o razón social de quien vende y cobra la factura.',
    '- rnc_proveedor: RNC (9 dígitos) o cédula (11 dígitos) del proveedor, solo números.',
    '- ncf: el NCF (B y 10 dígitos, ej. B0100004521) o e-NCF (E y 12 dígitos, ej. E310000000123), sin espacios ni guiones. Si está impreso con ceros delante (ej. 00000000B0100003467), devuelve solo B0100003467.',
    '- ncf_vence: la fecha de vencimiento del NCF ("Válida hasta" o "Vencimiento"), en AAAA-MM-DD.',
    '- fecha: la fecha de la factura en AAAA-MM-DD (en la factura suele estar como DD/MM/AAAA, o con el mes en letras, como 30-Nov-2026). Es la de la factura, no la de la firma digital ni la de vencimiento.',
    '- numero: el número de la factura del proveedor (no el NCF), si tiene.',
    '- condicion_pago: "contado" si dice contado o efectivo; "credito" si dice crédito o a tantos días; "" si no lo dice.',
    '- moneda: "DOP" si está en pesos (RD$), "USD" si está en dólares (US$).',
    '- subtotal, descuento, itbis, otros_cargos y total: solo el número con punto decimal (ej. 38850.00). otros_cargos es el flete, el envío u otro cargo que no esté en los renglones. total es el total impreso al pie (Total, Total RD$, Total a pagar). No uses "Balance" ni "Saldo": ese es lo que el cliente debe en su cuenta, no el total de esta factura.',
    '- total_corregido: si el total se corrigió a mano (tachado y escrito otro), el total nuevo escrito a mano, solo el número; si no, "".',
    '- lineas: cada renglón de lo que se compró, en el orden en que aparece:',
    '  - cantidad: solo el número (ej. "20").',
    '  - unidad: como está escrita (ej. "sacos", "qq", "lb", "kg", "frasco", "galón", "unidad"); "" si no dice.',
    '  - descripcion: el producto tal como está escrito.',
    '  - precio: el precio de cada unidad; importe: el total del renglón. Solo el número con punto decimal; "" si no se lee.',
    '  - tachada: true si el renglón está tachado a mano, con una raya encima, porque se devolvió o se cambió. Un renglón solo subrayado, marcado con un cotejo o con una nota al lado no está tachado.',
    '  - categoria: "alimento" para el alimento de los pollos (pre-inicio, iniciador, crecimiento, engorde, concentrado, maíz); "pollitos" para los pollitos de un día; "medicina" para antibióticos y otros medicamentos; "vacuna" para vacunas; "vitamina" para vitaminas, electrolitos y minerales; "desinfectante" para cal, yodo, creolina, cloro y otros desinfectantes; "cama" para cascarilla de arroz, viruta o aserrín; "gas" para el gas propano de las criadoras; "electricidad" para la luz; "combustible" para gasoil o gasolina; "transporte" para el flete o el acarreo; "equipo" para bebederos, comederos, criadoras, lonas, cortinas, bombillos y herramientas; "empaque" para fundas, bandejas y hielo del pollo que se vende arreglado; "mano_obra" para trabajo de personas; "otros" para lo demás.',
    '  - tipo_alimento: solo si es alimento de pollos: "preinicio" (pre-inicio, pre-starter), "iniciador" (inicio, iniciador, starter), "crecimiento" (crecimiento, desarrollo, grower) o "engorde" (engorde, finalizador, finisher), según lo que diga el nombre; "" si no lo dice o no es alimento.',
    '  - libras_por_unidad: lo que pesa cada saco o unidad, en libras, si la factura lo dice (ej. "100" para un saco de 100 lb o de un quintal; "110.23" para uno de 50 kg); "" si no lo dice.',
    '  - lleva_itbis: true si la factura marca que ese renglón paga ITBIS (por ejemplo una G de gravado o su ITBIS en una columna); si no, false.',
    '  - dudosa: true si la cantidad, la descripción o el importe de ese renglón no se leen bien.',
    '- es_factura: false solo si la imagen claramente no es una factura, un conduce, un recibo ni una nota de compra.',
    '- documento: "factura"; "conduce" si es una nota de entrega o despacho; "recibo"; "cotizacion" si es una cotización o un presupuesto (todavía no es una compra); "nota_credito" si es una nota de crédito o devolución (NCF B04 o E34); u "otro".',
    '- dudas: en pocas palabras, lo que no se pudo leer bien (ej. "el total está borroso"); "" si todo se lee bien.',
  ]
    .filter(Boolean)
    .join('\n')
}

// ---------------------------------------------------------------------------
// Lo que vuelve, limpio

export interface LineaLeida {
  cantidad?: number
  unidad: string
  descripcion: string
  precio?: number
  importe?: number
  tachada: boolean
  categoria: CategoriaLeida
  /** El tipo de alimento: el que leyó la API o, si no lo dijo, el que dice el nombre. */
  fase?: FaseId
  lbPorUnidad?: number
  conItbis: boolean
  dudosa: boolean
}

export interface LecturaFactura {
  esFactura: boolean
  documento: Documento
  proveedor: string
  rnc?: string
  ncf?: string
  ncfVence?: string
  fecha?: string
  numero?: string
  condicion?: 'contado' | 'credito'
  moneda?: 'DOP' | 'USD'
  subtotal?: number
  descuento?: number
  itbis?: number
  otrosCargos?: number
  total?: number
  totalCorregido?: number
  lineas: LineaLeida[]
  dudas?: string
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A centavos. */
export const centavos = (n: number) => Math.round(n * 100) / 100

const texto = (v: unknown, max: number) =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : typeof v === 'number' ? String(v) : ''

function cifra(v: unknown, max = 1e10): number | undefined {
  const x = leerMonto(texto(v, 40))
  return x != null && Math.abs(x) < max ? centavos(x) : undefined
}

function dia(v: unknown): string | undefined {
  const t = texto(v, 40)
  // «2026-11-30», aunque traiga la hora pegada; si no, «30/11/2026» o «30-Nov-2026».
  const iso = /^\d{4}-\d{2}-\d{2}(?!\d)/.exec(t)?.[0] ?? dmyAIso(t)
  return esFechaIso(iso) ? iso : undefined
}

const deLista = <T extends string>(lista: readonly T[], v: unknown): T | undefined =>
  lista.includes(v as T) ? (v as T) : undefined

/**
 * Lo que devolvió la API, revisado campo por campo: un monto que no es número,
 * una fecha que no existe o una categoría inventada no pasan.
 */
export function limpiarLectura(raw: unknown): LecturaFactura {
  const o = esObjeto(raw) ? raw : {}
  const lineas = (Array.isArray(o.lineas) ? o.lineas : [])
    .slice(0, 80)
    .map((x): LineaLeida => {
      const l = esObjeto(x) ? x : {}
      const cantidad = cifra(l.cantidad, 1e7)
      const precio = cifra(l.precio)
      let importe = cifra(l.importe)
      if (importe == null && cantidad != null && precio != null) importe = centavos(cantidad * precio)
      const categoria = deLista(CATEGORIAS_LEIDAS, l.categoria) ?? 'otros'
      const descripcion = texto(l.descripcion, 160)
      const lb = cifra(l.libras_por_unidad, 1e4)
      return {
        cantidad,
        unidad: texto(l.unidad, 20),
        descripcion,
        precio,
        importe,
        tachada: l.tachada === true,
        categoria,
        fase: categoria === 'alimento' ? (deLista(FASES_ID, l.tipo_alimento) ?? faseDeNombre(descripcion)) : undefined,
        lbPorUnidad: lb != null && lb > 0 ? lb : undefined,
        conItbis: l.lleva_itbis === true,
        dudosa: l.dudosa === true,
      }
    })
    .filter((l) => l.descripcion !== '' || l.importe != null)
  const rnc = normRnc(texto(o.rnc_proveedor, 30))
  const ncf = normNcf(texto(o.ncf, 40))
  const condicion = deLista(['contado', 'credito'] as const, o.condicion_pago)
  const moneda = deLista(['DOP', 'USD'] as const, o.moneda)
  return {
    esFactura: o.es_factura !== false,
    documento: deLista(DOCUMENTOS, o.documento) ?? 'factura',
    proveedor: texto(o.proveedor, 120),
    rnc: rnc.length === 9 || rnc.length === 11 ? rnc : undefined,
    ncf: ncf || undefined,
    ncfVence: dia(o.ncf_vence),
    fecha: dia(o.fecha),
    numero: texto(o.numero, 40) || undefined,
    condicion,
    moneda,
    subtotal: cifra(o.subtotal),
    descuento: cifra(o.descuento),
    itbis: cifra(o.itbis),
    otrosCargos: cifra(o.otros_cargos),
    total: cifra(o.total),
    totalCorregido: cifra(o.total_corregido),
    lineas,
    dudas: texto(o.dudas, 200) || undefined,
  }
}

// ---------------------------------------------------------------------------
// Los quintales

const UNIDAD_QQ = /^(qq|q|qq s|qqs|qtl|qtls|quintal|quintales)$/
const UNIDAD_LB = /^(lb|lbs|libra|libras)$/
const UNIDAD_KG = /^(kg|kgs|kilo|kilos|kilogramo|kilogramos)$/
const UNIDAD_TON = /^(t|tm|ton|tons|tonelada|toneladas)$/

/** El peso del saco si el nombre lo dice: «Iniciador 100 LBS», «saco 50 kg». */
export function lbEnElNombre(descripcion: string): number | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(lbs?|libras?|kgs?|kilos?)\b/i.exec(descripcion)
  if (!m) return undefined
  const n = Number(m[1].replace(',', '.'))
  if (!(n > 0) || n > 2000) return undefined
  return /^k/i.test(m[2]) ? n / KG_POR_LB : n
}

/**
 * Los quintales de un renglón de alimento. En quintales, libras, kilos o
 * toneladas se convierte; por sacos, con lo que pesa cada saco si lo dice la
 * factura o el nombre. Si no lo dice, el saco de alimento de pollo de aquí es
 * de 100 lb, un quintal: se supone y se avisa.
 */
export function quintalesDe(l: Pick<LineaLeida, 'cantidad' | 'unidad' | 'descripcion' | 'lbPorUnidad'>): {
  qq?: number
  supuesto: boolean
} {
  if (l.cantidad == null || !(l.cantidad > 0)) return { supuesto: false }
  const u = claveNombre(l.unidad)
  const qq = (lb: number) => Math.round((lb / LB_POR_QUINTAL) * 1000) / 1000
  if (UNIDAD_QQ.test(u)) return { qq: l.cantidad, supuesto: false }
  if (UNIDAD_LB.test(u)) return { qq: qq(l.cantidad), supuesto: false }
  if (UNIDAD_KG.test(u)) return { qq: qq(l.cantidad / KG_POR_LB), supuesto: false }
  if (UNIDAD_TON.test(u)) return { qq: qq((l.cantidad * 1000) / KG_POR_LB), supuesto: false }
  const porUnidad = l.lbPorUnidad ?? lbEnElNombre(l.descripcion)
  if (porUnidad) return { qq: qq(l.cantidad * porUnidad), supuesto: false }
  return { qq: l.cantidad, supuesto: true }
}

// ---------------------------------------------------------------------------
// El ciclo

/** Los días entre dos fechas, con signo: antes de que lleguen los pollitos da negativo. */
const diasCon = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000)

/** El alimento se compra antes de que haga falta: hasta una semana antes de que lleguen los pollitos. */
const DIAS_ANTES = 7

export type LoteParaFactura = Pick<
  Lote,
  'id' | 'nombre' | 'fechaInicio' | 'fechaCierre' | 'estado' | 'costoInicial' | 'socios' | 'compartido' | 'incubadora'
>

/** Los ciclos a los que puede ir una compra de esa fecha: en curso, o cerrados después de ella. */
export function ciclosPosibles(lotes: LoteParaFactura[], fecha: string): LoteParaFactura[] {
  return lotes.filter((l) => {
    if (l.compartido) return false
    if (diasCon(l.fechaInicio, fecha) < -DIAS_ANTES) return false
    return l.estado !== 'cerrado' || (!!l.fechaCierre && fecha <= l.fechaCierre)
  })
}

/**
 * Qué tan lejos está un ciclo de usar un tipo de alimento: 0 si en esa fecha
 * ya lo da o le toca pronto. Se compra hasta una semana antes de necesitarlo,
 * y hay quien cambia de alimento unos días después que el estándar.
 */
function lejania(edad: number, fase: FaseId): number {
  const f = FASES_ALIMENTO.find((x) => x.id === fase)!
  const desde = f.desde - 7
  const hasta = f.hasta + 5
  if (edad < desde) return desde - edad
  if (edad > hasta) return edad - hasta
  return 0
}

export interface Ciclo {
  loteId?: number
  /** Por qué ese ciclo, dicho para el productor. Solo si había de dónde escoger o algo no cuadra. */
  motivo?: string
  /** El ciclo no parece el de esta compra: pre-inicio para un ciclo que va por el día 38. */
  dudoso?: boolean
}

const edadTexto = (l: LoteParaFactura, fecha: string) => {
  const edad = diasCon(l.fechaInicio, fecha)
  return edad < 0
    ? `${l.nombre} recibe los pollitos el ${fechaCorta(l.fechaInicio)}`
    : `${l.nombre} ${l.estado === 'cerrado' ? 'iba' : 'va'} por el día ${edad}`
}

/**
 * A qué ciclo va un renglón. El alimento, al ciclo que en esa fecha da ese tipo
 * o le toca pronto; los pollitos, al que los recibió esos días; la cama, al
 * que está por empezar; lo demás, al ciclo desde el que se leyó la factura o al
 * que se lleva el alimento de la misma factura.
 */
export function cicloPara(
  r: { categoria: CategoriaGasto; fase?: FaseId },
  fecha: string,
  lotes: LoteParaFactura[],
  { desde, principal }: { desde?: number; principal?: number } = {},
): Ciclo {
  const posibles = ciclosPosibles(lotes, fecha)
  const elegido = (id?: number) => posibles.find((l) => l.id === id)
  if (!posibles.length) {
    // Ningún ciclo en esa fecha: se queda el de donde se leyó, y se avisa.
    const l = lotes.find((x) => x.id === desde)
    return l ? { loteId: l.id, motivo: `La fecha no cae en ${l.nombre}`, dudoso: true } : {}
  }
  const varios = posibles.length > 1
  const edad = (l: LoteParaFactura) => diasCon(l.fechaInicio, fecha)

  if (r.categoria === 'alimento' && r.fase) {
    const fase = r.fase
    const orden = [...posibles].sort(
      (a, b) =>
        lejania(edad(a), fase) - lejania(edad(b), fase) ||
        Number(b.id === desde) - Number(a.id === desde) ||
        Number(b.estado !== 'cerrado') - Number(a.estado !== 'cerrado') ||
        edad(b) - edad(a),
    )
    const l = orden[0]
    const lejos = lejania(edad(l), fase)
    if (lejos > 0)
      return {
        loteId: l.id,
        motivo: `Es ${nombreFase(fase).toLowerCase()} y ${edadTexto(l, fecha)}: ¿es para otro ciclo?`,
        dudoso: true,
      }
    return { loteId: l.id, motivo: varios ? `Es ${nombreFase(fase).toLowerCase()}: ${edadTexto(l, fecha)}` : undefined }
  }

  if (r.categoria === 'aves') {
    const l = [...posibles].sort((a, b) => Math.abs(edad(a)) - Math.abs(edad(b)))[0]
    if (Math.abs(edad(l)) <= DIAS_ANTES)
      return { loteId: l.id, motivo: varios ? `${l.nombre} recibió los pollitos el ${fechaCorta(l.fechaInicio)}` : undefined }
  }

  if (r.categoria === 'cama') {
    const l = [...posibles].sort((a, b) => Math.abs(edad(a)) - Math.abs(edad(b)))[0]
    if (edad(l) <= DIAS_ANTES)
      return { loteId: l.id, motivo: varios ? `La cama se pone al empezar: ${edadTexto(l, fecha)}` : undefined }
  }

  const de = elegido(desde)
  if (de) return { loteId: de.id }
  const conAlimento = elegido(principal)
  if (conAlimento) return { loteId: conAlimento.id, motivo: varios ? 'Va con el alimento de esta factura' : undefined }
  const enCurso = posibles.filter((l) => l.estado !== 'cerrado')
  const l = (enCurso.length ? enCurso : posibles).sort((a, b) => edad(a) - edad(b))[0]
  return { loteId: l.id, motivo: varios ? 'Elige el ciclo de esta compra' : undefined, dudoso: varios }
}

// ---------------------------------------------------------------------------
// Lo que se va a guardar

export interface Propuesta {
  clave: string
  incluir: boolean
  categoria: CategoriaGasto
  descripcion: string
  /** Lo que se pagó por esto, con su parte del ITBIS, del descuento y del ajuste. */
  monto: number
  cantidadQq?: number
  /** Los quintales salen de suponer sacos de 100 lb: la factura no dice el peso. */
  qqSupuesto?: boolean
  fase?: FaseId
  loteId?: number
  motivoLote?: string
  loteDudoso?: boolean
  /** Por qué no se incluye de entrada. */
  nota?: string
  /** Los renglones de la factura que junta. */
  lineas: number[]
  dudosa: boolean
}

export interface Revision {
  /** La fecha de la factura, o la de hoy si no se leyó. */
  fecha: string
  fechaSupuesta: boolean
  /** Lo que se pagó: el total corregido a mano, el impreso o la suma. */
  total: number
  /** Lo que suman los renglones que no están tachados. */
  sumaLineas: number
  itbis: number
  descuento: number
  otros: number
  /** Lo que no explican el ITBIS, el descuento ni el flete: algún renglón se leyó mal. */
  sinExplicar: number
  /** Nota de crédito: todo va en negativo. */
  signo: 1 | -1
  propuestas: Propuesta[]
}

/** Lo que se perdona al cuadrar: centavos de redondeo, o el 1 % en facturas grandes. */
export const tolerancia = (total: number) => Math.max(2, Math.abs(total) * 0.01)

/**
 * Reparte `extra` entre los montos según su peso, en centavos, y que la suma
 * cuadre exacta: lo que sobra del redondeo va al más grande.
 */
export function repartir(montos: number[], extra: number, pesos = montos): number[] {
  const base = pesos.reduce((a, x) => a + Math.max(0, x), 0)
  if (!montos.length || extra === 0) return [...montos]
  const partes = montos.map((m, i) =>
    centavos(m + (base > 0 ? (extra * Math.max(0, pesos[i])) / base : extra / montos.length)),
  )
  const falta = centavos(montos.reduce((a, x) => a + x, 0) + extra - partes.reduce((a, x) => a + x, 0))
  if (falta !== 0) {
    const mayor = partes.reduce((k, x, i) => (x > partes[k] ? i : k), 0)
    partes[mayor] = centavos(partes[mayor] + falta)
  }
  return partes
}

const unir = (textos: string[], max = 120) => {
  const vistos = [...new Set(textos.map((t) => t.trim()).filter(Boolean))]
  const t = vistos.join(', ')
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/**
 * De la lectura a los gastos que se proponen. El alimento va renglón por
 * renglón, con su tipo y sus quintales; lo demás se junta por categoría y
 * ciclo: tres medicinas son un gasto de medicina. Los montos llevan su parte
 * del ITBIS y del descuento, y el flete va aparte: así lo guardado suma lo que
 * se pagó.
 */
export function revisarFactura(
  l: LecturaFactura,
  { lotes, desde, hoy }: { lotes: LoteParaFactura[]; desde?: number; hoy: string },
): Revision {
  const fecha = l.fecha && l.fecha <= hoy ? l.fecha : hoy
  const signo: 1 | -1 = l.documento === 'nota_credito' || infoNcf(l.ncf).notaCredito ? -1 : 1
  const vivas = l.lineas.map((x, i) => ({ x, i })).filter(({ x }) => !x.tachada && x.importe != null)
  const importes = vivas.map(({ x }) => Math.abs(x.importe!))
  const sumaLineas = centavos(importes.reduce((a, x) => a + x, 0))

  const itbis = Math.abs(l.itbis ?? 0)
  const descuento = Math.abs(l.descuento ?? 0)
  const yaHayFlete = vivas.some(({ x }) => x.categoria === 'transporte')
  const otros = yaHayFlete ? 0 : Math.abs(l.otrosCargos ?? 0)
  const impreso = l.totalCorregido ?? l.total
  const total = centavos(Math.abs(impreso ?? sumaLineas + itbis - descuento + otros))
  const explicado = centavos(sumaLineas + itbis - descuento + otros)
  const resto = centavos(total - explicado)
  // Lo que falta por centavos se reparte; lo grande se deja a la vista.
  const ajuste = Math.abs(resto) <= tolerancia(total) ? resto : 0
  const sinExplicar = ajuste === 0 ? resto : 0

  // El ITBIS va a los renglones que lo llevan; si la factura no lo marca, a todos.
  const conItbis = vivas.map(({ x }) => x.conItbis)
  const pesosItbis = conItbis.some(Boolean) ? importes.map((m, k) => (conItbis[k] ? m : 0)) : importes
  let montos = repartir(importes, itbis, pesosItbis)
  montos = repartir(montos, -descuento, importes)
  montos = repartir(montos, ajuste, importes)

  // El alimento de esta factura dice a qué ciclo va lo demás.
  const borrador = vivas.map(({ x, i }, k) => {
    const categoria = A_CATEGORIA[x.categoria]
    return { x, i, k, categoria, monto: montos[k] }
  })
  const porCiclo = new Map<number, number>()
  for (const b of borrador) {
    if (b.categoria !== 'alimento') continue
    const c = cicloPara({ categoria: 'alimento', fase: b.x.fase }, fecha, lotes, { desde })
    if (c.loteId != null) porCiclo.set(c.loteId, (porCiclo.get(c.loteId) ?? 0) + b.monto)
  }
  const principal = [...porCiclo.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]

  const propuestas: Propuesta[] = []
  const juntas = new Map<string, Propuesta>()
  for (const b of borrador) {
    const ciclo = cicloPara({ categoria: b.categoria, fase: b.x.fase }, fecha, lotes, { desde, principal })
    const base = {
      categoria: b.categoria,
      loteId: ciclo.loteId,
      motivoLote: ciclo.motivo,
      loteDudoso: ciclo.dudoso,
      dudosa: b.x.dudosa,
    }
    if (b.categoria === 'alimento') {
      const { qq, supuesto } = quintalesDe(b.x)
      propuestas.push({
        ...base,
        clave: `l${b.i}`,
        incluir: b.monto !== 0,
        descripcion: b.x.descripcion || 'Alimento',
        monto: b.monto,
        cantidadQq: qq,
        qqSupuesto: supuesto || undefined,
        fase: b.x.fase,
        lineas: [b.i],
        nota: b.monto === 0 ? 'Sin monto' : undefined,
      })
      continue
    }
    if (b.categoria === 'aves') {
      const lote = lotes.find((x) => x.id === ciclo.loteId)
      // Si el ciclo ya tiene el costo de sus pollitos, esta factura casi
      // seguro es esa misma compra: contarla otra vez duplica el costo.
      const yaTiene = !!lote && lote.costoInicial > 0 && signo > 0
      propuestas.push({
        ...base,
        clave: `l${b.i}`,
        incluir: b.monto !== 0 && !yaTiene,
        descripcion: b.x.descripcion || 'Pollitos',
        monto: b.monto,
        lineas: [b.i],
        nota: yaTiene ? `${lote.nombre} ya tiene el costo de sus pollitos (${money(lote.costoInicial)})` : undefined,
      })
      continue
    }
    const clave = `${b.categoria}|${ciclo.loteId ?? ''}`
    const ya = juntas.get(clave)
    if (ya) {
      ya.monto = centavos(ya.monto + b.monto)
      ya.lineas.push(b.i)
      ya.dudosa ||= b.x.dudosa
      ya.descripcion = unir(ya.lineas.map((i) => l.lineas[i].descripcion))
      ya.incluir = ya.monto !== 0
      continue
    }
    const p: Propuesta = {
      ...base,
      clave: `c${b.i}`,
      incluir: b.monto !== 0,
      descripcion: unir([b.x.descripcion]),
      monto: b.monto,
      lineas: [b.i],
    }
    juntas.set(clave, p)
    propuestas.push(p)
  }

  if (otros > 0) {
    const ciclo = cicloPara({ categoria: 'transporte' }, fecha, lotes, { desde, principal })
    propuestas.push({
      clave: 'flete',
      incluir: true,
      categoria: 'transporte',
      descripcion: 'Flete',
      monto: otros,
      loteId: ciclo.loteId,
      motivoLote: ciclo.motivo,
      loteDudoso: ciclo.dudoso,
      lineas: [],
      dudosa: false,
    })
  }

  // Una factura sin renglones legibles: un solo gasto por el total.
  if (!propuestas.length && total > 0) {
    const ciclo = cicloPara({ categoria: 'otros' }, fecha, lotes, { desde })
    propuestas.push({
      clave: 'total',
      incluir: true,
      categoria: 'otros',
      descripcion: unir([l.proveedor || 'Compra']),
      monto: total,
      loteId: ciclo.loteId,
      motivoLote: ciclo.motivo,
      loteDudoso: ciclo.dudoso,
      lineas: [],
      dudosa: true,
    })
  }

  return {
    fecha,
    fechaSupuesta: fecha !== l.fecha,
    total,
    sumaLineas,
    itbis,
    descuento,
    otros,
    sinExplicar,
    signo,
    propuestas,
  }
}

// ---------------------------------------------------------------------------
// Lo que hay que mirar antes de guardar

export interface Aviso {
  clave: string
  /** bien: cuadra; info: para saberlo; ojo: hay que mirarlo. */
  nivel: 'bien' | 'info' | 'ojo'
  texto: string
}

/** Lo ya anotado de una factura: la compra que se repite. */
export interface Duplicada {
  fecha: string
  lotes: number[]
  monto: number
}

/**
 * Si la factura ya se anotó: por su NCF (y su RNC, si los dos lo tienen) o,
 * sin NCF, por el proveedor, la fecha y el total.
 */
export function buscarDuplicada(
  c: { ncf?: string; rnc?: string; proveedor?: string; fecha: string; total: number },
  gastos: Gasto[],
  facturaId?: string,
): Duplicada | undefined {
  const ncf = infoNcf(c.ncf)
  const rnc = normRnc(c.rnc)
  const nombre = claveNombre(c.proveedor)
  const iguales = gastos.filter((g) => {
    const f = g.factura
    if (!f || (facturaId && f.id === facturaId)) return false
    if (ncf.valido && f.ncf) return normNcf(f.ncf) === ncf.valor && (!rnc || !f.rnc || normRnc(f.rnc) === rnc)
    return (
      !!nombre &&
      claveNombre(f.proveedor) === nombre &&
      g.fecha === c.fecha &&
      f.total != null &&
      Math.abs(Math.abs(f.total) - Math.abs(c.total)) <= 1
    )
  })
  if (!iguales.length) return undefined
  return {
    fecha: iguales[0].fecha,
    lotes: [...new Set(iguales.map((g) => g.loteId).filter((x): x is number => x != null))],
    monto: centavos(iguales.reduce((a, g) => a + g.monto, 0)),
  }
}

export interface PrecioAnterior {
  precioQq: number
  fecha: string
}

/** Lo que costó el quintal de ese tipo la última vez que se compró antes de esta factura. */
export function precioAnterior(
  fase: FaseId | undefined,
  fecha: string,
  gastos: Gasto[],
  facturaId?: string,
): PrecioAnterior | undefined {
  if (!fase) return undefined
  const compras = gastos
    .filter(
      (g) =>
        g.categoria === 'alimento' &&
        !g.traspaso &&
        g.monto > 0 &&
        (g.cantidadQq ?? 0) > 0 &&
        g.fecha <= fecha &&
        (g.fase ?? faseDeNombre(g.descripcion)) === fase &&
        !(facturaId && g.factura?.id === facturaId),
    )
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado)
  const g = compras[0]
  return g ? { precioQq: centavos(g.monto / g.cantidadQq!), fecha: g.fecha } : undefined
}

/** Lo que cambió el quintal: «subió RD$75 desde el 3 nov. (RD$1,850)». Menos del 1 % no se dice. */
export function cambioDePrecio(precioQq: number, antes: PrecioAnterior | undefined): string | undefined {
  if (!antes || !(precioQq > 0)) return undefined
  const dif = centavos(precioQq - antes.precioQq)
  if (Math.abs(dif) < antes.precioQq * 0.01) return undefined
  return `${dif > 0 ? 'Subió' : 'Bajó'} ${money(Math.abs(dif))} desde el ${fechaCorta(antes.fecha)} (${money(antes.precioQq)})`
}

/** Lo que dice el código QR de la DGII contra lo que se leyó. */
export function avisosQr(qr: QrDgii | undefined, c: { ncf?: string; total: number; rnc?: string }): Aviso[] {
  if (!qr) return []
  const avisos: Aviso[] = []
  const ncfDistinto = !!c.ncf && normNcf(c.ncf) !== qr.encf
  const montoDistinto = qr.monto != null && Math.abs(qr.monto - c.total) > 1
  const rncDistinto = !!c.rnc && !!qr.rncEmisor && normRnc(c.rnc) !== qr.rncEmisor
  if (ncfDistinto) avisos.push({ clave: 'qr-ncf', nivel: 'ojo', texto: `El código QR dice que el e-NCF es ${qr.encf}.` })
  if (montoDistinto)
    avisos.push({
      clave: 'qr-monto',
      nivel: 'ojo',
      texto: `El código QR de la DGII dice que el total es ${money(qr.monto!, { decimales: 2 })}.`,
    })
  if (rncDistinto) avisos.push({ clave: 'qr-rnc', nivel: 'ojo', texto: `El código QR dice que el RNC del proveedor es ${qr.rncEmisor}.` })
  if (!ncfDistinto && !montoDistinto && !rncDistinto)
    avisos.push({ clave: 'qr', nivel: 'bien', texto: 'El NCF y el total cuadran con el código QR de la DGII.' })
  return avisos
}

/** Lo fiscal: el NCF, su vencimiento y el RNC. */
export function avisosFiscales(c: { ncf?: string; ncfVence?: string; rnc?: string; fecha: string }): Aviso[] {
  const avisos: Aviso[] = []
  if (c.ncf) {
    const n = infoNcf(c.ncf)
    if (!n.valido)
      avisos.push({
        clave: 'ncf',
        nivel: 'ojo',
        texto: `«${c.ncf}» no tiene la forma de un NCF (B y 10 dígitos, o E y 12): revísalo.`,
      })
    else if (n.consumo)
      avisos.push({ clave: 'ncf', nivel: 'info', texto: 'Es una factura de consumo: no sirve para el crédito fiscal.' })
  }
  if (c.ncfVence && c.ncfVence < c.fecha)
    avisos.push({
      clave: 'vence',
      nivel: 'ojo',
      texto: `El NCF venció el ${fechaCorta(c.ncfVence)}, antes de la fecha de la factura: pide que te la cambien.`,
    })
  const r = infoRnc(c.rnc)
  if (r.tipo === 'rnc' && r.verificado === false)
    avisos.push({ clave: 'rnc', nivel: 'ojo', texto: 'El RNC del proveedor no cuadra con su dígito verificador: revísalo.' })
  return avisos
}

/** Lo de la lectura misma: lo que no es una compra, lo tachado y lo que no cuadra. */
export function avisosLectura(l: LecturaFactura, r: Revision): Aviso[] {
  const avisos: Aviso[] = []
  if (!l.esFactura || l.documento === 'otro')
    avisos.push({ clave: 'documento', nivel: 'ojo', texto: 'Esto no parece una factura. Revisa que sea la foto correcta.' })
  if (l.documento === 'cotizacion')
    avisos.push({ clave: 'documento', nivel: 'ojo', texto: 'Es una cotización: todavía no es una compra.' })
  if (l.documento === 'conduce')
    avisos.push({
      clave: 'documento',
      nivel: 'info',
      texto: 'Es un conduce. Si después llega la factura de lo mismo, no la anotes otra vez.',
    })
  if (r.signo < 0)
    avisos.push({
      clave: 'credito',
      nivel: 'info',
      texto: 'Es una nota de crédito: lo devuelto se resta de los gastos y del alimento.',
    })
  if (l.moneda === 'USD')
    avisos.push({ clave: 'moneda', nivel: 'ojo', texto: 'Está en dólares: pon los montos en pesos antes de guardar.' })
  if (r.fechaSupuesta)
    avisos.push({
      clave: 'fecha',
      nivel: 'ojo',
      texto: l.fecha ? 'La fecha que se leyó es de después de hoy: puse la de hoy.' : 'No se leyó la fecha: puse la de hoy.',
    })
  const tachadas = l.lineas.filter((x) => x.tachada).length
  if (tachadas)
    avisos.push({
      clave: 'tachadas',
      nivel: 'info',
      texto: `${tachadas === 1 ? 'Un renglón tachado no se cuenta' : `${tachadas} renglones tachados no se cuentan`}${l.totalCorregido != null ? `; se usa el total corregido a mano (${money(l.totalCorregido, { decimales: 2 })})` : ''}.`,
    })
  if (Math.abs(r.sinExplicar) > 0)
    avisos.push({
      clave: 'suma',
      nivel: 'ojo',
      texto: `Los renglones suman ${money(r.sumaLineas, { decimales: 2 })} y el total es ${money(r.total, { decimales: 2 })}: revisa los montos.`,
    })
  else if (r.itbis > 0 || r.descuento > 0 || r.otros > 0)
    avisos.push({
      clave: 'suma',
      nivel: 'bien',
      texto: `Cuadra con el total${[
        r.itbis > 0 ? `; el ITBIS (${money(r.itbis, { decimales: 2 })}) va repartido en lo que lo lleva` : '',
        r.descuento > 0 ? `; el descuento (${money(r.descuento, { decimales: 2 })}) se resta de cada cosa` : '',
      ].join('')}.`,
    })
  if (l.dudas) avisos.push({ clave: 'dudas', nivel: 'ojo', texto: `Al leerla: ${l.dudas.replace(/\.$/, '')}.` })
  return avisos
}

/** Los quintales y el precio del quintal, como se dice: «20 qq · RD$1,850 el quintal». */
export function detalleAlimento(p: Pick<Propuesta, 'cantidadQq' | 'monto'>): string | undefined {
  if (!p.cantidadQq || !(p.cantidadQq > 0)) return undefined
  const precio = p.monto / p.cantidadQq
  return `${numCorto(p.cantidadQq, 2)} qq · ${money(precio, { decimales: precio < 100 ? 2 : 0 })} el quintal`
}

/** Los alimentos que la granja ya compró, el más reciente primero, sin repetir. */
export function alimentosConocidos(gastos: Gasto[], max = 20): string[] {
  const vistos = new Map<string, string>()
  for (const g of [...gastos].sort((a, b) => b.fecha.localeCompare(a.fecha))) {
    const n = g.descripcion?.trim()
    if (g.categoria !== 'alimento' || g.traspaso || !n) continue
    const k = claveNombre(n)
    if (k && !vistos.has(k)) vistos.set(k, n)
    if (vistos.size >= max) break
  }
  return [...vistos.values()]
}
