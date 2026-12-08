import nodemailer from 'nodemailer'
import Anthropic from '@anthropic-ai/sdk'
import type { Consulta } from './sync.js'
import type { RevisionPendiente } from './_servidor.js'

// Lo del lunes: la copia de la granja al correo y la revisión de la semana
// con IA. El correo sale de un Gmail con una contraseña de aplicación; la
// revisión, con la clave de la API de Claude puesta en Vercel.

// ---------------------------------------------------------------------------
// La copia

/** Lo que guarda la copia, en el formato que Ajustes sabe restaurar. */
export const TABLAS_RESPALDO = [
  'lotes',
  'registros',
  'gastos',
  'ingresos',
  'pesajes',
  'aplicaciones',
  'deudas',
  'abonos',
  'entregas',
] as const

/** El mismo número que el de la app (src/db/respaldo.ts): una prueba lo vigila. */
export const VERSION_RESPALDO = 4

export interface Respaldo {
  json: string
  cuenta: Record<(typeof TABLAS_RESPALDO)[number], number>
}

export async function armarRespaldo(q: Consulta, granja: string, ahora: Date): Promise<Respaldo> {
  const filas = await q(
    `SELECT tabla, datos FROM filas WHERE granja = $1 AND datos IS NOT NULL AND (tabla = ANY($2) OR tabla = 'ajustes')`,
    [granja, [...TABLAS_RESPALDO]],
  )
  const tablas = Object.fromEntries(TABLAS_RESPALDO.map((t) => [t, [] as Record<string, unknown>[]])) as Record<
    (typeof TABLAS_RESPALDO)[number],
    Record<string, unknown>[]
  >
  let settings: Record<string, unknown> | undefined
  for (const f of filas) {
    const datos = (typeof f.datos === 'string' ? JSON.parse(f.datos) : f.datos) as Record<string, unknown>
    if (f.tabla === 'ajustes') settings = datos
    else tablas[f.tabla as (typeof TABLAS_RESPALDO)[number]]?.push(datos)
  }
  // Como las guarda el teléfono: por número.
  for (const t of TABLAS_RESPALDO) tablas[t].sort((a, b) => Number(a.id ?? 0) - Number(b.id ?? 0))
  const respaldo = { version: VERSION_RESPALDO, exportado: ahora.toISOString(), settings, ...tablas }
  return {
    json: JSON.stringify(respaldo, null, 2),
    cuenta: Object.fromEntries(TABLAS_RESPALDO.map((t) => [t, tablas[t].length])) as Respaldo['cuenta'],
  }
}

// ---------------------------------------------------------------------------
// El correo

export interface Correo {
  para: string
  asunto: string
  texto: string
  html: string
  adjunto?: { nombre: string; contenido: string }
}

/** Manda un correo. En las pruebas es otro. */
export type Cartero = (c: Correo) => Promise<void>

export function carteroGmail(usuario: string, clave: string): Cartero {
  const transporte = nodemailer.createTransport({
    service: 'gmail',
    // La contraseña de aplicación se copia con espacios: «abcd efgh ijkl mnop».
    auth: { user: usuario, pass: clave.replace(/\s+/g, '') },
  })
  return async (c) => {
    await transporte.sendMail({
      from: `AviControl <${usuario}>`,
      to: c.para,
      subject: c.asunto,
      text: c.texto,
      html: c.html,
      attachments: c.adjunto
        ? [{ filename: c.adjunto.nombre, content: c.adjunto.contenido, contentType: 'application/json' }]
        : [],
    })
  }
}

// ---------------------------------------------------------------------------
// La revisión con IA

export interface PuntoRevision {
  tipo: 'bien' | 'ojo' | 'hacer'
  texto: string
}

export interface ResultadoRevision {
  titular: string
  puntos: PuntoRevision[]
}

/** Revisa un ciclo. En las pruebas es otro. */
export type Revisor = (r: RevisionPendiente, esquema: Record<string, unknown>) => Promise<ResultadoRevision | undefined>

const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')

/** Lo que volvió, revisado como en la app: sin titular no hay revisión, y como mucho cinco puntos. */
export function leerResultado(raw: unknown): ResultadoRevision | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const titular = limpio(o.titular, 240)
  if (!titular) return undefined
  const puntos = (Array.isArray(o.puntos) ? o.puntos : [])
    .flatMap((p): PuntoRevision[] => {
      if (!p || typeof p !== 'object') return []
      const { tipo, texto } = p as Record<string, unknown>
      const t = limpio(texto, 600)
      return t && (tipo === 'bien' || tipo === 'ojo' || tipo === 'hacer') ? [{ tipo, texto: t }] : []
    })
    .slice(0, 5)
  return { titular, puntos }
}

export const MODELO_REVISION = 'claude-opus-5-5'

export function revisorClaude(apiKey: string, modelo = MODELO_REVISION): Revisor {
  // Menos de los cinco minutos que tiene la función, con un reintento.
  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 })
  return async (r, esquema) => {
    const res = await client.messages.create({
      model: modelo,
      max_tokens: 16000,
      messages: [{ role: 'user', content: r.instrucciones }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: esquema } },
    })
    if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return undefined
    const texto = res.content
      .filter((b) => b.type === 'text')
      .map((b) => (b as { text: string }).text)
      .join('')
    try {
      return leerResultado(JSON.parse(texto))
    } catch {
      return undefined
    }
  }
}
