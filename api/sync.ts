import { neon } from '@neondatabase/serverless'

// El servidor de la granja: guarda la última versión de cada fila y le dice a
// cada teléfono o PC lo que cambió desde la última vez que preguntó. No sabe
// nada de pollos: guarda filas.
//
// Cada envío le pone a sus filas los números que siguen en la granja, y los
// envíos de una granja van uno detrás de otro (el primero aparta la fila de la
// granja hasta terminar). Así, quien ya bajó hasta el 120 sabe que todo lo que
// cambió después tiene un número mayor: nunca aparece un 119 tarde.
//
// La granja se conoce por el hash de su código: el código no se guarda.

export const TABLAS = [
  'lotes',
  'registros',
  'gastos',
  'ingresos',
  'pesajes',
  'aplicaciones',
  'deudas',
  'abonos',
  'entregas',
  'ajustes',
  // Lo que arma la app para los avisos, el calendario y el lunes.
  'agenda',
  // La revisión con IA de cada ciclo: la de la app y la del lunes.
  'revisiones',
] as const

/** Filas que se reciben por envío: lo que manda la app cabe de sobra en lo que acepta Vercel. */
export const MAX_ENVIO = 500
/** Filas que se bajan por respuesta: con más, la app vuelve a pedir. */
export const MAX_BAJADA = 1000

export interface FilaEnviada {
  tabla: string
  id: string
  /** La fila entera, o null si se borró. */
  datos: Record<string, unknown> | null
}

export interface FilaBajada extends FilaEnviada {
  /** El número del cambio en la granja. */
  v: number
}

export interface Respuesta {
  cambios: FilaBajada[]
  /** Hasta dónde quedó al día quien pregunta. */
  cursor: number
  /** Si quedan cambios por bajar. */
  mas: boolean
  /**
   * Cuándo se creó la granja en esta base. Si cambia, o si la app ya había
   * bajado más de lo que hay, la base se perdió o es otra: hay que mandarlo
   * todo otra vez y bajar desde el principio.
   */
  serie: number
  reiniciada?: boolean
}

export type CodigoError = 'invalido' | 'codigo' | 'no_existe' | 'sin_base' | 'servidor' | 'metodo'

export class ErrorSync extends Error {
  readonly estado: number
  readonly codigo: CodigoError
  constructor(estado: number, codigo: CodigoError) {
    super(codigo)
    this.estado = estado
    this.codigo = codigo
  }
}

/** Una consulta con $1, $2…: la base de Neon en Vercel, o una en memoria en las pruebas. */
export type Consulta = (texto: string, params: unknown[]) => Promise<Record<string, unknown>[]>

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Lo que manda la app, revisado: nada que no sea una fila de una tabla conocida entra a la base. */
export function revisarCuerpo(cuerpo: unknown): { desde: number; cambios: FilaEnviada[] } {
  if (!esObjeto(cuerpo)) throw new ErrorSync(400, 'invalido')
  const desde = cuerpo.desde ?? 0
  const cambios = cuerpo.cambios ?? []
  if (typeof desde !== 'number' || !Number.isSafeInteger(desde) || desde < 0) throw new ErrorSync(400, 'invalido')
  if (!Array.isArray(cambios) || cambios.length > MAX_ENVIO) throw new ErrorSync(400, 'invalido')
  // Si una fila viene dos veces, vale la última.
  const porClave = new Map<string, FilaEnviada>()
  for (const c of cambios) {
    if (
      !esObjeto(c) ||
      !(TABLAS as readonly unknown[]).includes(c.tabla) ||
      typeof c.id !== 'string' ||
      !/^[\w-]{1,40}$/.test(c.id) ||
      !(c.datos === null || esObjeto(c.datos))
    )
      throw new ErrorSync(400, 'invalido')
    const fila = { tabla: c.tabla as string, id: c.id, datos: c.datos as FilaEnviada['datos'] }
    porClave.delete(`${fila.tabla}:${fila.id}`)
    porClave.set(`${fila.tabla}:${fila.id}`, fila)
  }
  return { desde, cambios: [...porClave.values()] }
}

/** El código, como lo manda la app: 24 letras de Crockford. */
export function revisarCodigo(autorizacion: string | null | undefined): string {
  const codigo = /^Bearer\s+([0-9A-Z]+)$/i.exec(autorizacion?.trim() ?? '')?.[1]?.toUpperCase()
  if (!codigo || !/^[0-9A-HJKMNP-TV-Z]{24}$/.test(codigo)) throw new ErrorSync(401, 'codigo')
  return codigo
}

export async function idDeGranja(codigo: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`avicontrol:${codigo}`))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const CREAR_TABLAS = [
  `CREATE TABLE IF NOT EXISTS granjas (
    id text PRIMARY KEY,
    version bigint NOT NULL DEFAULT 0,
    creada timestamptz NOT NULL DEFAULT now(),
    usada timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS filas (
    granja text NOT NULL,
    tabla text NOT NULL,
    id text NOT NULL,
    version bigint NOT NULL,
    datos jsonb,
    PRIMARY KEY (granja, tabla, id)
  )`,
  `CREATE INDEX IF NOT EXISTS filas_por_version ON filas (granja, version)`,
]

