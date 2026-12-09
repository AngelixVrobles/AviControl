import {
  AVES_POR_M2,
  PESO_OBJETIVO_DEFAULT,
  PLAN_SANITARIO_DEFAULT,
  RINDE_ARREGLADO_PCT,
  type FaseId,
  type HitoSanitario,
} from './standards'
import type { TipoBebedero, TipoComedero, TipoEquipo } from './equipo'

const KEY = 'avicontrol.settings'

// Un galpón de la granja con sus medidas, que se guardan en metros. Quien tiene
// dos o tres galpones con ciclos a la vez necesita que cada ciclo sepa en cuál
// está: la densidad y el equipo salen de sus medidas.
export interface Galpon {
  id: string
  nombre: string
  largoM?: number
  anchoM?: number
}

export interface Settings {
  moneda: string
  granja: string
  galpones: Galpon[]
  // Los que se quitaron y tenían ciclos: se guardan para que esos ciclos sigan
  // diciendo dónde estuvieron. Antes pasaban al primer galpón, y Reportes por
  // galpón juntaba ciclos de dos galpones distintos.
  galponesQuitados: Galpon[]
  // Las medidas se guardan en metros; esto es solo cómo se escriben y se leen.
  unidadMedida: 'm' | 'pies'
  // El equipo de la granja: con qué se da agua y comida, y para cuántas aves
  // alcanza cada uno si el modelo no es el de la cifra por defecto.
  bebedero: TipoBebedero
  comedero: TipoComedero
  avesPorEquipo: Partial<Record<TipoEquipo, number>>
  // Defaults de producción (aplican a cada ciclo nuevo).
  pesoObjetivoLb: number
  // El día en que se vende si el ciclo no tiene el suyo. Sin él, cuando las
  // aves llegan al peso de venta.
  diaVenta?: number
  // Lo que paga el pollero o la granja por la libra en pie.
  precioMercadoLb?: number
  // Cómo se vende el pollo. En pie, al pollero, por libra viva; o arreglado
  // —matado y limpio, por libra arreglada, a cada quien a su precio—. Arreglado,
  // `rindePct` es lo que queda de cada 100 lb en pie y `costoArregloAve` lo que
  // cuesta arreglar cada pollo: el gas, las fundas, el hielo.
  venta: 'pie' | 'arreglado'
  rindePct: number
  costoArregloAve: number
  avesPorM2: number
  // Cómo se anota el alimento del día: en sacos de 100 lb o en libras.
  unidadAlimento: 'qq' | 'lb'
  planSanitario: HitoSanitario[]
  ultimoRespaldo: string | null
  /**
   * Lo último que se pagó por el quintal de cada tipo de alimento, en
   * cualquier ciclo. Con eso se estima lo que falta por comprar de un tipo que
   * este ciclo todavía no compra: el engorde no cuesta lo que el pre-inicio.
   */
  preciosAlimento: Partial<Record<FaseId, number>>
  /**
   * El WhatsApp de cada comprador y suplidor, por su nombre sin acentos ni
   * mayúsculas: se escribe una vez y el próximo mensaje ya sabe a quién va.
   */
  telefonos: Record<string, string>
  /** Los gastos fijos del mes a los que se dijo que no, «energia:luz@2026-12»: ese mes no vuelven. */
  gastosOmitidos: string[]
  /** Dónde está la granja, para el pronóstico. Con dos decimales: un kilómetro basta. */
  ubicacion?: { lat: number; lon: number; nombre?: string }
  /** A dónde llega cada lunes la copia de la granja. */
  correoCopia?: string
  /** Si el servidor revisa con IA los ciclos cada lunes. */
  revisionSemanal?: boolean
}

const defaults: Settings = {
  moneda: 'RD$',
  granja: 'Mi granja',
  unidadMedida: 'm',
  bebedero: 'plasson',
  comedero: 'tolva',
  avesPorEquipo: {},
  galpones: [{ id: 'g1', nombre: 'Galpón 1' }],
  galponesQuitados: [],
  pesoObjetivoLb: PESO_OBJETIVO_DEFAULT,
  venta: 'pie',
  rindePct: RINDE_ARREGLADO_PCT,
  costoArregloAve: 0,
  avesPorM2: AVES_POR_M2,
  unidadAlimento: 'qq',
  planSanitario: PLAN_SANITARIO_DEFAULT,
  ultimoRespaldo: null,
  preciosAlimento: {},
  telefonos: {},
  gastosOmitidos: [],
}

