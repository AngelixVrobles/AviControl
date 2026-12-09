// Lo nuevo de la versión, en palabras del productor. Sale una vez en Inicio
// después de actualizar: con la 1.10 llegaron siete cosas nuevas y no había
// forma de enterarse. En Ajustes se puede volver a ver.

export const NOVEDADES = {
  version: '1.21',
  cosas: [
    'Los avisos te llegan al teléfono: en la mañana, lo que toca ese día —vacunas, cambio de alimento, retiro, venta—; en la tarde, si falta anotar el día; y lo urgente, como el agua que bajó de golpe, en el momento. Con la granja conectada, en Ajustes, «Lo que te llega solo», toca «Activar los avisos». En el iPhone se activan desde la app de la pantalla de inicio.',
    'El calor peligroso se avisa el día antes: di una vez en Ajustes dónde está la granja, e Inicio te dice si hoy o mañana viene calor para la edad de los pollos, a qué hora llega lo peor, cuánto hará dentro del galpón y qué preparar desde antes.',
    'Dictar el día: arriba del registro del día, dilo o escríbelo con tus palabras —«murieron 3 de calor, se dieron 9 sacos, 150 galones de agua, hizo 34 grados»— y cada número va a su casilla. Lo revisas antes de guardar, y si dices «ayer» o «el sábado», va a ese día. Usa la misma clave de las facturas.',
    'Revisar el ciclo con IA: en la pestaña Hoy de cada ciclo, Claude mira lo anotado contra el estándar y contra tus polladas anteriores y te dice lo que va bien, lo que hay que vigilar y lo que haría ya. Si quieres, te llega sola cada lunes.',
    'El ciclo en tu calendario —vacunas, cambios de alimento, retiro, venta y cobros, con su alarma a las 7—, y cada lunes la copia completa de la granja en tu correo, lista para restaurar. Las dos cosas, en Ajustes, «Lo que te llega solo».',
    'Los gastos que se repiten se anotan con un toque: al empezar un ciclo, la pestaña Hoy te propone lo del ciclo anterior —la cama, el gas, el flete—, e Inicio te recuerda los fijos del mes que faltan, como la luz.',
    'Los mensajes de WhatsApp quedan escritos: en «Te deben», «Cobrar por WhatsApp» con cada venta que te deben y el total; en la ficha del alimento, «Pedir por WhatsApp» con lo que falta comprar hasta la venta.',
    'La versión nueva se pone sola cuando no estorba: al salir de la app o al abrirla, nunca con una hoja abierta ni mientras escribes.',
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
