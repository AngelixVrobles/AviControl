import { leerConexion } from './conexion'
import { esIos } from './archivo'
import { instalada } from './instalar'

// Los avisos al teléfono y a la computadora, y el calendario: los manda el
// servidor aunque la app esté cerrada. El navegador se suscribe con la clave
// del servidor y con el código de la granja. En el iPhone solo se puede con la
// app añadida a la pantalla de inicio.

const AVISOS = '/api/avisos'
const CALENDARIO = '/api/calendario'
const CLAVE_ID = 'avicontrol.avisosId'

export type ErrorAvisos =
  | 'bloqueados'
  | 'sin_permiso'
  | 'no_conectada'
  | 'no_se_pudo'
  | 'sin_servidor'
  | 'sin_internet'
  | 'servidor'

export const MENSAJE_AVISOS: Record<ErrorAvisos, string> = {
  bloqueados:
    'Los avisos están bloqueados para AviControl. Permítelos en los ajustes del teléfono o del navegador y vuelve a intentarlo.',
  sin_permiso: 'Para que lleguen, hay que tocar «Permitir» cuando lo pregunte.',
  no_conectada: 'Primero conecta la granja, aquí arriba: los avisos salen del servidor de la granja.',
  no_se_pudo: 'Este navegador no dejó activar los avisos. Prueba con Chrome, Edge o Safari al día.',
  sin_servidor:
    'El servidor de la granja no está listo en Vercel: revisa que la base de datos esté conectada y que la última versión esté publicada.',
  sin_internet: 'Sin internet. Prueba cuando tengas señal.',
  servidor: 'No se pudo. Intenta otra vez en un rato.',
}

export class FalloAvisos extends Error {
  readonly codigo: ErrorAvisos
  constructor(codigo: ErrorAvisos) {
    super(MENSAJE_AVISOS[codigo])
    this.codigo = codigo
  }
}

/**
 * Si este aparato puede recibir avisos. El iPhone solo deja pedirlos a la app
 * abierta desde la pantalla de inicio: en Safari no aparecen.
 */
export function soporteAvisos(): 'si' | 'instalar' | 'no' {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return 'no'
  if ('PushManager' in window && 'Notification' in window) return 'si'
  return esIos() && !instalada() ? 'instalar' : 'no'
}

/** El id de este aparato en el servidor: la sincronización lo manda para no avisarle lo que anotó él. */
export function idDeAvisos(): string | undefined {
  try {
    return localStorage.getItem(CLAVE_ID) ?? undefined
  } catch {
    return undefined
  }
}

function guardarId(id: string | undefined) {
  try {
    if (id) localStorage.setItem(CLAVE_ID, id)
    else localStorage.removeItem(CLAVE_ID)
  } catch {
    // Sin dónde guardarlo, el aparato recibe también lo que anota él.
  }
  window.dispatchEvent(new Event('avisos-changed'))
}

async function pedir(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  let r: Response
  try {
    r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30_000), ...init })
  } catch {
    throw new FalloAvisos(navigator.onLine === false ? 'sin_internet' : 'servidor')
  }
  let datos: Record<string, unknown>
  try {
    datos = (await r.json()) as Record<string, unknown>
  } catch {
    // Una página en vez de la respuesta: la función no está publicada.
    throw new FalloAvisos('sin_servidor')
  }
  if (r.ok) return datos
  throw new FalloAvisos(datos.error === 'sin_base' || r.status === 404 ? 'sin_servidor' : 'servidor')
}

function conCodigo(): string {
  const con = leerConexion()
  if (!con) throw new FalloAvisos('no_conectada')
  return con.codigo
}

const autorizacion = (codigo: string) => ({ 'content-type': 'application/json', authorization: `Bearer ${codigo}` })

/** Lo que el servidor tiene puesto en Vercel: el Gmail para la copia y la clave para la revisión. */
export interface DelServidor {
  clave: string
  correo: boolean
  ia: boolean
}

