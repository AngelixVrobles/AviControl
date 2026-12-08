import webpush from 'web-push'
import type { Consulta } from './sync.js'
import { leerAgenda, primeraVez, sha256 } from './_servidor.js'

// Los avisos al teléfono y a la PC: Web Push, firmado con las claves VAPID del
// servidor. Las claves se crean solas la primera vez y se guardan en la base:
// no hay que configurar nada en Vercel para tener avisos.

export interface Aviso {
  titulo: string
  cuerpo: string
  /** Lo que se abre al tocarlo. */
  url?: string
  /** Un aviso nuevo con la misma etiqueta reemplaza al anterior. */
  etiqueta?: string
}

export interface Suscripcion {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export type Resultado = 'ok' | 'vencida' | 'fallo'
/** Manda un aviso a un aparato. En las pruebas es otro. */
export type Mandador = (s: Suscripcion, aviso: Aviso) => Promise<Resultado>

export interface ClavesVapid {
  publica: string
  privada: string
}

export async function clavesVapid(q: Consulta): Promise<ClavesVapid> {
  const leer = async () => {
    const [f] = await q(`SELECT valor FROM servidor WHERE clave = 'vapid'`, [])
    return f ? (JSON.parse(String(f.valor)) as ClavesVapid) : undefined
  }
  const ya = await leer()
  if (ya) return ya
  // Dos arranques a la vez: se queda la que llegó primero.
  const { publicKey, privateKey } = webpush.generateVAPIDKeys()
  await q(`INSERT INTO servidor (clave, valor) VALUES ('vapid', $1) ON CONFLICT DO NOTHING`, [
    JSON.stringify({ publica: publicKey, privada: privateKey }),
  ])
  return (await leer())!
}

/** Con quién se firma: la dirección de la app. Apple no acepta un correo inventado. */
export function mandadorWebPush(claves: ClavesVapid, sujeto: string): Mandador {
  return async (s, aviso) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(aviso), {
        vapidDetails: { subject: sujeto, publicKey: claves.publica, privateKey: claves.privada },
        // Si el teléfono está apagado, el aviso espera hasta medio día.
        TTL: 12 * 3600,
        urgency: 'high',
      })
      return 'ok'
    } catch (e) {
      const estado = (e as { statusCode?: number }).statusCode
      if (estado === 404 || estado === 410) return 'vencida'
      console.error('aviso', estado, (e as Error).message)
      return 'fallo'
    }
  }
}

/** Los aparatos que se pueden suscribir por granja: más es un error o un abuso. */
const MAX_APARATOS = 10

const base64url = (v: unknown, max: number) => typeof v === 'string' && /^[\w-]+=*$/.test(v) && v.length <= max

/** La suscripción como la manda el navegador, revisada. */
export async function leerSuscripcion(v: unknown): Promise<Suscripcion | undefined> {
  if (!v || typeof v !== 'object') return undefined
  const s = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (typeof s.endpoint !== 'string' || s.endpoint.length > 2048) return undefined
  let url: URL
  try {
    url = new URL(s.endpoint)
  } catch {
    return undefined
  }
  if (url.protocol !== 'https:' || !base64url(s.keys?.p256dh, 200) || !base64url(s.keys?.auth, 100)) return undefined
  return { id: await sha256(s.endpoint), endpoint: s.endpoint, p256dh: s.keys!.p256dh as string, auth: s.keys!.auth as string }
}

export async function suscribir(q: Consulta, granja: string, s: Suscripcion) {
  await q(
    `INSERT INTO avisos (id, granja, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET granja = EXCLUDED.granja, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, creado = now()`,
    [s.id, granja, s.endpoint, s.p256dh, s.auth],
  )
  // Los más viejos se van si son demasiados.
  await q(
    `DELETE FROM avisos WHERE granja = $1 AND id NOT IN (
       SELECT id FROM avisos WHERE granja = $1 ORDER BY creado DESC LIMIT ${MAX_APARATOS})`,
    [granja],
  )
}

export async function desuscribir(q: Consulta, granja: string, id: string) {
  await q('DELETE FROM avisos WHERE granja = $1 AND id = $2', [granja, id])
}

/**
 * Manda el aviso a los aparatos de la granja, menos `excepto` —el que lo
 * causó, que ya lo está viendo—. Los que ya no existen se borran. Devuelve a
 * cuántos llegó.
 */
export async function avisarGranja(
  q: Consulta,
  granja: string,
  aviso: Aviso,
  mandar: Mandador,
  { excepto, solo }: { excepto?: string | null; solo?: string } = {},
): Promise<number> {
  const filas = await q('SELECT id, endpoint, p256dh, auth FROM avisos WHERE granja = $1', [granja])
  const aparatos = filas
    .map((f) => ({ id: String(f.id), endpoint: String(f.endpoint), p256dh: String(f.p256dh), auth: String(f.auth) }))
    .filter((s) => s.id !== excepto && (!solo || s.id === solo))
  const resultados = await Promise.all(aparatos.map((s) => mandar(s, aviso)))
  const vencidas = aparatos.filter((_, i) => resultados[i] === 'vencida').map((s) => s.id)
  if (vencidas.length) await q('DELETE FROM avisos WHERE id = ANY($1)', [vencidas])
  return resultados.filter((r) => r === 'ok').length
}

/**
 * Lo urgente de la agenda que se acaba de recibir y no se había avisado: a los
 * otros aparatos de la granja, en el momento. `excepto` es el que lo anotó.
 */
export async function avisarUrgentes(
  q: Consulta,
  granja: string,
  datos: unknown,
  mandar: () => Promise<Mandador>,
  excepto?: string | null,
): Promise<number> {
  const agenda = leerAgenda(datos)
  if (!agenda?.urgentes.length) return 0
  let hay: Record<string, unknown>[]
  try {
    hay = await q('SELECT 1 FROM avisos WHERE granja = $1 LIMIT 1', [granja])
  } catch {
    // Sin la tabla, nadie ha pedido avisos todavía.
    return 0
  }
  if (!hay.length) return 0
  const nuevos = []
  for (const u of agenda.urgentes) if (await primeraVez(q, granja, `urgente:${u.clave}`)) nuevos.push(u)
  if (!nuevos.length) return 0
  const m = await mandar()
  let n = 0
  for (const u of nuevos)
    n += await avisarGranja(
      q,
      granja,
      { titulo: 'Urgente en la granja', cuerpo: u.texto, url: u.url ?? '/', etiqueta: u.clave },
      m,
      { excepto },
    )
  return n
}
