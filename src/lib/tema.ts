// Cómo se ve la pantalla: automático (como el teléfono o la computadora),
// claro u oscuro. Se guarda en este aparato y no en la granja: cada quien ve
// su pantalla como le sirve, y el teléfono del galpón no cambia la oficina.

export type Tema = 'auto' | 'claro' | 'oscuro'

// La misma clave y los mismos fondos que el script de index.html, que pone el
// tema antes de pintar: sin él se vería un destello del otro al abrir.
export const CLAVE_TEMA = 'avicontrol.tema'
export const FONDO = { claro: '#F7F5EF', oscuro: '#101713' } as const

export function temaGuardado(valor: string | null): Tema {
  return valor === 'claro' || valor === 'oscuro' ? valor : 'auto'
}

export function leerTema(): Tema {
  try {
    return temaGuardado(localStorage.getItem(CLAVE_TEMA))
  } catch {
    return 'auto'
  }
}

/**
 * El color de la barra del navegador para un `<meta name="theme-color">`: el
 * del tema fijado o, en automático, el que dice su `media`.
 */
export function colorDeLaBarra(tema: Tema, media: string): string {
  if (tema !== 'auto') return FONDO[tema]
  return media.includes('dark') ? FONDO.oscuro : FONDO.claro
}

export function aplicarTema(tema: Tema) {
  // Sin transiciones mientras cambia: los botones las tienen y se quedaban un
  // instante con el color del otro tema, sobre el fondo ya cambiado.
  const quieto = document.createElement('style')
  quieto.textContent = '*,*::before,*::after{transition:none!important}'
  document.head.append(quieto)

  const raiz = document.documentElement
  if (tema === 'auto') delete raiz.dataset.tema
  else raiz.dataset.tema = tema
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = colorDeLaBarra(tema, meta.media)
  }

  // Leer un estilo obliga a calcular el cambio ya, todavía sin transiciones.
  void getComputedStyle(raiz).backgroundColor
  setTimeout(() => quieto.remove(), 1)
}

export function elegirTema(tema: Tema) {
  try {
    if (tema === 'auto') localStorage.removeItem(CLAVE_TEMA)
    else localStorage.setItem(CLAVE_TEMA, tema)
  } catch {
    // Sin almacenamiento vale mientras la app siga abierta.
  }
  aplicarTema(tema)
}
