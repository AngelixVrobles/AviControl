import type { Table } from 'dexie'
import { db } from './schema'
import { TABLAS_SYNC, alAnotar, claveCambio, esTablaSync, idNuevo, sinRegistrar, type Cambio, type TablaSync } from './cambios'
import { leerRespaldo } from './respaldo'
import { codigoValido, normalizarCodigo, nuevoCodigo } from '../lib/codigoGranja'
import {
  actualizarConexion,
  conectada,
  guardarConexion,
  leerConexion,
  quitarConexion,
} from '../lib/conexion'
import {
  ajustesDeGranja,
  aplicarAjustesDeGranja,
  esDeLaGranja,
  getSettings,
  type CambioDeAjustes,
} from '../lib/settings'
import { filaValida } from '../lib/validar'
import { num, plural } from '../lib/format'
import { MENSAJE_SYNC, type ErrorSync } from '../lib/estadoSync'
import {
  REVISION_GUARDADA,
  ciclosConRevision,
  guardarRevisionDeFuera,
  revisionGuardada,
  type RevisionGuardada,
} from '../lib/revisiones'
import { idDeAvisos, quitarAvisos } from '../lib/avisos'

// Sincronizar es mandar lo anotado aquí y bajar lo que anotó la otra
// computadora, en la misma llamada. Si los dos cambiaron la misma fila, queda
// la que llegó último al servidor; lo que está aquí sin mandar no se pisa con
// lo que baja: se manda en la próxima vuelta y gana.

export const DIRECCION = '/api/sync'
/** Filas por envío: el servidor acepta 500. */
const LOTE = 400
/** Y no más de esto por envío, por si hay filas muy largas: Vercel acepta 4.5 MB. */
const MAX_BYTES = 1_500_000

export { MENSAJE_SYNC, type ErrorSync }

export class FalloSync extends Error {
  readonly codigo: ErrorSync
  constructor(codigo: ErrorSync) {
    super(MENSAJE_SYNC[codigo])
    this.codigo = codigo
  }
}

interface FilaEnviada {
  tabla: string
  id: string
  datos: Record<string, unknown> | null
}

interface FilaBajada extends FilaEnviada {
  v: number
}

interface Respuesta {
  cambios: FilaBajada[]
  cursor: number
  mas: boolean
  serie: number
  reiniciada?: boolean
}

// --- Lo que se ve en pantalla -------------------------------------------------

export interface EstadoSync {
  corriendo: boolean
  error?: ErrorSync
}

let estado: EstadoSync = { corriendo: false }
const oyentes = new Set<() => void>()

function cambiar(p: Partial<EstadoSync>) {
  estado = { ...estado, ...p }
  for (const f of oyentes) f()
}

export const leerEstado = () => estado

export function suscribir(f: () => void) {
  oyentes.add(f)
  return () => {
    oyentes.delete(f)
  }
}

// --- La llamada al servidor ---------------------------------------------------

const tablas = () => TABLAS_SYNC.map((t) => db.table(t) as Table<Record<string, unknown>, number>)

