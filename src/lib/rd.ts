// Las reglas fiscales de República Dominicana con que se revisa una factura:
// el NCF y el e-NCF, el RNC y la cédula, y el código QR de la factura
// electrónica (e-CF). Las mismas que usa la app de Facturas.

const TIPOS_NCF: Record<string, string> = {
  '01': 'Crédito fiscal',
  '02': 'Consumo',
  '03': 'Nota de débito',
  '04': 'Nota de crédito',
  '11': 'Comprobante de compras',
  '12': 'Registro único de ingresos',
  '13': 'Gastos menores',
  '14': 'Regímenes especiales',
  '15': 'Gubernamental',
  '16': 'Exportaciones',
  '17': 'Pagos al exterior',
  '31': 'Crédito fiscal',
  '32': 'Consumo',
  '33': 'Nota de débito',
  '34': 'Nota de crédito',
  '41': 'Comprobante de compras',
  '43': 'Gastos menores',
  '44': 'Regímenes especiales',
  '45': 'Gubernamental',
  '46': 'Exportaciones',
  '47': 'Pagos al exterior',
}

/**
 * El NCF sin espacios ni guiones. Algunos sistemas lo imprimen con ceros
 * delante (00000000B0100003467): se toma solo la B y sus 10 dígitos, o la E y
 * sus 12.
 */
