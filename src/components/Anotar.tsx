import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from './confirm'
import { ElegirCiclo } from './ElegirCiclo'
import { useLotes } from '../lib/hooks'

// Anotar desde fuera del ciclo: el botón de abajo en el teléfono, el de la
// barra en la computadora y las teclas R, P, G y V. Con un ciclo en curso va
// directo a él; con dos o más pregunta en cuál.

export type QueAnotar = 'registro' | 'pesaje' | 'gasto' | 'ingreso'

/** La dirección que abre la hoja en el ciclo. `?reg=1` es la de siempre, la del día. */
export function enlaceAnotar(loteId: number, que: QueAnotar): string {
  return que === 'registro' ? `/lotes/${loteId}?reg=1` : `/lotes/${loteId}?hoja=${que}`
}

export function useAnotar() {
  const nav = useNavigate()
  const activos = useLotes('activo')
  const [elegir, setElegir] = useState<QueAnotar>()
  // La pregunta se queda mientras la hoja se va.
  const [visto, setVisto] = useState<QueAnotar>('registro')
  if (elegir && elegir !== visto) setVisto(elegir)

  function anotar(que: QueAnotar = 'registro') {
    if (!activos) return
    if (!activos.length) {
      if (que === 'registro') nav('/lotes/nuevo')
      else toast('No hay ciclos en curso.')
      return
    }
    if (activos.length === 1) return nav(enlaceAnotar(activos[0].id, que))
    // Con dos ciclos o más se pregunta en cuál. Antes llevaba a la lista, y
    // había que abrir el ciclo y buscar dónde se anotaba el día.
    setElegir(que)
  }

  const hoja = (
    <ElegirCiclo
      open={elegir != null}
      que={visto}
      lotes={activos ?? []}
      onClose={() => setElegir(undefined)}
      onElegir={(id) => {
        setElegir(undefined)
        nav(enlaceAnotar(id, visto))
      }}
    />
  )

  return { anotar, hoja }
}
