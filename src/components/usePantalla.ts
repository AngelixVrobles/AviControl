import { useSyncExternalStore } from 'react'

// Desde este ancho la app se arma como en la computadora: la barra a la
// izquierda, Inicio en dos columnas y las hojas como ventanas en el centro. Es
// el `lg` de Tailwind, para que el CSS y lo que decide React cambien juntos.
const ANCHA = '(min-width: 1024px)'

export function pantallaAncha(): boolean {
  return typeof matchMedia === 'function' && matchMedia(ANCHA).matches
}

function suscribir(avisar: () => void) {
  if (typeof matchMedia !== 'function') return () => {}
  const m = matchMedia(ANCHA)
  m.addEventListener('change', avisar)
  return () => m.removeEventListener('change', avisar)
}

export function usePantallaAncha(): boolean {
  return useSyncExternalStore(suscribir, pantallaAncha, () => false)
}
