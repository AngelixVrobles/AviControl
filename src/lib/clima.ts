import { hoyISO, sumarDias } from './format'
import { leerPronostico, type Pronostico } from './pronostico'

// El pronóstico de Open-Meteo: gratis, sin clave, y con la máxima de los días
// pasados para aprender cuánto sube el galpón. Se guarda en el teléfono tres
// horas; sin internet, el guardado sirve hasta un día.

const CLAVE = 'avicontrol.pronostico'
const FRESCO_MS = 3 * 3_600_000
const SIRVE_MS = 24 * 3_600_000

export interface Lugar {
  lat: number
  lon: number
  nombre?: string
}

interface Guardado {
  lat: number
  lon: number
  cuando: number
  datos: Pronostico
}

/** Dos decimales, un kilómetro: basta para el tiempo y no dice dónde está la casa. */
export const redondearCoord = (n: number) => Math.round(n * 100) / 100

function leerGuardado(): Guardado | undefined {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Guardado | null
    return g && typeof g.cuando === 'number' && g.datos ? g : undefined
  } catch {
    return undefined
  }
}

export async function pronosticoDe(lugar: Lugar, ahora = Date.now()): Promise<Pronostico | undefined> {
  const lat = redondearCoord(lugar.lat)
  const lon = redondearCoord(lugar.lon)
  const g = leerGuardado()
  const delLugar = g && g.lat === lat && g.lon === lon ? g : undefined
  if (delLugar && ahora - delLugar.cuando < FRESCO_MS) return delLugar.datos
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        '&hourly=temperature_2m,relative_humidity_2m&daily=temperature_2m_max' +
        '&past_days=31&forecast_days=3&timezone=auto',
    )
    if (!r.ok) throw new Error(`clima ${r.status}`)
    const datos = leerPronostico(await r.json())
    if (!datos) throw new Error('clima sin datos')
    // De las horas solo sirven las de ayer en adelante; las máximas, todas.
    const ayer = sumarDias(hoyISO(), -1)
    const guardar: Pronostico = { ...datos, horas: datos.horas.filter((h) => h.hora >= ayer) }
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ lat, lon, cuando: ahora, datos: guardar }))
    } catch {
      // Sin dónde guardarlo, se vuelve a pedir la próxima vez.
    }
    return guardar
  } catch {
    return delLugar && ahora - delLugar.cuando < SIRVE_MS ? delLugar.datos : undefined
  }
}

export interface LugarEncontrado extends Lugar {
  nombre: string
  /** «Espaillat, República Dominicana». */
  donde: string
}

/** El pueblo o el paraje por su nombre; los de aquí primero. */
export async function buscarLugar(texto: string): Promise<LugarEncontrado[]> {
  const q = texto.trim()
  if (q.length < 2) return []
  const r = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=es&format=json`,
  )
  if (!r.ok) throw new Error(`lugar ${r.status}`)
  const j = (await r.json()) as { results?: Record<string, unknown>[] }
  const lista = (j.results ?? []).filter(
    (x) => typeof x.name === 'string' && typeof x.latitude === 'number' && typeof x.longitude === 'number',
  )
  lista.sort((a, b) => Number(b.country_code === 'DO') - Number(a.country_code === 'DO'))
  return lista.map((x) => ({
    lat: redondearCoord(x.latitude as number),
    lon: redondearCoord(x.longitude as number),
    nombre: x.name as string,
    donde: [x.admin1, x.country].filter((v) => typeof v === 'string' && v).join(', '),
  }))
}

/** «19.45° N, 70.69° O». */
export const coordenadas = (l: Lugar) =>
  `${Math.abs(l.lat).toFixed(2)}° ${l.lat >= 0 ? 'N' : 'S'}, ${Math.abs(l.lon).toFixed(2)}° ${l.lon >= 0 ? 'E' : 'O'}`
