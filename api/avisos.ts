import { ErrorSync } from './sync.js'
import { granjaDe, json, leerCuerpo, responder } from './_servidor.js'
import { avisarGranja, clavesVapid, desuscribir, leerSuscripcion, mandadorWebPush, suscribir } from './_push.js'

// Los avisos al teléfono y a la PC. La app pide la clave con que el servidor
// firma, se suscribe con el código de la granja y puede quitarse. También dice
// qué tiene puesto el servidor en Vercel: el correo y la clave de la API.

export function GET(): Promise<Response> {
  return responder(async (q) =>
    json({
      clave: (await clavesVapid(q)).publica,
      correo: !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD),
      ia: !!process.env.ANTHROPIC_API_KEY,
    }),
  )
}

/** El primero, para ver que llegan. */
const PRUEBA = {
  titulo: 'Avisos activados',
  cuerpo: 'Así te llegan los de la granja: en la mañana, lo que toca ese día; en la tarde, si falta anotar el día.',
  url: '/ajustes',
  etiqueta: 'prueba',
}

export function POST(request: Request): Promise<Response> {
  return responder(async (q) => {
    const granja = await granjaDe(q, request)
    const cuerpo = await leerCuerpo(request)
    const s = await leerSuscripcion(cuerpo.suscripcion)
    if (!s) throw new ErrorSync(400, 'invalido')
    await suscribir(q, granja, s)
    const probado =
      cuerpo.probar === true
        ? await avisarGranja(q, granja, PRUEBA, mandadorWebPush(await clavesVapid(q), new URL(request.url).origin), {
            solo: s.id,
          })
        : 0
    return json({ id: s.id, probado })
  })
}

export function DELETE(request: Request): Promise<Response> {
  return responder(async (q) => {
    const granja = await granjaDe(q, request)
    const { id } = await leerCuerpo(request)
    if (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id)) throw new ErrorSync(400, 'invalido')
    await desuscribir(q, granja, id)
    return json({ ok: true })
  })
}
