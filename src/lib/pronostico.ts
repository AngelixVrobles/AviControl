import type { Lote, Registro } from '../db/schema'
import { diasEntre, num, sumarDias } from './format'
import { EDAD_CALOR, juicioCalor, type JuicioCalor } from './calor'

// El calor que viene, antes de que llegue: el pronóstico de afuera, más lo que
// el galpón suele subir por encima, juzgado con la edad de los pollos como el
// calor que se anota. Se avisa el día antes, que es cuando todavía se puede
// preparar el agua, los ventiladores y la hora de la comida.

export interface HoraClima {
  /** Hora local de la granja, «2026-12-08T14:00». */
  hora: string
  tempC: number
  humedad?: number
}

export interface Pronostico {
  horas: HoraClima[]
  /** La máxima de afuera de cada día, también de los pasados: con ella se aprende el galpón. */
  maximas: Record<string, number>
}

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Lo que devuelve Open-Meteo, con lo que falta o no se entiende fuera. */
export function leerPronostico(json: unknown): Pronostico | undefined {
  if (!json || typeof json !== 'object') return undefined
  const { hourly: h, daily: d } = json as {
    hourly?: { time?: unknown[]; temperature_2m?: unknown[]; relative_humidity_2m?: unknown[] }
    daily?: { time?: unknown[]; temperature_2m_max?: unknown[] }
  }
  if (!h || !Array.isArray(h.time) || !Array.isArray(h.temperature_2m)) return undefined
  const horas: HoraClima[] = []
  h.time.forEach((t, i) => {
    const tempC = h.temperature_2m?.[i]
    if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}/.test(t) || !esNumero(tempC)) return
    const humedad = h.relative_humidity_2m?.[i]
    horas.push({ hora: t.slice(0, 16), tempC, humedad: esNumero(humedad) ? humedad : undefined })
  })
  const maximas: Record<string, number> = {}
  if (d && Array.isArray(d.time) && Array.isArray(d.temperature_2m_max))
    d.time.forEach((t, i) => {
      const v = d.temperature_2m_max?.[i]
      if (typeof t === 'string' && esNumero(v)) maximas[t.slice(0, 10)] = v
    })
  return horas.length ? { horas, maximas } : undefined
}

/**
 * Sin días para aprender, lo que suele pasar: un galpón abierto con techo de
 * zinc anda unos 2 °C por encima de afuera a la hora de más calor.
 */
export const DIFERENCIA_SUPUESTA = 2

export interface Diferencia {
  grados: number
  /** Los días con que se aprendió; 0 si es la supuesta. */
  dias: number
}

/**
 * Cuánto más caliente es el galpón que afuera: la máxima anotada contra la de
 * afuera ese día, en los últimos 30 días con dato. Se toma la del medio, para
 * que un día anotado a las 8 de la mañana no la tuerza. Con menos de tres
 * días, la supuesta.
 */
export function diferenciaDelGalpon(
  registros: Pick<Registro, 'fecha' | 'tempMaxC'>[],
  maximas: Record<string, number>,
): Diferencia {
  const difs = registros
    .filter((r) => r.tempMaxC != null && r.tempMaxC > 0 && maximas[r.fecha] != null)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .slice(0, 30)
    .map((r) => r.tempMaxC! - maximas[r.fecha])
  if (difs.length < 3) return { grados: DIFERENCIA_SUPUESTA, dias: 0 }
  const orden = [...difs].sort((a, b) => a - b)
  const medio = orden.length % 2 ? orden[(orden.length - 1) / 2] : (orden[orden.length / 2 - 1] + orden[orden.length / 2]) / 2
  return { grados: Math.round(Math.min(8, Math.max(-3, medio)) * 2) / 2, dias: difs.length }
}

export interface CalorDeUnCiclo {
  lote: Lote
  juicio: JuicioCalor
  /** Las horas de peligro de ese día, de la primera a la última. */
  desde?: number
  hasta?: number
}