async function llamar(codigo: string, cuerpo: { desde: number; cambios: FilaEnviada[] }): Promise<Respuesta> {
  let r: Response
  try {
    r = await fetch(DIRECCION, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${codigo}`,
        // Lo urgente que se anota aquí se avisa a los otros aparatos, no a este.
        ...(idDeAvisos() && { 'x-avisos': idDeAvisos() }),
      },
      body: JSON.stringify(cuerpo),
      cache: 'no-store',
      signal: AbortSignal.timeout(60_000),
    })
  } catch {
    throw new FalloSync(typeof navigator !== 'undefined' && navigator.onLine === false ? 'sin_internet' : 'conexion')
  }
  let datos: { error?: string } & Partial<Respuesta>
  try {
    datos = await r.json()
  } catch {
    // Una página en vez de la respuesta: la función no está publicada.
    throw new FalloSync(r.status >= 500 && r.status !== 503 ? 'servidor' : 'sin_servidor')
  }
  if (r.ok && Array.isArray(datos.cambios)) return datos as Respuesta
  if (datos.error === 'no_existe') throw new FalloSync('no_existe')
  if (datos.error === 'sin_base') throw new FalloSync('sin_base')
  if (datos.error === 'codigo') throw new FalloSync('codigo')
  throw new FalloSync(r.status === 404 ? 'sin_servidor' : 'servidor')
}

// --- Mandar y bajar -----------------------------------------------------------

/** Lo que falta por mandar, con cada fila como está ahora; la que ya no está se manda como borrada. */
async function leerPendientes(): Promise<{ enviar: FilaEnviada[]; leidos: Cambio[] }> {
  return db.transaction('r', [db.cambios, ...tablas()], async () => {
    const pendientes = await db.cambios.limit(LOTE).toArray()
    const filas = new Map<string, Record<string, unknown> | null>()
    const porTabla = new Map<TablaSync, Cambio[]>()
    for (const c of pendientes) {
      if (c.tabla === 'ajustes') filas.set(c.k, ajustesDeGranja())
      else if (c.tabla === 'revisiones')
        filas.set(c.k, (revisionGuardada(Number(c.id)) as Record<string, unknown> | undefined) ?? null)
      else if (esTablaSync(c.tabla)) porTabla.set(c.tabla, [...(porTabla.get(c.tabla) ?? []), c])
    }
    for (const [tabla, cs] of porTabla) {
      const valores = await db.table(tabla).bulkGet(cs.map((c) => c.id))
      cs.forEach((c, i) => filas.set(c.k, (valores[i] as Record<string, unknown> | undefined) ?? null))
    }
    const enviar: FilaEnviada[] = []
    const leidos: Cambio[] = []
    let bytes = 0
    for (const c of pendientes) {
      if (!filas.has(c.k)) continue
      const fila = { tabla: c.tabla, id: String(c.id), datos: filas.get(c.k)! }
      bytes += JSON.stringify(fila).length
      if (enviar.length && bytes > MAX_BYTES) break
      enviar.push(fila)
      leidos.push(c)
    }
    return { enviar, leidos }
  })
}

const agregar = <K, V>(m: Map<K, V[]>, k: K, v: V) => m.set(k, [...(m.get(k) ?? []), v])

/**
 * Quita de la lista lo que el servidor ya recibió —si no cambió mientras
 * tanto— y guarda lo que bajó, menos lo que sigue pendiente aquí. Todo junto:
 * si se cierra la app a la mitad, no queda nada a medias.
 */
async function aplicar(bajadas: FilaBajada[], mandados: Cambio[]) {
  let ajustes: Record<string, unknown> | undefined
  const revisiones: FilaBajada[] = []
  await db.transaction('rw', [db.cambios, ...tablas()], async (tx) => {
    sinRegistrar(tx)
    if (mandados.length) {
      const ahora = await db.cambios.bulkGet(mandados.map((c) => c.k))
      await db.cambios.bulkDelete(mandados.filter((c, i) => ahora[i]?.n === c.n).map((c) => c.k))
    }
    if (!bajadas.length) return
    const pendientes = new Set(await db.cambios.toCollection().primaryKeys())
    const poner = new Map<TablaSync, Record<string, unknown>[]>()
    const quitar = new Map<TablaSync, number[]>()
    for (const c of bajadas) {
      if (pendientes.has(claveCambio(c.tabla, c.id))) continue
      if (c.tabla === 'ajustes') {
        if (c.datos) ajustes = c.datos
        continue
      }
      if (c.tabla === 'revisiones') {
        if (c.datos) revisiones.push(c)
        continue
      }
      if (!esTablaSync(c.tabla)) continue
      const id = Number(c.id)
      if (!Number.isSafeInteger(id)) continue
      if (c.datos == null) agregar(quitar, c.tabla, id)
      else if (c.datos.id === id && filaValida(c.tabla, c.datos)) agregar(poner, c.tabla, c.datos)
    }
    for (const [t, filas] of poner) await db.table(t).bulkPut(filas)
    for (const [t, ids] of quitar) await db.table(t).bulkDelete(ids)
  })
  if (ajustes) aplicarAjustesDeGranja(ajustes)
  for (const r of revisiones) guardarRevisionDeFuera(Number(r.id), r.datos)
}

/** Todo lo de aquí, como pendiente: al crear la granja, o si el servidor perdió lo que tenía. */
export async function encolarTodo() {
  await db.transaction('rw', [db.cambios, ...tablas()], async () => {
    const ts = Date.now()
    for (const t of TABLAS_SYNC) {
      const ids = (await db.table(t).toCollection().primaryKeys()) as number[]
      await db.cambios.bulkPut(ids.map((id) => ({ k: claveCambio(t, id), tabla: t, id, n: idNuevo(), ts })))
    }
    await db.cambios.put({ k: claveCambio('ajustes', 'granja'), tabla: 'ajustes', id: 'granja', n: idNuevo(), ts })
    await db.cambios.bulkPut(
      ciclosConRevision().map((id) => ({ k: claveCambio('revisiones', id), tabla: 'revisiones', id, n: idNuevo(), ts })),
    )
  })
  // El servidor no tiene la agenda: va otra vez.
  olvidarAgenda()
}

/** Lo que no está en la base —los ajustes, una revisión— también se manda. */
async function marcar(tabla: 'ajustes' | 'revisiones', id: string | number) {
  if (!conectada()) return
  await db.cambios.put({ k: claveCambio(tabla, id), tabla, id, n: idNuevo(), ts: Date.now() })
  programar(1500)
}

// --- La agenda ----------------------------------------------------------------

// Lo que tiene fecha y lo urgente, armado con las cuentas de la app: con eso el
// servidor manda los avisos, arma el calendario y la revisión del lunes. Se
// manda al quedar al día, si cambió desde la última vez.

type ArmarAgenda = () => Promise<object | undefined>
let armarAgenda: ArmarAgenda | undefined

/** Quién arma la agenda. Va aparte: las cuentas son de la app, no de la sincronización. */
export function usarAgenda(f: ArmarAgenda | undefined) {
  armarAgenda = f
}

const HUELLA_AGENDA = 'avicontrol.agendaMandada'

function olvidarAgenda() {
  try {
    localStorage.removeItem(HUELLA_AGENDA)
  } catch {
    // Sin dónde guardarla, se manda cada vez.
  }
}

async function huella(texto: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** La agenda, si no es la que ya tiene el servidor de esta granja. */
async function agendaNueva(codigo: string): Promise<{ fila: FilaEnviada; huella: string } | undefined> {
  if (!armarAgenda) return undefined
  let datos: object | undefined
  try {
    datos = await armarAgenda()
  } catch (e) {
    // Sin agenda, lo demás se sincroniza igual.
    console.error(e)
    return undefined
  }
  if (!datos) return undefined
  const h = await huella(`${codigo}:${JSON.stringify(datos)}`)
  let ya: string | null = null
  try {
    ya = localStorage.getItem(HUELLA_AGENDA)
  } catch {
    // Se manda.
  }
  return ya === h ? undefined : { fila: { tabla: 'agenda', id: 'granja', datos: datos as Record<string, unknown> }, huella: h }
}

function recordarAgenda(h: string) {
  try {
    localStorage.setItem(HUELLA_AGENDA, h)
  } catch {
    // Se manda otra vez la próxima.
  }
}

async function ronda() {
  // La agenda se arma una vez, al quedar al día, y va en una vuelta más.
  let agenda: { fila: FilaEnviada; huella: string } | undefined
  let agendaVista = false
  for (let vuelta = 0; vuelta < 1000; vuelta++) {
    const con = leerConexion()
    if (!con) return
    const { enviar, leidos } = await leerPendientes()
    if (agenda) enviar.push(agenda.fila)
    let r: Respuesta
    try {
      r = await llamar(con.codigo, { desde: con.cursor, cambios: enviar })
    } catch (e) {
      // La granja ya estuvo en el servidor y ya no está: se borró la base.
      // Se vuelve a subir todo, y con eso se crea otra vez.
      if (!(e instanceof FalloSync && e.codigo === 'no_existe' && con.serie != null)) throw e
      await encolarTodo()
      actualizarConexion({ cursor: 0, serie: undefined })
      continue
    }
    if (r.reiniciada || (con.serie != null && r.serie !== con.serie)) {
      // La base del servidor es otra: se manda todo lo de aquí y se baja
      // todo lo de allá.
      await encolarTodo()
      actualizarConexion({ cursor: 0, serie: r.serie })
      continue
    }
    await aplicar(r.cambios, leidos)
    // Desconectada mientras tanto: no se vuelve a guardar.
    if (!leerConexion()) return
    actualizarConexion({ cursor: r.cursor, serie: r.serie })
    if (agenda) {
      recordarAgenda(agenda.huella)
      agenda = undefined
    }
    // Al día: no hay más que bajar, y lo mandado ya salió de la lista (lo que
    // cambió mientras se mandaba va en otra vuelta).
    if (!r.mas && (!enviar.length || (await db.cambios.count()) === 0)) {
      if (agendaVista) break
      agendaVista = true
      agenda = await agendaNueva(con.codigo)
      if (!agenda) break
    }
  }
  actualizarConexion({ ultima: Date.now() })
}

let enCurso: Promise<void> | null = null
let otraVez = false
let ultimoInicio = 0

/**
 * Manda y baja hasta quedar al día. Si ya está corriendo, da otra vuelta al
 * terminar: lo anotado mientras tanto también se manda.
 */
export function sincronizar(): Promise<void> {
  if (!conectada()) return Promise.resolve()
  if (enCurso) {
    otraVez = true
    return enCurso
  }
  enCurso = (async () => {
    cambiar({ corriendo: true })
    try {
      do {
        otraVez = false
        ultimoInicio = Date.now()
        await ronda()
      } while (otraVez)
      cambiar({ error: undefined })
    } catch (e) {
      cambiar({ error: e instanceof FalloSync ? e.codigo : 'servidor' })
      if (!(e instanceof FalloSync)) console.error(e)
    } finally {
      enCurso = null
      cambiar({ corriendo: false })
    }
  })()
  return enCurso
}

let espera: ReturnType<typeof setTimeout> | undefined

/** Sincroniza dentro de un rato, juntando lo que se anote mientras tanto. */
export function programar(ms = 0, { siNoHaceRato = false } = {}) {
  if (!conectada()) return
  if (siNoHaceRato && Date.now() - ultimoInicio < 30_000) return
  clearTimeout(espera)
  espera = setTimeout(() => void sincronizar(), ms)
}

// --- Conectar y desconectar ---------------------------------------------------

/** El teléfono crea la granja en el servidor y sube todo lo que tiene. Devuelve el código. */
export async function crearGranja(): Promise<string> {
  const codigo = nuevoCodigo()
  guardarConexion({ codigo, cursor: 0 })
  await encolarTodo()
  void sincronizar()
  return codigo
}

// «3 ciclos y 120 registros»: lo que había, para la copia.
async function resumen() {
  const [ciclos, registros] = await Promise.all([db.lotes.count(), db.registros.count()])
  return {
    hay: ciclos + registros + (await db.gastos.count()) + (await db.deudas.count()) > 0,
    texto: `${num(ciclos)} ${plural(ciclos, 'ciclo', 'ciclos')} y ${num(registros)} ${plural(registros, 'registro', 'registros')}`,
  }
}

/**
 * Esta computadora pasa a tener los datos de la granja. Lo que tenía se guarda
 * como la copia de Ajustes, para volver a ello si hacía falta. Si la granja
 * está vacía —se creó el código en la PC antes de anotar nada— y aquí hay
 * datos, es al revés: lo de aquí sube a la granja.
 */
export async function unirse(texto: string): Promise<'bajo' | 'subio'> {
  const codigo = normalizarCodigo(texto)
  if (!codigoValido(codigo)) throw new FalloSync('codigo')
  const primera = await llamar(codigo, { desde: 0, cambios: [] })
  const antes = await resumen()
  // Los ajustes, la agenda o una revisión sin ciclos no son datos de la granja.
  const vacia = !primera.mas && primera.cambios.every((c) => !esTablaSync(c.tabla) || c.datos == null)
  if (vacia && antes.hay) {
    await db.cambios.clear()
    guardarConexion({ codigo, cursor: primera.cursor, serie: primera.serie })
    await encolarTodo()
    await sincronizar()
    return 'subio'
  }
  const copia = antes.hay ? await leerRespaldo(getSettings()) : undefined
  await db.transaction('rw', [db.cambios, db.copias, ...tablas()], async (tx) => {
    sinRegistrar(tx)
    if (copia) {
      await db.copias.clear()
      await db.copias.add({ creado: Date.now(), json: copia, resumen: antes.texto })
    }
    await Promise.all([db.cambios, ...tablas()].map((t) => t.clear()))
  })
  guardarConexion({ codigo, cursor: 0, serie: primera.serie })
  await aplicar(primera.cambios, [])
  actualizarConexion({ cursor: primera.cursor, ultima: Date.now() })
  if (primera.mas) await sincronizar()
  return 'bajo'
}

/** Lo que hay en esta computadora, para avisar antes de reemplazarlo. */
export async function hayDatos() {
  return (await resumen()).hay
}

/** Deja de sincronizar. Los datos se quedan; lo que faltaba por mandar, no se manda. */
export async function desconectar() {
  // Sin la granja, este aparato ya no recibe sus avisos.
  const con = leerConexion()
  if (idDeAvisos()) await quitarAvisos(con?.codigo)
  quitarConexion()
  olvidarAgenda()
  await db.cambios.clear()
  cambiar({ error: undefined })
}

// --- Cuándo -------------------------------------------------------------------

let iniciada = false

/**
 * Al abrir la app, al volver la señal, al volver a la app o a la ventana, y
 * un poco después de anotar algo. Mientras se usa la PC, cada dos minutos,
 * para ver lo que anota el teléfono sin tocar nada; sin uso, no se pregunta:
 * la base gratis de Neon cuenta el tiempo que pasa despierta.
 */
export function iniciarSincronia() {
  if (iniciada) return
  iniciada = true
  alAnotar(() => programar(1500))
  window.addEventListener('settings-changed', (e) => {
    const d = (e as CustomEvent<CambioDeAjustes | undefined>).detail
    if (d?.claves && !d.remoto && esDeLaGranja(d.claves)) void marcar('ajustes', 'granja')
  })
  // La revisión que se pidió aquí también se ve en la otra computadora.
  window.addEventListener(REVISION_GUARDADA, (e) => {
    const { loteId, deFuera } = (e as CustomEvent<RevisionGuardada>).detail
    if (!deFuera) void marcar('revisiones', loteId)
  })
  window.addEventListener('online', () => programar(0))
  window.addEventListener('focus', () => programar(0, { siNoHaceRato: true }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') programar(0, { siNoHaceRato: true })
  })
  let actividad = Date.now()
  const activa = () => {
    actividad = Date.now()
  }
  window.addEventListener('pointerdown', activa, { passive: true })
  window.addEventListener('keydown', activa, { passive: true })
  setInterval(() => {
    if (
      document.visibilityState === 'visible' &&
      navigator.onLine !== false &&
      Date.now() - actividad < 10 * 60_000 &&
      Date.now() - ultimoInicio >= 2 * 60_000
    )
      void sincronizar()
  }, 30_000)
  programar(1000)
}