export function normNcf(s?: string): string {
  const raw = String(s ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  if (/^(B\d{10}|E\d{12})$/.test(raw)) return raw
  return /E\d{12}|B\d{10}/.exec(raw)?.[0] ?? raw
}

export const normRnc = (s?: string) => String(s ?? '').replace(/\D/g, '')

export interface InfoNcf {
  valor: string
  valido: boolean
  electronico?: boolean
  codigo?: string
  tipo?: string
  /** De consumo: no da crédito fiscal. */
  consumo?: boolean
  notaCredito?: boolean
}

/** B + 2 dígitos del tipo + 8 de secuencia, o E + 2 del tipo + 10 de secuencia. */
export function infoNcf(s?: string): InfoNcf {
  const valor = normNcf(s)
  const b = /^B(\d{2})\d{8}$/.exec(valor)
  const e = /^E(\d{2})\d{10}$/.exec(valor)
  const m = b ?? e
  if (!m) return { valor, valido: false }
  const codigo = m[1]
  return {
    valor,
    valido: true,
    electronico: !!e,
    codigo,
    tipo: TIPOS_NCF[codigo] ?? `Tipo ${codigo}`,
    consumo: codigo === '02' || codigo === '32',
    notaCredito: codigo === '04' || codigo === '34',
  }
}

/** El dígito verificador del RNC de 9 dígitos: módulo 11, con pesos 7 9 8 6 5 4 3 2. */
export function rncValido(d: string): boolean {
  if (!/^\d{9}$/.test(d)) return false
  const pesos = [7, 9, 8, 6, 5, 4, 3, 2]
  const r = pesos.reduce((t, k, i) => t + k * Number(d[i]), 0) % 11
  return String(((10 - r) % 9) + 1) === d[8]
}

export interface InfoRnc {
  valor: string
  tipo?: 'rnc' | 'cedula'
  /** Si el dígito verificador cuadra. La cédula no se revisa. */
  verificado?: boolean
}

export function infoRnc(s?: string): InfoRnc {
  const valor = normRnc(s)
  if (valor.length === 9) return { valor, tipo: 'rnc', verificado: rncValido(valor) }
  if (valor.length === 11) return { valor, tipo: 'cedula' }
  return { valor }
}

/** «1-01-01234-5» o «001-1234567-8», como se escribe. */
export function fmtRnc(s?: string): string {
  const d = normRnc(s)
  if (d.length === 9) return `${d.slice(0, 1)}-${d.slice(1, 3)}-${d.slice(3, 8)}-${d.slice(8)}`
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 10)}-${d.slice(10)}`
  return d
}

// El mes en letras, en español o en inglés: hay sistemas de facturación que
// imprimen «30-Nov-2026» o «05-Dec-2026».
const MESES: Record<string, number> = {
  ene: 1,
  jan: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  aug: 8,
  sep: 9,
  set: 9,
  oct: 10,
  nov: 11,
  dic: 12,
  dec: 12,
}

/**
 * De DD/MM/AAAA, como viene en la factura, a AAAA-MM-DD. También con el mes en
 * letras: «30-Nov-2026», «30 nov. 2026» o «30 de noviembre de 2026».
 */
export function dmyAIso(s?: string): string {
  const t = String(s ?? '').trim()
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const l = /^(\d{1,2})(?:\s+de)?[\s/.-]+([a-záéíóú]+)\.?(?:\s+de)?[\s,/.-]+(\d{4})/i.exec(t)
  const mes = l
    ? MESES[
        l[2]
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .slice(0, 3)
      ]
    : undefined
  return l && mes ? `${l[3]}-${String(mes).padStart(2, '0')}-${l[1].padStart(2, '0')}` : ''
}

/** Una fecha AAAA-MM-DD que existe en el calendario. */
export function esFechaIso(s?: string): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** Lo que dice el código QR de una factura electrónica. */
export interface QrDgii {
  url: string
  rncEmisor: string
  rncComprador: string
  encf: string
  fecha: string
  monto?: number
}

function esDeLaDgii(u: string): URL | undefined {
  try {
    const x = new URL(u.trim())
    return x.protocol === 'https:' && (x.hostname === 'dgii.gov.do' || x.hostname.endsWith('.dgii.gov.do'))
      ? x
      : undefined
  } catch {
    return undefined
  }
}

/**
 * El QR de la representación impresa de una e-CF es un enlace de consulta de
 * la DGII. Se leen sus parámetros sin importar mayúsculas; el enlace completo
 * sirve para verificar la factura en la página de la DGII.
 */
export function leerQrDgii(texto: string): QrDgii | undefined {
  const u = esDeLaDgii(texto)
  if (!u) return undefined
  const p = new Map<string, string>()
  for (const [k, v] of u.searchParams) p.set(k.toLowerCase(), String(v ?? '').trim())
  const encf = normNcf(p.get('encf') ?? p.get('e-ncf') ?? p.get('ncf') ?? '')
  if (!/^E\d{12}$/.test(encf)) return undefined
  const monto = Number(String(p.get('montototal') ?? '').replace(/,/g, ''))
  return {
    url: u.href,
    rncEmisor: normRnc(p.get('rncemisor')),
    rncComprador: normRnc(p.get('rnccomprador')),
    encf,
    fecha: dmyAIso(p.get('fechaemision')),
    monto: p.has('montototal') && Number.isFinite(monto) ? monto : undefined,
  }
}

/**
 * Un monto como lo escribe la gente: «1,850.00», «RD$ 1,850», «1.850,00» o
 * «18.5». Con coma y punto, el último es el decimal; con uno solo seguido de
 * tres dígitos, es de miles.
 */
export function leerMonto(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  let s = String(v ?? '').trim()
  if (!s) return undefined
  s = s.replace(/[^\d.,-]/g, '')
  if (!/\d/.test(s)) return undefined
  const neg = s.startsWith('-')
  s = s.replace(/-/g, '')
  const lc = s.lastIndexOf(',')
  const ld = s.lastIndexOf('.')
  let dec = -1
  if (lc >= 0 && ld >= 0) dec = Math.max(lc, ld)
  else {
    const p = Math.max(lc, ld)
    if (p >= 0) {
      const despues = s.length - p - 1
      const antes = s.slice(0, p).replace(/[.,]/g, '')
      if (!(despues === 3 && antes !== '' && antes !== '0')) dec = p
    }
  }
  const entero = (dec >= 0 ? s.slice(0, dec) : s).replace(/[.,]/g, '')
  const fraccion = dec >= 0 ? s.slice(dec + 1).replace(/[.,]/g, '') : ''
  const n = Number(`${entero || '0'}${fraccion ? `.${fraccion}` : ''}`)
  if (!Number.isFinite(n)) return undefined
  return neg ? -n : n
}

/** Para comparar nombres de proveedores: sin acentos, sin mayúsculas ni «SRL». */
export function claveNombre(s?: string): string {
  const t = String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
  return ` ${t} `
    .replace(/ (s r l|srl|s a s|sas|s a|sa|eirl|c por a) /g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
