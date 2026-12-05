// Lo nuevo de la versión, en palabras del productor. Sale una vez en Inicio
// después de actualizar: con la 1.10 llegaron siete cosas nuevas y no había
// forma de enterarse. En Ajustes se puede volver a ver.

export const NOVEDADES = {
  version: '1.20',
  cosas: [
    'El teléfono y la computadora llevan la misma granja: en el teléfono, Ajustes, «Teléfono y computadora», toca «Crear el código de la granja»; en la computadora, «Tengo un código». Lo que anotes en uno sale en el otro, y sin señal se guarda y se manda cuando vuelve. La clave para leer facturas se pone en cada uno.',
    'En la computadora la app se acomoda a la pantalla: las secciones a la izquierda, Inicio y Reportes en columnas, y las hojas se abren como una ventana en el medio.',
    'Tablas, para revisar: los días, los gastos y las ventas de un ciclo —o de todos— en renglones, con los totales abajo. Se ordenan por cualquier columna, un clic en un renglón lo corrige y el ciclo se baja en Excel.',
    'Con el teclado: R anota el día, P un pesaje, G un gasto, V una venta y N un ciclo nuevo; del 1 al 7, cada sección. En una ventana, Enter guarda y Esc la cierra. Con ? las ves todas.',
  ],
}

const KEY = 'avicontrol.novedades'

// «1.11.0» y «1.11.3» son la misma: los arreglos no traen nada que contar.
export const versionCorta = (v: string) => v.split('.').slice(0, 2).join('.')

/**
 * Si toca mostrar lo nuevo: solo a quien ya llevaba datos con una versión
 * anterior. Quien estrena la app no tiene nada que comparar.
 */
export function tocaNovedades(vistas: string | null, hayDatos: boolean, version = NOVEDADES.version): boolean {
  return hayDatos && vistas !== version
}

export function leerNovedadesVistas(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function marcarNovedadesVistas(version = NOVEDADES.version) {
  try {
    localStorage.setItem(KEY, version)
  } catch {
    // Sin almacenamiento se vuelve a mostrar la próxima vez: no pasa nada.
  }
}
