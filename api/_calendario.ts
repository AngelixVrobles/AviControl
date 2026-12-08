import type { Agenda } from './_servidor.js'

// La agenda como calendario (.ics): el iPhone, la Mac, Google y Outlook se
// suscriben a la dirección y lo vuelven a pedir solos. Cada cita conserva su
// id aunque cambie de día: si la venta calculada se mueve, la cita se mueve
// en vez de repetirse.

const escapar = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

const codificador = new TextEncoder()

/** Las líneas de un .ics no pasan de 75 bytes: lo que sobra sigue en la siguiente, con un espacio. */
function doblar(linea: string): string {
  if (codificador.encode(linea).length <= 75) return linea
  const partes: string[] = []
  let actual = ''
  let tam = 0
  for (const ch of linea) {
    const n = codificador.encode(ch).length
    if (tam + n > (partes.length ? 74 : 75)) {
      partes.push(actual)
      actual = ''
      tam = 0
    }
    actual += ch
    tam += n
  }
  partes.push(actual)
  return partes.join('\r\n ')
}

const sinGuiones = (iso: string) => iso.replaceAll('-', '')
const diaSiguiente = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
/** «20261208T183000Z». */
const sello = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export function armarIcs(agenda: Pick<Agenda, 'granja' | 'zona' | 'eventos'>, ahora: Date): string {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AviControl//Agenda de la granja//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapar(`AviControl · ${agenda.granja}`)}`,
    `X-WR-TIMEZONE:${agenda.zona}`,
    // Cada hora, a quien haga caso: el iPhone usa lo que se elija en Ajustes.
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ]
  for (const e of agenda.eventos) {
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@avicontrol`,
      `DTSTAMP:${sello(ahora)}`,
      `DTSTART;VALUE=DATE:${sinGuiones(e.fecha)}`,
      `DTEND;VALUE=DATE:${sinGuiones(diaSiguiente(e.fecha))}`,
      `SUMMARY:${escapar(e.titulo)}`,
      ...(e.detalle ? [`DESCRIPTION:${escapar(e.detalle)}`] : []),
      // Todo el día, sin ocupar el día.
      'TRANSP:TRANSPARENT',
      // La alarma, a las 7 de la mañana de ese día.
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapar(e.titulo)}`,
      'TRIGGER;RELATED=START:PT7H',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lineas.push('END:VCALENDAR')
  return lineas.map(doblar).join('\r\n') + '\r\n'
}
