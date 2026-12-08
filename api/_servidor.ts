import { neon } from '@neondatabase/serverless'
import { CREAR_TABLAS, ErrorSync, idDeGranja, revisarCodigo, type Consulta } from './sync.js'

// Lo que comparten los avisos, el calendario y las tareas de cada día. Los
// archivos que empiezan con _ no son direcciones del servidor: Vercel no los
// publica.

// Con la base de Neon conectada al proyecto en Vercel, la dirección llega en
// una de estas variables.
const direccion = () => process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.NEON_DATABASE_URL

export function conectar(): Consulta | undefined {
  const url = direccion()
  if (!url) return undefined
  const sql = neon(url)
  return (texto, params) => sql.query(texto, params) as Promise<Record<string, unknown>[]>
}

export const CREAR_TABLAS_AVISOS = [
  // Cada teléfono o PC que pidió avisos. El id es el hash de su dirección.
  `CREATE TABLE IF NOT EXISTS avisos (
    id text PRIMARY KEY,
    granja text NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    creado timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS avisos_por_granja ON avisos (granja)`,
  // Lo que ya se hizo: el aviso de la mañana de un día, lo urgente ya avisado.
  `CREATE TABLE IF NOT EXISTS hechos (
    granja text NOT NULL,
    clave text NOT NULL,
    creado timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (granja, clave)
  )`,
  // El calendario de cada granja, por el hash de su enlace.
  `CREATE TABLE IF NOT EXISTS calendarios (
    token text PRIMARY KEY,
    granja text NOT NULL,
    creado timestamptz NOT NULL DEFAULT now()
  )`,
  // Lo del servidor mismo: las claves con que firma los avisos.
  `CREATE TABLE IF NOT EXISTS servidor (
    clave text PRIMARY KEY,
    valor text NOT NULL
  )`,
]

let listas = false

/** Las tablas, por si la base es nueva. Una vez por arranque de la función. */
export async function asegurarTablas(q: Consulta) {
  if (listas) return
  for (const s of [...CREAR_TABLAS, ...CREAR_TABLAS_AVISOS]) await q(s, [])
  listas = true
}