// Rellena con defaults sin pisar lo que ya hay: un respaldo v1 no trae los
// campos nuevos y aun así tiene que quedar completo tras importar.
export function getSettings(): Settings {
  try {
    return completar(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
  } catch {
    return defaults
  }
}

// Lo guardado, completado con los defaults. El plan sanitario vacío es un
// plan: quien no vacuna o no quiere avisos lo deja así. Antes, al quitar la
// última vacuna, volvían las tres de fábrica con sus avisos. Las medidas
// sueltas de antes pasan al «Galpón 1» y no se vuelven a escribir.
function completar(guardado: Record<string, unknown>): Settings {
  const { galponLargoM: _l, galponAnchoM: _a, ...resto } = guardado
  return {
    ...defaults,
    ...(resto as Partial<Settings>),
    planSanitario: Array.isArray(guardado.planSanitario)
      ? (guardado.planSanitario as HitoSanitario[])
      : defaults.planSanitario,
    galpones: leerGalpones(guardado),
    preciosAlimento: leerPrecios(guardado.preciosAlimento),
    telefonos: leerTelefonos(guardado.telefonos),
    ubicacion: leerUbicacion(guardado.ubicacion),
    gastosOmitidos: Array.isArray(guardado.gastosOmitidos)
      ? (guardado.gastosOmitidos as unknown[]).filter((x): x is string => typeof x === 'string')
      : [],
    galponesQuitados: Array.isArray(guardado.galponesQuitados)
      ? (guardado.galponesQuitados as Galpon[]).filter(
          (g) => g && typeof g.id === 'string' && typeof g.nombre === 'string',
        )
      : [],
  }
}

// Solo precios que se pueden creer: un número positivo por tipo conocido.
function leerPrecios(v: unknown): Partial<Record<FaseId, number>> {
  if (!v || typeof v !== 'object') return {}
  const out: Partial<Record<FaseId, number>> = {}
  for (const f of ['preinicio', 'iniciador', 'crecimiento', 'engorde'] as const) {
    const p = (v as Record<string, unknown>)[f]
    if (typeof p === 'number' && Number.isFinite(p) && p > 0) out[f] = p
  }
  return out
}

function leerUbicacion(v: unknown): Settings['ubicacion'] {
  if (!v || typeof v !== 'object') return undefined
  const { lat, lon, nombre } = v as Record<string, unknown>
  if (typeof lat !== 'number' || typeof lon !== 'number' || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined
  return { lat, lon, nombre: typeof nombre === 'string' && nombre.trim() ? nombre.trim() : undefined }
}

// Solo números escritos, cada uno con el nombre de quien es.
function leerTelefonos(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: Record<string, string> = {}
  for (const [quien, tel] of Object.entries(v as Record<string, unknown>))
    if (quien && typeof tel === 'string' && tel.trim()) out[quien] = tel.trim()
  return out
}

// Antes la granja tenía un solo galpón, con sus medidas sueltas en los
// ajustes: pasan a ser el «Galpón 1». Siempre queda al menos uno.
export function leerGalpones(guardado: Record<string, unknown>): Galpon[] {
  const lista = Array.isArray(guardado.galpones)
    ? (guardado.galpones as Galpon[]).filter(
        (g) => g && typeof g.id === 'string' && typeof g.nombre === 'string',
      )
    : []
  if (lista.length) return lista
  const medida = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined)
  return [
    {
      id: 'g1',
      nombre: 'Galpón 1',
      largoM: medida(guardado.galponLargoM),
      anchoM: medida(guardado.galponAnchoM),
    },
  ]
}

// Al restaurar un respaldo, sus ajustes reemplazan a los de este teléfono: antes
// se mezclaban, y el precio de mercado del teléfono viejo sobrevivía a la
// restauración.
export function reemplazarSettings(nuevos: Record<string, unknown>) {
  const next = completar(nuevos)
  localStorage.setItem(KEY, JSON.stringify(next))
  avisar({ claves: Object.keys(next) })
  return next
}

export function saveSettings(patch: Partial<Settings>) {
  const next = { ...getSettings(), ...patch }
  localStorage.setItem(KEY, JSON.stringify(next))
  avisar({ claves: Object.keys(patch) })
  return next
}

/** Qué cambió: `claves` si fue en este teléfono, `remoto` si llegó de la otra computadora. */
export interface CambioDeAjustes {
  claves?: string[]
  remoto?: boolean
}

function avisar(detalle: CambioDeAjustes) {
  window.dispatchEvent(new CustomEvent<CambioDeAjustes>('settings-changed', { detail: detalle }))
}

// Lo que es de este teléfono y no de la granja: cuándo se respaldó aquí. Lo
// demás —los galpones, el plan de vacunas, los precios— es igual en el
// teléfono y en la PC.
const DEL_TELEFONO = ['ultimoRespaldo'] as const

/** Si el cambio es de la granja y hay que mandarlo a la otra computadora. */
export const esDeLaGranja = (claves: string[]) =>
  claves.some((k) => !(DEL_TELEFONO as readonly string[]).includes(k))

export function ajustesDeGranja(): Record<string, unknown> {
  const { ultimoRespaldo: _u, ...granja } = getSettings()
  return granja
}

/** Los ajustes que llegaron de la otra computadora, sin tocar lo de este teléfono. */
export function aplicarAjustesDeGranja(granja: Record<string, unknown>) {
  const { ultimoRespaldo } = getSettings()
  const next = completar({ ...granja, ultimoRespaldo })
  localStorage.setItem(KEY, JSON.stringify(next))
  avisar({ remoto: true })
  return next
}