export interface CalorQueViene {
  fecha: string
  cuando: 'hoy' | 'mañana'
  /** La más alta de afuera y su hora. */
  afueraC: number
  hora: number
  /** Lo que se espera dentro del galpón a esa hora. */
  galponC: number
  ciclos: CalorDeUnCiclo[]
}

/**
 * Si viene calor que mata: lo que queda de hoy —hasta las 3 de la tarde, que
 * después ya pasó lo peor— o mañana. Solo el peligro: el calor de todos los
 * días del verano no es noticia, y un aviso que sale siempre deja de leerse.
 */
export function calorQueViene(
  p: Pronostico,
  lotes: Lote[],
  dif: Diferencia,
  ahora: { fecha: string; hora: number },
): CalorQueViene | undefined {
  const activos = lotes.filter((l) => l.estado === 'activo' && !l.compartido)
  if (!activos.length) return undefined
  const dias: [string, 'hoy' | 'mañana'][] = [
    [ahora.fecha, 'hoy'],
    [sumarDias(ahora.fecha, 1), 'mañana'],
  ]
  for (const [fecha, cuando] of dias) {
    const horas = p.horas.filter(
      (h) => h.hora.startsWith(fecha) && (cuando === 'mañana' || (ahora.hora <= 15 && horaDe(h) >= ahora.hora)),
    )
    if (!horas.length) continue
    const max = horas.reduce((a, h) => (h.tempC > a.tempC ? h : a))
    const ciclos: CalorDeUnCiclo[] = []
    for (const lote of activos) {
      const dia = diasEntre(lote.fechaInicio, fecha)
      const juicio = juicioCalor(max.tempC + dif.grados, dia, max.humedad)
      if (juicio.nivel !== 'peligro') continue
      const peligro = horas.filter((h) => juicioCalor(h.tempC + dif.grados, dia, h.humedad).nivel === 'peligro')
      ciclos.push({ lote, juicio, desde: peligro.length ? horaDe(peligro[0]) : undefined, hasta: peligro.length ? horaDe(peligro[peligro.length - 1]) : undefined })
    }
    if (ciclos.length)
      return { fecha, cuando, afueraC: max.tempC, hora: horaDe(max), galponC: max.tempC + dif.grados, ciclos }
  }
  return undefined
}

const horaDe = (h: HoraClima) => Number(h.hora.slice(11, 13))

const parteDelDia = (h: number) =>
  h === 12 ? 'del mediodía' : h < 12 ? 'de la mañana' : h < 19 ? 'de la tarde' : 'de la noche'
const laHora = (h: number) => {
  const doce = h % 12 || 12
  return doce === 1 ? 'la 1' : `las ${doce}`
}

/** «la 1 de la tarde», «las 11 de la mañana». */
export const horaEnPalabras = (h: number) => `${laHora(h)} ${parteDelDia(h)}`

/** «de la 1 a las 4 de la tarde», «de las 11 de la mañana a las 3 de la tarde». */
export function rangoDeHoras(desde: number, hasta: number): string {
  return parteDelDia(desde) === parteDelDia(hasta)
    ? `de ${laHora(desde)} a ${laHora(hasta)} ${parteDelDia(hasta)}`
    : `de ${horaEnPalabras(desde)} a ${horaEnPalabras(hasta)}`
}

/** Qué preparar, con las horas en que no se les da comida. */
export function queHacer(c: CalorDeUnCiclo, cuando: 'hoy' | 'mañana'): string {
  const horas =
    c.desde != null && c.hasta != null && c.hasta > c.desde
      ? ` ${mayuscula(rangoDeHoras(c.desde, c.hasta + 1))}, sin comida.`
      : ''
  if (c.juicio.dia >= EDAD_CALOR)
    return `${cuando === 'mañana' ? 'Prepara desde hoy' : 'Prepara ya'} el agua fresca con electrolitos, los ventiladores y las cortinas abiertas.${horas}`
  return `Son pollitos de ${num(c.juicio.dia)} días: ${cuando === 'mañana' ? 'mañana' : 'hoy'} abre cortinas en las horas de calor y apaga o sube las criadoras; agua fresca con electrolitos.`
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
