import { registerSW } from 'virtual:pwa-register'
import { momentoSeguro, type Momento } from './momentoSeguro'

// La versión nueva de la app. Antes llegaba tarde y sin aviso: la app abierta
// seguía en la vieja, al volver a abrirla también, y después se recargaba sola
// al tocar una pantalla. Luego se avisaba y se ponía con un toque, pero quien no
// lo tocaba se quedaba en la vieja: en una computadora apareció una de meses
// atrás.
//
// Ahora se pone sola en un momento en que no estorba: al salir de la app
// —cambiar a otra, bloquear el teléfono, minimizar la ventana— o en los
// primeros segundos después de abrirla o volver a ella, antes de tocar nada.
// Nunca con una hoja abierta ni escribiendo en una casilla: lo que se está
// llenando no se pierde. Mientras no llega ese momento, sigue el aviso con su
// botón.

let hayNueva = false
let registro: ServiceWorkerRegistration | undefined
const oyentes = new Set<() => void>()

let seVeDesde = Date.now()
let tocada = false

function escribiendo(): boolean {
  const a = document.activeElement as HTMLElement | null
  if (!a) return false
  return a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable
}

/**
 * @param hojaAbierta Si hay una hoja abierta: se pasa desde fuera para que esto
 *   no dependa de los componentes.
 */
export function iniciarActualizaciones(hojaAbierta: () => boolean = () => false) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

  const momento = (): Momento => ({
    oculta: document.visibilityState === 'hidden',
    hojaAbierta: hojaAbierta(),
    escribiendo: escribiendo(),
    tocada,
    msDesdeQueSeVe: Date.now() - seVeDesde,
  })
  const ponerSiSePuede = () => {
    if (hayNueva && momentoSeguro(momento())) ponerVersionNueva()
  }

  const tocar = () => {
    tocada = true
  }
  window.addEventListener('pointerdown', tocar, { passive: true, capture: true })
  window.addEventListener('keydown', tocar, { passive: true, capture: true })

  registerSW({
    immediate: true,
    // La versión nueva ya está lista: se pone si no estorba; si no, se avisa.
    onNeedReload() {
      hayNueva = true
      oyentes.forEach((f) => f())
      ponerSiSePuede()
    },
    onRegisteredSW(_url, r) {
      registro = r
    },
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      // Al salir de la app es cuando menos estorba.
      ponerSiSePuede()
      return
    }
    // Al volver, cuenta como recién abierta. Una app que vuelve del fondo no
    // preguntaba por la versión nueva hasta que se cerraba del todo.
    seVeDesde = Date.now()
    tocada = false
    registro?.update().catch(() => {})
  })
}

export const versionNueva = () => hayNueva

export function suscribirVersionNueva(f: () => void): () => void {
  oyentes.add(f)
  return () => {
    oyentes.delete(f)
  }
}

export function ponerVersionNueva() {
  window.location.reload()
}

/** Pregunta si hay una versión nueva; si la hay, el aviso sale solo cuando esté lista. */
export async function buscarActualizacion(): Promise<'nueva' | 'al-dia' | 'sin-conexion'> {
  if (hayNueva) return 'nueva'
  if (!registro) return 'al-dia'
  try {
    await registro.update()
  } catch {
    return 'sin-conexion'
  }
  return registro.installing || registro.waiting ? 'nueva' : 'al-dia'
}