export async function leerServidor(): Promise<DelServidor> {
  const d = await pedir(AVISOS)
  if (typeof d.clave !== 'string') throw new FalloAvisos('servidor')
  return { clave: d.clave, correo: d.correo === true, ia: d.ia === true }
}

const aBytes = (b64: string) => {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

const aBase64Url = (buf: ArrayBuffer | null) =>
  buf
    ? btoa(String.fromCharCode(...new Uint8Array(buf)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
    : ''

/** El service worker, que es el que recibe los avisos. Sin él —la app sin instalar del todo— no hay. */
async function trabajador(): Promise<ServiceWorkerRegistration> {
  const listo = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<undefined>((r) => setTimeout(() => r(undefined), 10_000)),
  ])
  if (!listo) throw new FalloAvisos('no_se_pudo')
  return listo
}

/**
 * Pide el permiso y suscribe este aparato; el primer aviso llega enseguida,
 * para ver que funciona. Se llama directo desde el toque: el iPhone solo
 * pregunta si el permiso se pide en ese mismo momento.
 */
export async function activarAvisos(): Promise<{ probado: number }> {
  let permiso: NotificationPermission
  try {
    permiso = await Notification.requestPermission()
  } catch {
    throw new FalloAvisos('no_se_pudo')
  }
  if (permiso === 'denied') throw new FalloAvisos('bloqueados')
  if (permiso !== 'granted') throw new FalloAvisos('sin_permiso')
  const codigo = conCodigo()
  const { clave } = await leerServidor()
  const reg = await trabajador()
  let sub: PushSubscription | null
  try {
    sub = await reg.pushManager.getSubscription()
    // Con otra clave en el servidor —la base es otra—, la suscripción vieja ya no sirve.
    if (sub && aBase64Url(sub.options.applicationServerKey) !== clave) {
      await sub.unsubscribe()
      sub = null
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(clave) })
  } catch {
    throw new FalloAvisos('no_se_pudo')
  }
  const d = await pedir(AVISOS, {
    method: 'POST',
    headers: autorizacion(codigo),
    body: JSON.stringify({ suscripcion: sub.toJSON(), probar: true }),
  })
  guardarId(typeof d.id === 'string' ? d.id : undefined)
  return { probado: Number(d.probado) || 0 }
}

/** Este aparato deja de recibir avisos. Si no hay señal, el servidor lo sabe al fallar el próximo. */
export async function quitarAvisos(codigo = leerConexion()?.codigo): Promise<void> {
  const id = idDeAvisos()
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    await (await reg?.pushManager?.getSubscription())?.unsubscribe()
  } catch {
    // Sin suscripción no hay nada que quitar aquí.
  }
  guardarId(undefined)
  if (id && codigo)
    await pedir(AVISOS, { method: 'DELETE', headers: autorizacion(codigo), body: JSON.stringify({ id }) }).catch(
      () => {},
    )
}

/** Si este aparato recibe los avisos ahora. */
export async function estadoAvisos(): Promise<'activos' | 'apagados' | 'bloqueados'> {
  if (soporteAvisos() !== 'si') return 'apagados'
  if (Notification.permission === 'denied') return 'bloqueados'
  if (Notification.permission !== 'granted' || !idDeAvisos()) return 'apagados'
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    return (await reg?.pushManager.getSubscription()) ? 'activos' : 'apagados'
  } catch {
    return 'apagados'
  }
}

/**
 * El enlace del calendario de la granja. Es siempre el mismo y no lleva el
 * código: con él solo se ven las citas.
 */
export async function enlaceCalendario(): Promise<string> {
  const d = await pedir(CALENDARIO, { method: 'POST', headers: autorizacion(conCodigo()) })
  if (typeof d.token !== 'string') throw new FalloAvisos('servidor')
  return `${location.origin}${CALENDARIO}?t=${d.token}`
}

/** El mismo enlace, para que el iPhone y la Mac ofrezcan suscribirse en vez de bajar un archivo. */
export const enlaceWebcal = (https: string) => https.replace(/^https?:/, 'webcal:')
