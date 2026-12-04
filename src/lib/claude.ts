import { getClave, getModelo, limpiarClave, type ModeloId } from './claveApi'

// Las facturas se leen con la API de Claude, con la clave de quien usa la app.
// La llamada sale del teléfono directo a la API, sin servidor en medio, y la
// librería se carga la primera vez que se lee una factura, no al abrir la app.

type Sdk = typeof import('@anthropic-ai/sdk')

export type CodigoError =
  | 'sin_clave'
  | 'sin_internet'
  | 'conexion'
  | 'lenta'
  | 'clave_mala'
  | 'sin_saldo'
  | 'sin_workspace'
  | 'bloqueada'
  | 'modelo'
  | 'limite'
  | 'ocupada'
  | 'rechazo'
  | 'incompleta'
  | 'invalida'
  | 'cancelada'
  | 'fallo'

export class ErrorLectura extends Error {
  readonly codigo: CodigoError
  constructor(codigo: CodigoError, detalle?: string) {
    super(detalle || codigo)
    this.name = 'ErrorLectura'
    this.codigo = codigo
  }
}

/** Lo que pasó, dicho para quien lo tiene que arreglar. */
export const MENSAJE_ERROR: Record<CodigoError, string> = {
  sin_clave: 'Falta tu clave de la API de Claude.',
  sin_internet: 'No hay internet. La foto queda guardada y se lee cuando haya señal.',
  conexion: 'No se pudo llegar a la API de Claude. Revisa la señal e intenta otra vez.',
  lenta: 'La lectura tardó demasiado. Intenta otra vez, mejor con buena señal.',
  clave_mala: 'La clave no es válida, venció o la desactivaron. Crea otra en la consola de Claude, en «API keys».',
  sin_saldo: 'La cuenta de la API no tiene saldo. En la consola de Claude, entra a Billing, compra créditos y vuelve a intentar.',
  sin_workspace:
    'La clave no está asignada a un espacio de trabajo. Crea una clave nueva y, al crearla, elige el workspace.',
  bloqueada:
    'Esa cuenta de la API no deja usarla desde el teléfono (tiene la retención cero de datos). Usa la clave de otra cuenta.',
  modelo: 'Tu cuenta de la API no tiene acceso a ese modelo: elige otro.',
  limite: 'La cuenta llegó a su límite de uso por ahora. Intenta en unos minutos.',
  ocupada: 'La API de Claude está muy ocupada en este momento. Intenta en unos minutos.',
  rechazo: 'No se pudo leer esta foto. Prueba con otra foto de la factura.',
  incompleta: 'La factura es muy larga y la lectura quedó a medias. Prueba con una foto por página.',
  invalida: 'La lectura no salió bien. Intenta otra vez.',
  cancelada: 'Se canceló la lectura.',
  fallo: 'No se pudo leer la factura. Intenta otra vez.',
}

/** Los que no se arreglan intentando otra vez: hay que ir a la consola o a Ajustes. */
export const ERROR_DE_CUENTA: ReadonlySet<CodigoError> = new Set([
  'sin_clave',
  'clave_mala',
  'sin_saldo',
  'sin_workspace',
  'bloqueada',
  'modelo',
])

const sinConexion = () => typeof navigator !== 'undefined' && navigator.onLine === false

/**
 * Qué pasó, por la clase del error que da la librería. Del mensaje solo se
 * miran tres causas que no tienen clase propia y que el productor arregla en
 * la consola: el saldo de las cuentas viejas, el workspace y la cuenta que no
 * deja usar la API desde el navegador.
 */
export function clasificarError(e: unknown, A: Sdk): ErrorLectura {
  if (e instanceof ErrorLectura) return e
  if (e instanceof A.APIUserAbortError) return new ErrorLectura('cancelada')
  if (e instanceof A.APIConnectionTimeoutError) return new ErrorLectura('lenta', e.message)
  if (e instanceof A.APIConnectionError) return new ErrorLectura(sinConexion() ? 'sin_internet' : 'conexion', e.message)
  if (!(e instanceof A.APIError)) {
    // La respuesta llegó pero no era el JSON pedido.
    if (e instanceof A.AnthropicError) return new ErrorLectura('invalida', e.message)
    return new ErrorLectura('fallo', e instanceof Error ? e.message : String(e))
  }
  const msg = e.apiMessage ?? e.message
  if (/CORS/i.test(msg)) return new ErrorLectura('bloqueada', msg)
  if (e instanceof A.PaymentRequiredError || e.type === 'billing_error') return new ErrorLectura('sin_saldo', msg)
  if (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError)
    return new ErrorLectura(/workspace/i.test(msg) ? 'sin_workspace' : 'clave_mala', msg)
  // Lo único que se pide es /v1/messages: si no se encuentra, es el modelo.
  if (e instanceof A.NotFoundError) return new ErrorLectura('modelo', msg)
  if (e instanceof A.RateLimitError) return new ErrorLectura('limite', msg)
  if (e instanceof A.BadRequestError)
    return new ErrorLectura(/credit balance/i.test(msg) ? 'sin_saldo' : 'invalida', msg)
  if (e instanceof A.InternalServerError) return new ErrorLectura('ocupada', msg)
  return new ErrorLectura('fallo', msg)
}

