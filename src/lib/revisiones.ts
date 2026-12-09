// La revisión con IA de cada ciclo, guardada en este aparato: aparte de lo que
// la pide, para que la sincronización la mande y la reciba sin cargar el resto.

export interface PuntoRevision {
  tipo: 'bien' | 'ojo' | 'hacer'
  texto: string
}

export interface Revision {
  titular: string
  puntos: PuntoRevision[]
  /** Cuándo se hizo, en milisegundos. */
  creado: number
  /** El día del ciclo que se revisó. */
  dia: number
  modelo?: string
  /** La hizo el servidor el lunes, sin pedirla. */
  semanal?: boolean
}

const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')

/** Lo que volvió, revisado: sin titular no hay revisión, y como mucho cinco puntos. */
export function leerRevision(raw: unknown): Pick<Revision, 'titular' | 'puntos'> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const titular = limpio(o.titular, 240)
  if (!titular) return undefined
  const puntos = (Array.isArray(o.puntos) ? o.puntos : [])
    .map((p): PuntoRevision | undefined => {
      if (!p || typeof p !== 'object') return undefined
      const { tipo, texto } = p as Record<string, unknown>
      const t = limpio(texto, 600)
      return t && (tipo === 'bien' || tipo === 'ojo' || tipo === 'hacer') ? { tipo, texto: t } : undefined
    })
    .filter((p): p is PuntoRevision => !!p)
    .slice(0, 5)
  return { titular, puntos }
}

// ---------------------------------------------------------------------------
// La última de cada ciclo, guardada en este aparato

const CLAVE = 'avicontrol.revisiones'
const MAX_GUARDADAS = 20

function leerTodas(): Record<string, Revision> {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Revision>) : {}
  } catch {
    return {}
  }
}

export function revisionGuardada(loteId: number): Revision | undefined {
  const r = leerTodas()[String(loteId)]
  const ok = r && typeof r.creado === 'number' && typeof r.dia === 'number' && leerRevision(r)
  return ok ? { ...r, ...ok } : undefined
}

/** Se guardó una revisión: la de aquí se manda a la otra computadora; la que llegó de fuera, no. */
export const REVISION_GUARDADA = 'revision-guardada'
export interface RevisionGuardada {
  loteId: number
  deFuera: boolean
}

/** Los ciclos con revisión guardada aquí, para mandarlas todas. */
export const ciclosConRevision = () => Object.keys(leerTodas()).map(Number).filter(Number.isSafeInteger)

export function guardarRevision(loteId: number, r: Revision, { deFuera = false } = {}) {
  const todas = { ...leerTodas(), [String(loteId)]: r }
  // Las más viejas se van: de un ciclo de hace un año ya no hace falta.
  const quedan = Object.entries(todas)
    .sort((a, b) => (b[1]?.creado ?? 0) - (a[1]?.creado ?? 0))
    .slice(0, MAX_GUARDADAS)
  try {
    localStorage.setItem(CLAVE, JSON.stringify(Object.fromEntries(quedan)))
  } catch {
    // Sin dónde guardarla, se ve ahora y se pide otra vez la próxima.
  }
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent<RevisionGuardada>(REVISION_GUARDADA, { detail: { loteId, deFuera } }))
}

/**
 * La que llegó con la sincronización —la del lunes, o una que se pidió en la
 * otra computadora—, si tiene la forma de una revisión. Si la de aquí es más
 * nueva, se queda la de aquí.
 */
export function guardarRevisionDeFuera(loteId: number, datos: unknown): boolean {
  const r = leerRevision(datos)
  const d = datos as Record<string, unknown> | null
  if (!r || typeof d?.creado !== 'number' || typeof d.dia !== 'number') return false
  const ya = revisionGuardada(loteId)
  if (ya && ya.creado > d.creado) return false
  guardarRevision(
    loteId,
    {
      ...r,
      creado: d.creado,
      dia: d.dia,
      ...(typeof d.modelo === 'string' && { modelo: d.modelo }),
      ...(d.semanal === true && { semanal: true }),
    },
    { deFuera: true },
  )
  return true
}
