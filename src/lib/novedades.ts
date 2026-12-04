// Lo nuevo de la versión, en palabras del productor. Sale una vez en Inicio
// después de actualizar: con la 1.10 llegaron siete cosas nuevas y no había
// forma de enterarse. En Ajustes se puede volver a ver.

export const NOVEDADES = {
  version: '1.19',
  cosas: [
    'Las facturas se leen con una foto: al anotar un gasto, «Leer la factura con una foto». Saca el alimento con su tipo y sus quintales y lo pone en el ciclo que lo está dando —el pre-inicio en el que acaba de recibir los pollitos, el crecimiento en el que va por el día 25—; lo demás va por categoría. Lo revisas y lo cambias antes de guardar.',
    'Al leerla avisa si esa factura ya se anotó, si el quintal subió o bajó desde la última compra y si el NCF o el RNC no cuadran. El ITBIS y el descuento se reparten y el flete va aparte, para que lo anotado sume lo que pagaste.',
    'Sin señal, la foto espera y se lee sola cuando vuelve; si cierras la hoja, la factura te espera en Inicio. Se lee con tu clave de la API de Claude —la misma de tu app de Facturas—, que se pone en Ajustes, en «Leer facturas».',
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
