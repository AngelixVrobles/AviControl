// SVG necesita el valor, no la clase de Tailwind, así que los tonos de las
// gráficas son las variables de los colores de la app y no sus hexes: así
// cambian con el tema, y en la hoja para imprimir salen en claro.
const de = (token: string) => `rgb(var(--c-${token}))`

export const TINTA = {
  serie: de('forest-500'), // la línea que es tuya
  guia: de('ink-faint'), // la referencia contra la que te mides
  aviso: de('clay'),
  texto: de('ink-soft'), // las notas
  reja: de('paper-sunken'),
  papel: de('paper-raised'),
}
