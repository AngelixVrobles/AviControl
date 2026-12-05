import { useEffect, useRef } from 'react'
import { hayHojaAbierta } from './hojasAbiertas'

// Las teclas de la computadora: una letra, sin Control ni nada, para lo que se
// hace todos los días. Valen con la pantalla quieta: escribiendo en una casilla
// o con una ventana abierta, la letra es letra.

export type Atajos = Partial<Record<string, () => void>>

type Entrada = { atajos: { current: Atajos }; pantalla: boolean }
let pila: Entrada[] = []

/**
 * Las teclas de una pantalla mandan sobre las de la app: en un ciclo, la G
 * anota el gasto de ese ciclo; en Inicio, pregunta de cuál.
 */
export function useAtajos(atajos: Atajos, { pantalla = true }: { pantalla?: boolean } = {}) {
  const ref = useRef(atajos)
  useEffect(() => {
    ref.current = atajos
  })
  useEffect(() => {
    const entrada: Entrada = { atajos: ref, pantalla }
    pila = [...pila, entrada]
    return () => {
      pila = pila.filter((e) => e !== entrada)
    }
  }, [pantalla])
}

function escribiendo(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || t.closest('input, textarea, select') != null)
}

/** La tecla, si es de atajo: una sola, sin Control, Alt ni Comando. */
export function teclaDeAtajo(e: KeyboardEvent): string | null {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return null
  if (e.key.length !== 1 || e.key === ' ') return null
  if (escribiendo(e.target) || hayHojaAbierta()) return null
  return e.key.toLowerCase()
}

export function buscarAtajo(tecla: string): (() => void) | undefined {
  const orden = [...pila.filter((e) => !e.pantalla), ...pila.filter((e) => e.pantalla)]
  for (let i = orden.length - 1; i >= 0; i--) {
    const f = orden[i].atajos.current[tecla]
    if (f) return f
  }
}

/** Va una vez, en el armazón de la app. */
export function useEscucharAtajos() {
  useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      const tecla = teclaDeAtajo(e)
      const f = tecla ? buscarAtajo(tecla) : undefined
      if (!f || e.repeat) return
      e.preventDefault()
      f()
    }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [])
}