let cargando: Promise<Sdk> | null = null
function cargarSdk(): Promise<Sdk> {
  cargando ??= import('@anthropic-ai/sdk').catch((e) => {
    cargando = null
    // Sin señal la primera vez, la librería no se pudo bajar.
    throw new ErrorLectura(sinConexion() ? 'sin_internet' : 'conexion', String(e))
  })
  return cargando
}

export interface ImagenParaLeer {
  /** En base64, sin el «data:image/jpeg;base64,» del principio. */
  datos: string
  tipo: 'image/jpeg' | 'image/png' | 'image/webp'
}

export interface Pedido {
  instrucciones: string
  imagenes: ImagenParaLeer[]
  /** El JSON que tiene que devolver: un objeto con todos sus campos requeridos. */
  esquema: { type: 'object'; [k: string]: unknown }
  esfuerzo?: 'low' | 'medium' | 'high'
  senal?: AbortSignal
  /** Para probar una clave o un modelo antes de guardarlos. Sin ellos, los de Ajustes. */
  clave?: string
  modelo?: ModeloId
}

/**
 * Una llamada: las fotos y las instrucciones, y el JSON con la forma del
 * esquema. Opus y Sonnet, si declinan, pasan la lectura a otro modelo en la
 * misma llamada; Haiku no tiene ese respaldo.
 */
export async function pedirJson({
  instrucciones,
  imagenes,
  esquema,
  esfuerzo = 'medium',
  senal,
  clave,
  modelo,
}: Pedido): Promise<unknown> {
  const apiKey = clave != null ? limpiarClave(clave) : getClave()
  if (!apiKey) throw new ErrorLectura('sin_clave')
  if (sinConexion()) throw new ErrorLectura('sin_internet')
  const sdk = await cargarSdk()
  // Lo que tarda una factura es menos de un minuto: más de dos y medio es la
  // señal, y esperar los diez de la librería con el teléfono en la mano no sirve.
  const client = new sdk.default({ apiKey, dangerouslyAllowBrowser: true, timeout: 150_000, maxRetries: 1 })
  const model = modelo ?? getModelo()
  const params = {
    model,
    max_tokens: 16000,
    messages: [
      {
        role: 'user' as const,
        content: [
          ...imagenes.map((img) => ({
            type: 'image' as const,
            source: { type: 'base64' as const, media_type: img.tipo, data: img.datos },
          })),
          { type: 'text' as const, text: instrucciones },
        ],
      },
    ],
    output_config: { effort: esfuerzo, format: { type: 'json_schema' as const, schema: esquema } },
  }
  let res: { stop_reason: string | null; content: { type: string; text?: string }[] }
  try {
    res = model.startsWith('claude-haiku')
      ? await client.messages.create(params, { signal: senal })
      : await client.beta.messages.create(
          { ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' },
          { signal: senal },
        )
  } catch (e) {
    throw clasificarError(e, sdk)
  }
  if (res.stop_reason === 'refusal') throw new ErrorLectura('rechazo')
  if (res.stop_reason === 'max_tokens') throw new ErrorLectura('incompleta')
  // Si un modelo declinó a medias y otro siguió, el JSON viene en varios
  // pedazos de texto: juntos son uno solo.
  const texto = res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  try {
    return JSON.parse(texto)
  } catch {
    throw new ErrorLectura('invalida', texto.slice(0, 200))
  }
}

/** Una prueba corta de la clave y el modelo, sin fotos: cuesta menos de un centavo. */
export async function probarClave({
  clave,
  modelo,
  senal,
}: { clave?: string; modelo?: ModeloId; senal?: AbortSignal } = {}): Promise<void> {
  const r = await pedirJson({
    instrucciones: 'Responde con {"ok": true}.',
    imagenes: [],
    esquema: {
      type: 'object',
      properties: { ok: { type: 'boolean' } },
      required: ['ok'],
      additionalProperties: false,
    },
    esfuerzo: 'low',
    senal,
    clave,
    modelo,
  })
  if (!r || typeof r !== 'object') throw new ErrorLectura('invalida')
}

/** Lo que dice que la clave sirve aunque la prueba no saliera: la API la aceptó y lo que falló fue otra cosa. */
export const CLAVE_ACEPTADA: ReadonlySet<CodigoError> = new Set([
  'modelo',
  'limite',
  'ocupada',
  'sin_saldo',
  'rechazo',
  'incompleta',
  'invalida',
])
