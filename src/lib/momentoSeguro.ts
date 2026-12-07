// Cuándo se puede poner la versión nueva sin quitarle nada a nadie. Aparte de
// actualizacion.ts para probarlo sin el service worker.

/** Segundos después de abrir o volver a la app en que recargar no estorba: todavía no se ha tocado nada. */
export const ARRANQUE_MS = 8000

export interface Momento {
  /** La app está fuera de la vista: otra app delante, el teléfono bloqueado. */
  oculta: boolean
  hojaAbierta: boolean
  /** Hay una casilla con el cursor. */
  escribiendo: boolean
  /** Se tocó la pantalla o una tecla desde que se abrió o se volvió a la app. */
  tocada: boolean
  msDesdeQueSeVe: number
}

/** Si recargar ahora para poner la versión nueva no le quita nada a nadie. */
export function momentoSeguro(m: Momento): boolean {
  if (m.hojaAbierta || m.escribiendo) return false
  if (m.oculta) return true
  return !m.tocada && m.msDesdeQueSeVe < ARRANQUE_MS
}
