// Lo nuevo de la versión, en palabras del productor. Sale una vez en Inicio
// después de actualizar: con la 1.10 llegaron siete cosas nuevas y no había
// forma de enterarse. En Ajustes se puede volver a ver.

export const NOVEDADES = {
  version: '1.21',
  // Cada una empieza por lo que es, hasta los dos puntos: la lista lo pone en
  // negrita, para que se lea de un vistazo antes de entrar en el detalle.
  cosas: [
    'Avisos en el teléfono: en la mañana, lo que toca ese día —vacunas, cambio de alimento, retiro, venta—; en la tarde, si falta anotar el día; y lo urgente en el momento, como el agua que bajó de golpe. Se activan en Ajustes, «Lo que te llega solo», con la granja conectada; en el iPhone, desde la app de la pantalla de inicio.',
    'El calor peligroso, un día antes: di una vez dónde está la granja e Inicio te avisa si hoy o mañana viene calor para la edad de tus pollos, a qué hora pega más, cuánto hará en el galpón y qué preparar.',
    'Dictar el día: arriba del registro, di o escribe cómo fue el día —«murieron 3 de calor, se dieron 9 sacos, 150 galones de agua, hizo 34 grados»— y cada número va a su casilla para que lo revises antes de guardar. Si dices «ayer» o «el sábado», va a ese día. Usa la clave de las facturas.',
    'Revisar el ciclo con IA: en la pestaña Hoy de cada ciclo, Claude compara lo anotado con el estándar y con tus polladas anteriores, y te dice qué va bien, qué vigilar y qué haría ya. Si quieres, te llega sola cada lunes.',
    'El ciclo en tu calendario y la copia en tu correo: las vacunas, los cambios de alimento, el retiro, la venta y los cobros salen como citas con alarma a las 7, y cada lunes te llega la copia de la granja, lista para restaurar. Los dos, en Ajustes, «Lo que te llega solo».',
    'Los gastos que se repiten, sin escribirlos otra vez: al empezar un ciclo, la pestaña Hoy te propone los del ciclo anterior —la cama, el gas, el flete—, e Inicio te recuerda los fijos del mes que faltan, como la luz.',
    'Los mensajes de WhatsApp, ya escritos: en «Te deben», «Cobrar por WhatsApp» lleva cada venta que te deben y el total; en la ficha del alimento, «Pedir por WhatsApp» lleva lo que falta comprar hasta la venta.',
    'La versión nueva se pone sola: al salir de la app o al abrirla, nunca con una hoja abierta ni mientras escribes.',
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
