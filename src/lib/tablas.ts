import type { Gasto, Ingreso, Lote, Registro } from '../db/schema'
import { nombreFase } from './alimentos'
import { pendienteDe } from './cobros'
import { diasEntre, fecha, hoyISO, money, num, numCorto, porLb } from './format'
import { categoriaLabel, causaLabel, tipoIngresoLabel } from './labels'
import { porFecha } from './orden'
import { LB_POR_QUINTAL } from './standards'

// Las tablas de la computadora: lo anotado de un ciclo, o de todos, en
// renglones y columnas como en el cuaderno, para revisarlo de una mirada.

export type TipoTabla = 'dias' | 'gastos' | 'ventas'

export const TIPOS_TABLA: { id: TipoTabla; label: string }[] = [
  { id: 'dias', label: 'Días' },
  { id: 'gastos', label: 'Gastos' },
  { id: 'ventas', label: 'Ventas' },
]

export const esTipoTabla = (t: unknown): t is TipoTabla => t === 'dias' || t === 'gastos' || t === 'ventas'

type Valor = number | string | undefined
type Fila = { fecha: string; creado: number }

export interface Columna<F> {
  id: string
  titulo: string
  /** Lo que se ordena y se suma. */
  valor: (f: F) => Valor
  /** Cómo se escribe, si no es el valor tal cual: la fecha se ordena por «2026-12-04» y se lee «4 dic». */
  texto?: (f: F) => string
  /** Cómo se escribe el número, en la celda y en el total. */
  formato?: (n: number) => string
  numero?: boolean
  /** Lo de abajo: la suma, u otra cuenta. */
  total?: 'suma' | ((filas: F[]) => string | undefined)
}

export interface Contexto {
  lotes: Map<number, Lote>
  unidad: 'qq' | 'lb'
  /** Con todos los ciclos juntos, cada renglón dice de cuál es. */
  conCiclo: boolean
  hoy?: string
}

const vacio = (v: Valor) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v))

/**
 * Por la columna, hacia arriba o hacia abajo. Lo que no tiene valor va al
 * final en los dos sentidos: ordenar por peso no tiene que empezar por los
 * días que no se pesó. Lo que empata queda en el orden del cuaderno.
 */
export function ordenar<F extends Fila>(filas: F[], col: Columna<F>, asc: boolean): F[] {
  const dir = asc ? 1 : -1
  return [...filas].sort((a, b) => {
    const va = col.valor(a)
    const vb = col.valor(b)
    if (vacio(va) || vacio(vb)) return vacio(va) && vacio(vb) ? porFecha(a, b) : vacio(va) ? 1 : -1
    const c =
      typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'es', { sensitivity: 'base', numeric: true })
    if (c !== 0) return c * dir
    // Por fecha, el mismo día va en el orden en que se anotó, en el mismo sentido.
    return col.id === 'fecha' ? (a.creado - b.creado) * dir : porFecha(a, b)
  })
}

export function sumar<F>(filas: F[], col: Columna<F>): number | undefined {
  let total: number | undefined
  for (const f of filas) {
    const v = col.valor(f)
    if (typeof v === 'number' && Number.isFinite(v)) total = (total ?? 0) + v
  }
  return total
}

/** Lo que va en la celda. */
export function celda<F>(f: F, col: Columna<F>): string {
  const v = col.valor(f)
  if (vacio(v)) return ''
  if (col.texto) return col.texto(f)
  return typeof v === 'number' && col.formato ? col.formato(v) : String(v)
}

/** Lo que va abajo de la columna. */
export function totalDe<F>(filas: F[], col: Columna<F>): string | undefined {
  if (!col.total) return
  if (col.total !== 'suma') return col.total(filas)
  const s = sumar(filas, col)
  return s == null ? undefined : col.formato ? col.formato(s) : String(s)
}

/** «4 dic»; de otro año, «4 dic 2025». */
export function fechaTabla(iso: string, hoy = hoyISO()): string {
  return iso.slice(0, 4) === hoy.slice(0, 4) ? fecha(iso) : `${fecha(iso)} ${iso.slice(0, 4)}`
}

function columnaFecha<F extends Fila>(c: Contexto): Columna<F> {
  return { id: 'fecha', titulo: 'Fecha', valor: (f) => f.fecha, texto: (f) => fechaTabla(f.fecha, c.hoy) }
}

function columnaCiclo<F extends { loteId?: number }>(c: Contexto): Columna<F>[] {
  if (!c.conCiclo) return []
  return [{ id: 'ciclo', titulo: 'Ciclo', valor: (f) => (f.loteId != null ? c.lotes.get(f.loteId)?.nombre : undefined) }]
}

/** Solo las columnas que tienen algo: una de humedad vacía es ruido. */
const conAlgo = <F>(filas: F[], valor: (f: F) => Valor) => filas.some((f) => !vacio(valor(f)))