export async function sha256(texto: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

/**
 * Corre `f` con la base lista. Los errores conocidos vuelven como en
 * /api/sync —{ error: 'codigo' }—; los otros, como «servidor».
 */
export async function responder(f: (q: Consulta) => Promise<Response>): Promise<Response> {
  const q = conectar()
  if (!q) return json({ error: 'sin_base' }, 503)
  try {
    await asegurarTablas(q)
    return await f(q)
  } catch (e) {
    if (e instanceof ErrorSync) return json({ error: e.codigo }, e.estado)
    console.error(e)
    return json({ error: 'servidor' }, 500)
  }
}

/** El código de la granja que viene en la llamada. */
export const codigoDe = (request: Request) => revisarCodigo(request.headers.get('authorization'))

/** La granja de la llamada, que tiene que existir: un código mal escrito no crea nada. */
export async function granjaDe(q: Consulta, request: Request): Promise<string> {
  const granja = await idDeGranja(codigoDe(request))
  const [f] = await q('SELECT 1 FROM granjas WHERE id = $1', [granja])
  if (!f) throw new ErrorSync(404, 'no_existe')
  return granja
}

export async function leerCuerpo(request: Request): Promise<Record<string, unknown>> {
  let v: unknown
  try {
    v = await request.json()
  } catch {
    throw new ErrorSync(400, 'invalido')
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ErrorSync(400, 'invalido')
  return v as Record<string, unknown>
}

/** La primera vez que se pide hacer `clave` en la granja: las siguientes, ya estaba hecho. */
export async function primeraVez(q: Consulta, granja: string, clave: string): Promise<boolean> {
  const r = await q(
    'INSERT INTO hechos (granja, clave) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING clave',
    [granja, clave],
  )
  return r.length > 0
}

// ---------------------------------------------------------------------------
// Las fechas, en la hora de la granja

export const ZONA = 'America/Santo_Domingo'

/** El día en la granja: a las 9 de la noche de aquí, en Londres ya es mañana. */
export function hoyEn(zona: string | undefined, ahora: Date): string {
  const formato = (z: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)
  try {
    return formato(zona || ZONA)
  } catch {
    return formato(ZONA)
  }
}

const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
/** Días de `desde` a `hasta`, negativo si `hasta` es antes. */
export const diasEntre = (desde: string, hasta: string) => Math.round((utc(hasta) - utc(desde)) / 86_400_000)
export const esLunes = (iso: string) => new Date(utc(iso)).getUTCDay() === 1

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

/** «lunes 7 de diciembre». */
export function fechaEnPalabras(iso: string): string {
  const d = new Date(utc(iso))
  return `${DIAS_SEMANA[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`
}

// ---------------------------------------------------------------------------
// La agenda que sube la app

export interface EventoAgenda {
  id: string
  fecha: string
  titulo: string
  detalle?: string
  avisos?: Record<string, string>
}

export interface RevisionPendiente {
  loteId: number
  nombre: string
  dia: number
  instrucciones: string
}

export interface Agenda {
  hoy: string
  zona: string
  granja: string
  eventos: EventoAgenda[]
  urgentes: { clave: string; texto: string; url?: string }[]
  ciclos: { id: number; nombre: string; fechaInicio: string }[]
  correo?: string
  revisiones: RevisionPendiente[]
  esquemaRevision?: Record<string, unknown>
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const texto = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : undefined)
const esFecha = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** La agenda como la mandó la app, revisada: lo que no tiene la forma se deja fuera. */
export function leerAgenda(datos: unknown): Agenda | undefined {
  let d = datos
  try {
    if (typeof d === 'string') d = JSON.parse(d)
  } catch {
    return undefined
  }
  if (!esObjeto(d) || d.v !== 1 || !esFecha(d.hoy)) return undefined
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter(esObjeto) : [])
  const eventos = lista(d.eventos).flatMap((e): EventoAgenda[] => {
    const id = texto(e.id, 120)
    const titulo = texto(e.titulo, 200)
    if (!id || !titulo || !esFecha(e.fecha)) return []
    const avisos = esObjeto(e.avisos)
      ? Object.fromEntries(
          Object.entries(e.avisos).filter((x): x is [string, string] => esFecha(x[0]) && typeof x[1] === 'string'),
        )
      : undefined
    return [{ id, fecha: e.fecha, titulo, detalle: texto(e.detalle, 1000), avisos }]
  })
  const correo = texto(d.correo, 200)?.trim()
  return {
    hoy: d.hoy,
    zona: texto(d.zona, 60) || ZONA,
    granja: texto(d.granja, 80) || 'la granja',
    eventos,
    urgentes: lista(d.urgentes).flatMap((u) => {
      const clave = texto(u.clave, 120)
      const t = texto(u.texto, 300)
      return clave && t ? [{ clave, texto: t, url: texto(u.url, 200) }] : []
    }),
    ciclos: lista(d.ciclos).flatMap((c) =>
      typeof c.id === 'number' && esFecha(c.fechaInicio) ? [{ id: c.id, nombre: texto(c.nombre, 80) ?? '', fechaInicio: c.fechaInicio }] : [],
    ),
    correo: correo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) ? correo : undefined,
    revisiones: lista(d.revisiones)
      .flatMap((r) =>
        typeof r.loteId === 'number' && typeof r.dia === 'number' && typeof r.instrucciones === 'string'
          ? [{ loteId: r.loteId, nombre: texto(r.nombre, 80) ?? '', dia: r.dia, instrucciones: r.instrucciones.slice(0, 40_000) }]
          : [],
      )
      .slice(0, 5),
    esquemaRevision: esObjeto(d.esquemaRevision) ? d.esquemaRevision : undefined,
  }
}

/** Las granjas que tienen agenda, con la suya. */
export async function agendas(q: Consulta, soloConAvisos = false): Promise<{ granja: string; agenda: Agenda }[]> {
  const filas = await q(
    `SELECT f.granja, f.datos FROM filas f
     WHERE f.tabla = 'agenda' AND f.id = 'granja' AND f.datos IS NOT NULL
     ${soloConAvisos ? 'AND EXISTS (SELECT 1 FROM avisos a WHERE a.granja = f.granja)' : ''}`,
    [],
  )
  return filas.flatMap((f) => {
    const agenda = leerAgenda(f.datos)
    return agenda ? [{ granja: String(f.granja), agenda }] : []
  })
}

export async function agendaDe(q: Consulta, granja: string): Promise<Agenda | undefined> {
  const [f] = await q(`SELECT datos FROM filas WHERE granja = $1 AND tabla = 'agenda' AND id = 'granja'`, [granja])
  return f ? leerAgenda(f.datos) : undefined
}
