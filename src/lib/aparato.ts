// Si esto es la computadora o el teléfono: por el ratón, no por el ancho. Una
// ventana angosta en la computadora sigue siendo la computadora, y un teléfono
// acostado sigue siendo el teléfono.
const CON_RATON = '(hover: hover) and (pointer: fine)'

export function enComputadora(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia(CON_RATON).matches
  } catch {
    return false
  }
}

/** «Toca» en el teléfono, «Haz clic en» con el ratón: «Toca un día…», «Haz clic en un día…». */
export const toca = () => (enComputadora() ? 'Haz clic en' : 'Toca')

/** «este teléfono» o «esta computadora». */
export const esteAparato = () => (enComputadora() ? 'esta computadora' : 'este teléfono')

/** El otro de la granja: «la computadora» desde el teléfono, «el teléfono» desde la computadora. */
export const elOtro = () => (enComputadora() ? 'el teléfono' : 'la computadora')