export function columnasDias(filas: Registro[], c: Contexto): Columna<Registro>[] {
  const qq = c.unidad === 'qq'
  const cols: (Columna<Registro> | false)[] = [
    columnaFecha(c),
    {
      id: 'dia',
      titulo: 'Día',
      numero: true,
      valor: (r) => {
        const l = c.lotes.get(r.loteId)
        return l ? diasEntre(l.fechaInicio, r.fecha) : undefined
      },
      formato: (n) => num(n),
    },
    ...columnaCiclo<Registro>(c),
    { id: 'bajas', titulo: 'Bajas', numero: true, valor: (r) => (r.soloPeso ? undefined : r.mortalidad), formato: (n) => num(n), total: 'suma' },
    conAlgo(filas, (r) => r.descarte || undefined) && {
      id: 'descarte',
      titulo: 'Descarte',
      numero: true,
      valor: (r) => (r.soloPeso ? undefined : r.descarte),
      formato: (n) => num(n),
      total: 'suma',
    },
    {
      id: 'alimento',
      titulo: qq ? 'Alimento (qq)' : 'Alimento (lb)',
      numero: true,
      valor: (r) => (r.soloPeso ? undefined : r.alimentoLb),
      formato: (lb) => (qq ? numCorto(lb / LB_POR_QUINTAL, 2) : num(lb)),
      total: 'suma',
    },
    {
      id: 'peso',
      titulo: 'Peso (lb)',
      numero: true,
      valor: (r) => r.pesoPromedio,
      formato: (n) => num(n, 2),
      // El último que se pesó: sumar pesos no dice nada.
      total: (fs) => {
        const ultimo = [...fs].sort(porFecha).findLast((r) => r.pesoPromedio != null)
        return ultimo ? `${num(ultimo.pesoPromedio!, 2)} el ${fecha(ultimo.fecha)}` : undefined
      },
    },
    conAlgo(filas, (r) => r.tempMaxC) && {
      id: 'temp',
      titulo: 'Temp. máx. (°C)',
      numero: true,
      valor: (r) => r.tempMaxC,
      formato: (n) => num(n, 1),
    },
    conAlgo(filas, (r) => r.humedadPct) && {
      id: 'humedad',
      titulo: 'Humedad (%)',
      numero: true,
      valor: (r) => r.humedadPct,
      formato: (n) => num(n),
    },
    conAlgo(filas, (r) => r.aguaL) && {
      id: 'agua',
      titulo: 'Agua (L)',
      numero: true,
      valor: (r) => r.aguaL,
      formato: (n) => num(n),
      total: 'suma',
    },
    {
      id: 'nota',
      titulo: 'Nota',
      valor: (r) =>
        [r.soloPeso && 'Solo pesaje', r.mortalidad > 0 && causaLabel(r.causa), r.nota?.trim()].filter(Boolean).join(' · '),
    },
  ]
  return cols.filter((x): x is Columna<Registro> => !!x)
}

export function columnasGastos(filas: Gasto[], c: Contexto): Columna<Gasto>[] {
  const cols: (Columna<Gasto> | false)[] = [
    columnaFecha(c),
    ...columnaCiclo<Gasto>(c),
    { id: 'categoria', titulo: 'Categoría', valor: (g) => categoriaLabel(g.categoria) },
    {
      id: 'descripcion',
      titulo: 'Descripción',
      valor: (g) => g.descripcion?.trim() || (g.fase ? nombreFase(g.fase) : undefined),
    },
    conAlgo(filas, (g) => g.cantidadQq) && {
      id: 'qq',
      titulo: 'Quintales',
      numero: true,
      valor: (g) => g.cantidadQq,
      formato: (n) => numCorto(n, 2),
      total: 'suma',
    },
    { id: 'monto', titulo: 'Monto', numero: true, valor: (g) => g.monto, formato: (n) => money(n), total: 'suma' },
    conAlgo(filas, (g) => g.factura?.ncf ?? g.factura?.proveedor) && {
      id: 'factura',
      titulo: 'Factura',
      valor: (g) => g.factura?.ncf ?? g.factura?.proveedor,
    },
  ]
  return cols.filter((x): x is Columna<Gasto> => !!x)
}

/** A cómo salió la libra: la que se anotó, o el monto entre las libras. */
const precioDe = (i: Ingreso) => i.precioLb ?? (i.pesoLb ? i.monto / i.pesoLb : undefined)

export function columnasVentas(filas: Ingreso[], c: Contexto): Columna<Ingreso>[] {
  const aves = filas.some((i) => i.tipo === 'aves')
  const cols: (Columna<Ingreso> | false)[] = [
    columnaFecha(c),
    ...columnaCiclo<Ingreso>(c),
    { id: 'tipo', titulo: 'Qué', valor: (i) => (i.tipo === 'aves' ? 'Aves' : i.descripcion?.trim() || tipoIngresoLabel(i.tipo)) },
    { id: 'comprador', titulo: 'Comprador', valor: (i) => i.comprador?.trim() },
    aves && {
      id: 'aves',
      titulo: 'Aves',
      numero: true,
      valor: (i) => (i.tipo === 'aves' ? i.cantidad : undefined),
      formato: (n) => num(n),
      total: 'suma',
    },
    conAlgo(filas, (i) => i.pesoLb) && {
      id: 'libras',
      titulo: 'Libras',
      numero: true,
      valor: (i) => i.pesoLb,
      formato: (n) => num(n, 1),
      total: 'suma',
    },
    conAlgo(filas, precioDe) && {
      id: 'precio',
      titulo: 'Precio por lb',
      numero: true,
      valor: precioDe,
      formato: porLb,
      // El de todas juntas: lo que entró entre las libras que salieron.
      total: (fs) => {
        const conPeso = fs.filter((i) => i.pesoLb)
        const lb = conPeso.reduce((a, i) => a + i.pesoLb!, 0)
        return lb > 0 ? porLb(conPeso.reduce((a, i) => a + i.monto, 0) / lb) : undefined
      },
    },
    { id: 'monto', titulo: 'Monto', numero: true, valor: (i) => i.monto, formato: (n) => money(n), total: 'suma' },
    filas.some((i) => i.credito) && {
      id: 'cobrar',
      titulo: 'Por cobrar',
      numero: true,
      valor: (i) => (i.credito && pendienteDe(i) >= 1 ? pendienteDe(i) : undefined),
      formato: (n) => money(n),
      total: 'suma',
    },
  ]
  return cols.filter((x): x is Columna<Ingreso> => !!x)
}
