import { haceRato, num, plural } from './format'

// Lo que se le dice al productor de la sincronización: qué falló y cómo va.

export type ErrorSync =
  | 'sin_internet'
  | 'conexion'
  | 'sin_servidor'
  | 'sin_base'
  | 'no_existe'
  | 'codigo'
  | 'servidor'

export const MENSAJE_SYNC: Record<ErrorSync, string> = {
  sin_internet: 'Sin internet. Lo anotado se manda cuando vuelva la señal.',
  conexion: 'No se pudo llegar al servidor. Se intenta otra vez solo.',
  sin_servidor: 'El servidor de la granja todavía no está publicado.',
  sin_base: 'El servidor todavía no tiene su base de datos: conéctala en Vercel.',
  no_existe:
    'No hay ninguna granja con ese código. Revisa que esté bien copiado; si la acabas de crear, abre la app en el teléfono con internet para que suba los datos.',
  codigo: 'Ese código está incompleto: son 24 letras y números.',
  servidor: 'El servidor tuvo un problema. Se intenta otra vez más tarde.',
}

const cambios = (n: number) => `${num(n)} ${plural(n, 'cambio', 'cambios')}`

/** Cómo va la sincronización, en una línea, y de qué color se pinta. */
export function textoEstado({
  corriendo,
  error,
  pendientes,
  ultima,
  ahora = Date.now(),
}: {
  corriendo: boolean
  error?: ErrorSync
  pendientes: number
  ultima?: number
  ahora?: number
}): { texto: string; tono: 'ok' | 'espera' | 'mal' } {
  if (corriendo) return { texto: pendientes > 0 ? `Mandando ${cambios(pendientes)}…` : 'Sincronizando…', tono: 'espera' }
  if (error) {
    const falta = pendientes > 0 ? ` Faltan ${cambios(pendientes)} por mandar.` : ''
    return { texto: `${MENSAJE_SYNC[error]}${falta}`, tono: error === 'sin_internet' ? 'espera' : 'mal' }
  }
  if (pendientes > 0) return { texto: `${cambios(pendientes)} por mandar.`, tono: 'espera' }
  return { texto: ultima ? `Al día · ${haceRato(ultima, ahora)}` : 'Al día', tono: 'ok' }
}
