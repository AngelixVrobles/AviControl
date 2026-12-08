import { ZONA, agendaDe, codigoDe, granjaDe, json, responder, sha256 } from './_servidor.js'
import { armarIcs } from './_calendario.js'

// El calendario de la granja. La app lo pide con el código y recibe un enlace
// que sirve sin el código: el calendario del iPhone o de Google no sabe
// mandarlo, y el enlace no deja ver ni cambiar nada más que las citas. Sale
// siempre el mismo para la granja, y en la base se guarda su hash.

/** El enlace de la granja: del código, para que sea siempre el mismo. */
export async function tokenCalendario(codigo: string): Promise<string> {
  return (await sha256(`avicontrol-calendario:${codigo}`)).slice(0, 40)
}

export function POST(request: Request): Promise<Response> {
  return responder(async (q) => {
    const granja = await granjaDe(q, request)
    const token = await tokenCalendario(codigoDe(request))
    await q('INSERT INTO calendarios (token, granja) VALUES ($1, $2) ON CONFLICT (token) DO NOTHING', [
      await sha256(token),
      granja,
    ])
    return json({ token })
  })
}

export function GET(request: Request): Promise<Response> {
  return responder(async (q) => {
    const t = new URL(request.url).searchParams.get('t') ?? ''
    const [f] = /^[0-9a-f]{40}$/.test(t)
      ? await q('SELECT granja FROM calendarios WHERE token = $1', [await sha256(t)])
      : []
    if (!f) return json({ error: 'no_existe' }, 404)
    // Sin agenda todavía —la app no ha sincronizado desde que se actualizó—,
    // un calendario vacío: la suscripción queda hecha y se llena sola.
    const agenda = (await agendaDe(q, String(f.granja))) ?? { granja: 'la granja', zona: ZONA, eventos: [] }
    return new Response(armarIcs(agenda, new Date()), {
      headers: {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': 'inline; filename="avicontrol.ics"',
        'cache-control': 'no-store',
      },
    })
  })
}