// Una sola sentencia: aparta la granja (o la crea), toma los números que
// siguen y guarda las filas. Si algo falla, no queda nada a medias.
const ENVIAR = `
WITH g AS (
  INSERT INTO granjas AS g (id, version) VALUES ($1, $2::bigint)
  ON CONFLICT (id) DO UPDATE SET version = g.version + EXCLUDED.version, usada = now()
  RETURNING g.version
), e AS (
  SELECT * FROM jsonb_to_recordset($3::jsonb) AS e(tabla text, id text, datos jsonb, n int)
), f AS (
  INSERT INTO filas (granja, tabla, id, version, datos)
  SELECT $1, e.tabla, e.id, g.version - $2 + e.n, e.datos FROM e, g
  ON CONFLICT (granja, tabla, id) DO UPDATE SET version = EXCLUDED.version, datos = EXCLUDED.datos
)
SELECT version::float8 AS hasta FROM g`

// Lo que cambió desde `desde`, menos lo que se acaba de recibir de quien
// pregunta. Sin la granja no sale ninguna fila; con ella, al menos una.
const BAJAR = `
SELECT g.version::float8 AS gv, (extract(epoch FROM g.creada) * 1000)::float8 AS serie,
  f.tabla, f.id, f.version::float8 AS v, f.datos
FROM granjas g
LEFT JOIN LATERAL (
  SELECT tabla, id, version, datos FROM filas
  WHERE granja = g.id AND version > $2 AND NOT (version > $3 AND version <= $4)
  ORDER BY version
  LIMIT $5
) f ON true
WHERE g.id = $1
ORDER BY f.version`

const leerJson = (v: unknown) => (typeof v === 'string' ? (JSON.parse(v) as unknown) : v)

// La primera vez, en una base recién creada, todavía no hay tablas.
const faltaTabla = (e: unknown) => (e as { code?: string })?.code === '42P01' || /does not exist/.test(String(e))

async function conTablas<T>(q: Consulta, f: () => Promise<T>): Promise<T> {
  try {
    return await f()
  } catch (e) {
    if (!faltaTabla(e)) throw e
    for (const s of CREAR_TABLAS) await q(s, [])
    return f()
  }
}

/**
 * Recibe lo que manda la app y le devuelve lo que no tiene. Sin cambios que
 * mandar, la granja tiene que existir: así una PC con el código mal escrito no
 * crea una granja vacía.
 */
export async function sincronizar(
  q: Consulta,
  granja: string,
  desde: number,
  cambios: FilaEnviada[],
  limite = MAX_BAJADA,
): Promise<Respuesta> {
  let antes = 0
  let hasta = 0
  if (cambios.length) {
    const filas = cambios.map((c, i) => ({ ...c, n: i + 1 }))
    const [r] = await conTablas(q, () => q(ENVIAR, [granja, filas.length, JSON.stringify(filas)]))
    hasta = Number(r.hasta)
    antes = hasta - filas.length
  }
  const filas = await conTablas(q, () => q(BAJAR, [granja, desde, antes, hasta, limite]))
  if (!filas.length) throw new ErrorSync(404, 'no_existe')
  const gv = Number(filas[0].gv)
  const serie = Number(filas[0].serie)
  // Lo que esta app ya bajó no está en el servidor: se perdió la base o se
  // creó otra. Que lo mande todo y baje desde el principio.
  if (desde > gv) return { cambios: [], cursor: 0, mas: false, serie, reiniciada: true }
  const bajadas: FilaBajada[] = filas
    .filter((f) => f.id != null)
    .map((f) => ({
      tabla: String(f.tabla),
      id: String(f.id),
      datos: (leerJson(f.datos) as FilaBajada['datos']) ?? null,
      v: Number(f.v),
    }))
  const mas = bajadas.length >= limite
  return { cambios: bajadas, cursor: mas ? bajadas[bajadas.length - 1].v : Math.max(desde, gv), mas, serie }
}

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

// Con la base de Neon conectada al proyecto en Vercel, la dirección llega en
// una de estas variables.
const direccion = () => process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.NEON_DATABASE_URL

export async function POST(request: Request): Promise<Response> {
  try {
    const url = direccion()
    if (!url) throw new ErrorSync(503, 'sin_base')
    const codigo = revisarCodigo(request.headers.get('authorization'))
    let cuerpo: unknown
    try {
      cuerpo = await request.json()
    } catch {
      throw new ErrorSync(400, 'invalido')
    }
    const { desde, cambios } = revisarCuerpo(cuerpo)
    const sql = neon(url)
    const q: Consulta = (texto, params) => sql.query(texto, params) as Promise<Record<string, unknown>[]>
    const granja = await idDeGranja(codigo)
    const respuesta = await sincronizar(q, granja, desde, cambios)
    const agenda = cambios.find((c) => c.tabla === 'agenda' && c.datos)
    if (agenda) await urgentes(q, granja, agenda.datos, request)
    return json(respuesta)
  } catch (e) {
    if (e instanceof ErrorSync) return json({ error: e.codigo }, e.estado)
    console.error(e)
    return json({ error: 'servidor' }, 500)
  }
}

/**
 * Lo urgente de la agenda que acaba de llegar —el agua que bajó de golpe—, a
 * los otros aparatos de la granja. Si falla, la sincronización sigue igual.
 */
async function urgentes(q: Consulta, granja: string, datos: unknown, request: Request) {
  try {
    // Solo cuando hace falta: los avisos traen su librería.
    const { avisarUrgentes, clavesVapid, mandadorWebPush } = await import('./_push.js')
    const quien = request.headers.get('x-avisos')
    await avisarUrgentes(
      q,
      granja,
      datos,
      async () => mandadorWebPush(await clavesVapid(q), new URL(request.url).origin),
      quien && /^[0-9a-f]{64}$/.test(quien) ? quien : null,
    )
  } catch (e) {
    console.error('urgentes', e)
  }
}

export function GET(): Response {
  return json({ error: 'metodo' }, 405)
}
