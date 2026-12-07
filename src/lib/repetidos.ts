import type { CategoriaGasto, Gasto, Lote } from '../db/schema'
import { sumarDias } from './format'
import { claveNombre } from './rd'

// Los gastos que se repiten: los de cada ciclo al empezar —la cama, el gas de
// las criadoras, el transporte de los pollitos— y los fijos de cada mes, como
// la luz. La app los propone con lo que se pagó la vez anterior, y el
// productor los confirma o corrige: se anotan iguales casi siempre.

/** Un gasto que se propone, con lo que se pagó la última vez. */
export interface GastoPropuesto {
  /** Qué gasto es: la categoría y el nombre, sin acentos ni mayúsculas. */
  clave: string
  categoria: CategoriaGasto
  descripcion?: string
  monto: number
  fecha: string
  /** El ciclo donde se anota. */
  loteId: number
}

export const claveDeGasto = (g: Pick<Gasto, 'categoria' | 'descripcion'>) =>
  `${g.categoria}:${claveNombre(g.descripcion)}`

// Ni el alimento, que se pide por lo que falta, ni los pollitos, que son el
// costo del ciclo, ni lo que pasó de un ciclo a otro.
const repetible = (g: Gasto) => g.categoria !== 'alimento' && g.categoria !== 'aves' && !g.traspaso && g.monto > 0

const diasDe = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta}T00:00:00`) - Date.parse(`${desde}T00:00:00`)) / 86_400_000)

/** El ciclo de antes: el último que empezó antes que este, del mismo galpón si lo hay. */
export function cicloAnterior(lote: Lote, lotes: Lote[]): Lote | undefined {
  const antes = lotes
    .filter((l) => l.id !== lote.id && !l.compartido && l.fechaInicio < lote.fechaInicio)
    .sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio))
  return antes.find((l) => l.galponId === lote.galponId) ?? antes[0]
}

/**
 * El arranque de un ciclo: preparar el galpón las dos semanas antes y la
 * primera semana de los pollitos. Lo de después —la medicina de un brote, el
 * gas de una noche fría— no se repite igual.
 */
export const ARRANQUE = { antes: 15, despues: 7 }

/** Hasta qué día del ciclo se proponen los gastos del arranque. */
export const DIAS_PARA_PROPONER = 10

/**
 * Lo que se gastó al empezar el ciclo anterior y en este todavía no se anota,
 * en el mismo día del ciclo; lo que todavía no toca, con la fecha de hoy. Si
 * el anterior compró gas dos veces y este ya una, falta la otra. El equipo no:
 * se compra una vez y dura.
 */
export function gastosDelArranque(
  lote: Lote,
  anterior: Lote | undefined,
  gastosAnterior: Gasto[],
  gastosDeEste: Gasto[],
  hoy: string,
): GastoPropuesto[] {
  if (!anterior) return []
  const ya = new Map<string, number>()
  for (const g of gastosDeEste) if (repetible(g)) ya.set(claveDeGasto(g), (ya.get(claveDeGasto(g)) ?? 0) + 1)
  const out: GastoPropuesto[] = []
  for (const g of [...gastosAnterior].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id)) {
    if (g.loteId !== anterior.id || !repetible(g) || g.categoria === 'equipo') continue
    const dia = diasDe(anterior.fechaInicio, g.fecha)
    if (dia < -ARRANQUE.antes || dia > ARRANQUE.despues) continue
    const clave = claveDeGasto(g)
    const anotados = ya.get(clave) ?? 0
    if (anotados > 0) {
      ya.set(clave, anotados - 1)
      continue
    }
    const fecha = sumarDias(lote.fechaInicio, dia)
    out.push({
      clave,
      categoria: g.categoria,
      descripcion: g.descripcion?.trim() || undefined,
      monto: g.monto,
      fecha: fecha > hoy ? hoy : fecha,
      loteId: lote.id,
    })
  }
  return out
}

/** «2026-12» de «2026-12-07». */
export const mesDe = (iso: string) => iso.slice(0, 7)

export function mesAnterior(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}

/** Un gasto fijo del mes que este mes todavía no se anota. */
export interface GastoDelMes extends GastoPropuesto {
  /** El día del mes en que se pagó el mes pasado. */
  dia: number
}

/**
 * Los fijos de cada mes que este mes todavía no se anotan: los que se pagaron
 * una vez en cada uno de los dos meses pasados, cerca del mismo día —la luz el
 * 5 y el 6—. Lo de cada ciclo no entra aunque caiga en dos meses seguidos: el
 * gas de las criadoras se compra al empezar, no el mismo día de cada mes. Se
 * proponen desde tres días antes del día en que se pagó, en el ciclo en curso
 * donde fue, o en otro del mismo galpón. Lo que se dijo que no, ese mes no
 * vuelve (`omitidos`, «clave@2026-12»).
 */
export function gastosDelMes(
  gastos: Gasto[],
  lotes: Lote[],
  hoy: string,
  omitidos: readonly string[] = [],
): GastoDelMes[] {
  const activos = lotes
    .filter((l) => l.estado === 'activo' && !l.compartido)
    .sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio))
  if (!activos.length) return []
  const mes = mesDe(hoy)
  const pasado = mesAnterior(mes)
  const antepasado = mesAnterior(pasado)
  const porLote = new Map(lotes.map((l) => [l.id, l]))
  const grupos = new Map<string, Gasto[]>()
  for (const g of gastos) {
    if (!repetible(g) || (g.loteId != null && porLote.get(g.loteId)?.compartido)) continue
    if (![mes, pasado, antepasado].includes(mesDe(g.fecha))) continue
    const clave = claveDeGasto(g)
    grupos.set(clave, [...(grupos.get(clave) ?? []), g])
  }
  const out: GastoDelMes[] = []
  for (const [clave, lista] of grupos) {
    if (omitidos.includes(`${clave}@${mes}`) || lista.some((g) => mesDe(g.fecha) === mes)) continue
    const delPasado = lista.filter((g) => mesDe(g.fecha) === pasado)
    const delAntepasado = lista.filter((g) => mesDe(g.fecha) === antepasado)
    if (delPasado.length !== 1 || delAntepasado.length !== 1) continue
    const [ultimo] = delPasado
    const dia = Number(ultimo.fecha.slice(8, 10))
    if (Math.abs(dia - Number(delAntepasado[0].fecha.slice(8, 10))) > 7) continue
    if (Number(hoy.slice(8, 10)) < dia - 3) continue
    const antes = ultimo.loteId != null ? porLote.get(ultimo.loteId) : undefined
    const lote =
      (antes && activos.find((l) => l.id === antes.id)) ??
      (antes && activos.find((l) => l.galponId === antes.galponId)) ??
      activos[0]
    out.push({
      clave,
      categoria: ultimo.categoria,
      descripcion: ultimo.descripcion?.trim() || undefined,
      monto: ultimo.monto,
      fecha: hoy,
      loteId: lote.id,
      dia,
    })
  }
  return out.sort((a, b) => a.dia - b.dia)
}

/** Los omitidos que todavía sirven: los de este mes. Los de antes ya no dicen nada. */
export const omitidosVigentes = (omitidos: readonly string[], hoy: string) =>
  omitidos.filter((o) => o.endsWith(`@${mesDe(hoy)}`))
