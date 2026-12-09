import { useSyncExternalStore } from 'react'
import { ErrorLectura } from '../lib/claude'
import {
  REVISION_GUARDADA,
  guardarRevision,
  mensajeErrorRevision,
  revisarCiclo,
  revisionGuardada,
  type CicloParaRevisar,
  type Revision,
  type RevisionGuardada,
} from '../lib/revision'

// La revisión de cada ciclo: la guardada y la que se está pidiendo. Vive fuera
// de la pantalla para que, si se cierra la hoja o se sale del ciclo, la
// revisión siga y quede guardada para cuando se vuelva.

export interface EstadoRevision {
  revision?: Revision
  /** Desde cuándo se está pidiendo una. */
  desde?: number
  /** Lo que falló la última vez, hasta que se vea. */
  error?: string
}

const estados = new Map<number, EstadoRevision>()
const pedidos = new Map<number, AbortController>()
const oyentes = new Set<() => void>()

function suscribir(oyente: () => void) {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

// El mismo objeto mientras nada cambie: así lo pide useSyncExternalStore.
function estadoDe(loteId: number): EstadoRevision {
  let e = estados.get(loteId)
  if (!e) {
    e = { revision: revisionGuardada(loteId) }
    estados.set(loteId, e)
  }
  return e
}

function poner(loteId: number, cambio: Partial<EstadoRevision>) {
  estados.set(loteId, { ...estadoDe(loteId), ...cambio })
  for (const o of oyentes) o()
}

// La del lunes, o la que se pidió en la otra computadora, llega con la
// sincronización: se ve sin salir del ciclo.
if (typeof window !== 'undefined')
  window.addEventListener(REVISION_GUARDADA, (e) => {
    const { loteId, deFuera } = (e as CustomEvent<RevisionGuardada>).detail
    if (deFuera && estados.has(loteId)) poner(loteId, { revision: revisionGuardada(loteId) })
  })

/** Pide la revisión del ciclo. Si ya se está pidiendo una, no pide otra. */
export async function pedirRevision(loteId: number, armar: () => Promise<CicloParaRevisar>) {
  if (pedidos.has(loteId)) return
  const ctrl = new AbortController()
  pedidos.set(loteId, ctrl)
  poner(loteId, { desde: Date.now(), error: undefined })
  try {
    const ciclo = await armar()
    if (ctrl.signal.aborted) throw new ErrorLectura('cancelada')
    const r = await revisarCiclo(ciclo, ctrl.signal)
    guardarRevision(loteId, r)
    poner(loteId, { revision: r, desde: undefined })
  } catch (e) {
    const cancelada = ctrl.signal.aborted || (e instanceof ErrorLectura && e.codigo === 'cancelada')
    poner(loteId, { desde: undefined, error: cancelada ? undefined : mensajeErrorRevision(e) })
  } finally {
    pedidos.delete(loteId)
  }
}

export function cancelarRevision(loteId: number) {
  pedidos.get(loteId)?.abort()
}

/** Ya se vio lo que falló: no se repite. */
export function olvidarError(loteId: number) {
  if (estadoDe(loteId).error) poner(loteId, { error: undefined })
}

export function useRevision(loteId: number): EstadoRevision {
  return useSyncExternalStore(suscribir, () => estadoDe(loteId))
}
