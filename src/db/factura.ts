import { db, type CategoriaGasto, type FacturaDeGasto, type FotoFactura } from './schema'
import { aprenderPreciosAlimento } from './alimento'
import { ErrorLectura, pedirJson, type CodigoError } from '../lib/claude'
import { hayClave } from '../lib/claveApi'
import { aBase64, achicarFoto } from '../lib/fotoFactura'
import {
  ESQUEMA_FACTURA,
  alimentosConocidos,
  centavos,
  instruccionesFactura,
  limpiarLectura,
  type LecturaFactura,
} from '../lib/factura'
import { claveNombre, type QrDgii } from '../lib/rd'
import { nombreSocio } from '../lib/sociedad'
import type { FaseId } from '../lib/standards'

// Las facturas leídas con una foto, en este teléfono. La foto se guarda antes
// de leerla: sin señal, espera y se lee cuando vuelva; si se cierra la hoja
// mientras se lee, la lectura sigue y la factura espera en Inicio a que se
// revise. Nada pasa a los gastos hasta que el productor lo revisa y lo guarda.

/** Las páginas que se leen juntas. Más de esto es una factura que va mejor por partes. */
export const MAX_PAGINAS = 5

function nuevoId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {
    // Fuera de https no hay randomUUID.
  }
  const azar = () => Math.random().toString(36).slice(2, 10)
  return `${Date.now().toString(36)}-${azar()}${azar()}`
}

export async function crearFactura({
  foto,
  qr,
  loteId,
}: {
  foto: FotoFactura
  qr?: QrDgii
  loteId?: number
}): Promise<string> {
  const id = nuevoId()
  await db.facturas.add({ id, estado: 'pendiente', fotos: [foto], qr, loteId, creado: Date.now() })
  return id
}

/** Otra página de la misma factura: lo leído se borra y se vuelve a leer con todas. */
export async function agregarPagina(id: string, foto: FotoFactura, qr?: QrDgii) {
  await db.transaction('rw', db.facturas, async () => {
    const f = await db.facturas.get(id)
    if (!f || f.estado === 'guardada') throw new Error('Esta factura ya no se puede cambiar.')
    if (f.fotos.length >= MAX_PAGINAS) throw new Error(`Se leen hasta ${MAX_PAGINAS} páginas juntas.`)
    await db.facturas.update(id, {
      fotos: [...f.fotos, foto],
      qr: f.qr ?? qr,
      estado: 'pendiente',
      lectura: undefined,
      error: undefined,
    })
  })
}

// ---------------------------------------------------------------------------
// La lectura

interface EnCurso {
  promesa: Promise<LecturaFactura>
  control: AbortController
  desde: number
}

// Una factura se lee una vez a la vez: si la hoja la pide mientras se lee en el
// fondo, espera la misma lectura en vez de pagar otra.
const enCurso = new Map<string, EnCurso>()
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())

export function suscribirLecturas(f: () => void) {
  oyentes.add(f)
  return () => {
    oyentes.delete(f)
  }
}

/** Desde cuándo se está leyendo, si se está leyendo. */
export const leyendoDesde = (id?: string) => (id ? enCurso.get(id)?.desde : undefined)

export function leerFactura(id: string, senal?: AbortSignal): Promise<LecturaFactura> {
  const ya = enCurso.get(id)
  if (ya) return ya.promesa
  const control = new AbortController()
  if (senal) {
    if (senal.aborted) control.abort()
    else senal.addEventListener('abort', () => control.abort(), { once: true })
  }
  const promesa = (async () => {
    try {
      const f = await db.facturas.get(id)
      if (!f || f.estado === 'guardada') throw new ErrorLectura('fallo', 'La factura ya no está.')
      const [imagenes, compras] = await Promise.all([
        Promise.all(f.fotos.map(aBase64)),
        db.gastos.where('categoria').equals('alimento').toArray(),
      ])
      const crudo = await pedirJson({
        instrucciones: instruccionesFactura({ paginas: f.fotos.length, alimentos: alimentosConocidos(compras) }),
        imagenes,
        esquema: ESQUEMA_FACTURA,
        senal: control.signal,
      })
      const lectura = limpiarLectura(crudo)
      // Si la descartaron mientras se leía, no vuelve: update no crea.
      await db.facturas.update(id, { estado: 'leida', lectura, error: undefined })
      return lectura
    } catch (e) {
      const err =
        e instanceof ErrorLectura ? e : new ErrorLectura('fallo', e instanceof Error ? e.message : String(e))
      if (err.codigo !== 'cancelada') await db.facturas.update(id, { error: err.codigo }).catch(() => {})
      throw err
    }
  })().finally(() => {
    enCurso.delete(id)
    avisar()
  })
  enCurso.set(id, { promesa, control, desde: Date.now() })
  avisar()
  return promesa
}

export function cancelarLectura(id: string) {
  enCurso.get(id)?.control.abort()
}

export async function descartarFactura(id: string) {
  cancelarLectura(id)
  await db.facturas.delete(id)
}

/** Lo que se vuelve a intentar solo: lo que no llegó a la API o la encontró ocupada. */
const REINTENTAR: ReadonlySet<CodigoError> = new Set(['sin_internet', 'conexion', 'ocupada', 'limite'])

export const seLeeSola = (error?: CodigoError) => !error || REINTENTAR.has(error)

/**
 * Las facturas que se quedaron sin leer —sin señal, o se cerró la app
 * leyéndolas— se leen al volver la señal, una tras otra. Devuelve las que se
 * leyeron.
 */
export async function leerPendientes(): Promise<LecturaFactura[]> {
  if (!hayClave() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return []
  const pendientes = (await db.facturas.where('estado').equals('pendiente').toArray())
    .filter((f) => !enCurso.has(f.id) && seLeeSola(f.error))
    .sort((a, b) => a.creado - b.creado)
  const leidas: LecturaFactura[] = []
  for (const f of pendientes) {
    try {
      leidas.push(await leerFactura(f.id))
    } catch (e) {
      // Sin señal otra vez, o la cuenta tiene un problema: las demás tampoco van a poder.
      if (e instanceof ErrorLectura && e.codigo !== 'invalida' && e.codigo !== 'rechazo') break
    }
  }
  return leidas
}

// ---------------------------------------------------------------------------
// Guardar

/** Un gasto que sale de la factura, ya revisado. El monto va en positivo; la nota de crédito lo vuelve negativo. */
export interface GastoDeFactura {
  loteId: number
  categoria: CategoriaGasto
  monto: number
  descripcion?: string
  cantidadQq?: number
  fase?: FaseId
}

/**
 * Los gastos de la factura, todos juntos o ninguno. Cada uno lleva de qué
 * factura salió —su NCF, su RNC y su proveedor—, que viaja en el respaldo; la
 * foto queda más pequeña, como comprobante. Quien pagó va por su nombre: en
 * cada ciclo el socio puede estar en otro lugar de la lista.
 */
export async function guardarFactura(
  id: string,
  {
    fecha,
    signo,
    total,
    gastos,
    pagadoPor,
    lectura,
  }: {
    fecha: string
    signo: 1 | -1
    /** El total de la factura, en positivo. */
    total: number
    gastos: GastoDeFactura[]
    /** El nombre del socio que pagó. Sin él, es común. */
    pagadoPor?: string
    lectura: LecturaFactura
  },
): Promise<number[]> {
  const f = await db.facturas.get(id)
  if (!f) throw new Error('La factura ya no está.')
  // El lienzo no espera a la base de datos: la foto se achica antes.
  let fotos = f.fotos
  try {
    fotos = await Promise.all(f.fotos.map((x) => achicarFoto(x)))
  } catch {
    // Se queda la que había.
  }
  const proveedor = lectura.proveedor.trim() || undefined
  const meta: FacturaDeGasto = { id, ncf: lectura.ncf, rnc: lectura.rnc, proveedor, total: centavos(total) }
  const quien = pagadoPor ? claveNombre(pagadoPor) : ''
  const ahora = Date.now()

  const ids = await db.transaction('rw', [db.gastos, db.lotes, db.facturas], async () => {
    const actual = await db.facturas.get(id)
    // Dos toques en Guardar no anotan la factura dos veces.
    if (!actual || actual.estado === 'guardada') throw new Error('Esta factura ya se guardó.')
    const nuevos: number[] = []
    for (const g of gastos) {
      const lote = await db.lotes.get(g.loteId)
      if (!lote) throw new Error('No está el ciclo de uno de los gastos.')
      // Se busca por el nombre que se vio en la hoja: el socio sin nombre es «Socio 2».
      const i =
        quien && (lote.socios?.length ?? 0) >= 2
          ? lote.socios!.findIndex((s, j) => claveNombre(nombreSocio(s, j)) === quien)
          : -1
      const alimento = g.categoria === 'alimento'
      const qq = alimento && g.cantidadQq && g.cantidadQq > 0 ? g.cantidadQq : undefined
      nuevos.push(
        await db.gastos.add({
          loteId: g.loteId,
          categoria: g.categoria,
          monto: centavos(signo * Math.abs(g.monto)),
          fecha,
          descripcion: g.descripcion?.trim() || undefined,
          cantidadQq: qq != null ? signo * qq : undefined,
          fase: alimento ? g.fase : undefined,
          pagadoPor: i >= 0 ? i : undefined,
          factura: meta,
          // Uno detrás del otro, en el orden de la factura: el número ya no lo dice.
          creado: ahora + nuevos.length,
        }),
      )
      // La factura de los pollitos dice de qué incubadora vinieron, si el ciclo no lo tiene.
      if (g.categoria === 'aves' && signo > 0 && proveedor && !lote.incubadora)
        await db.lotes.update(lote.id, { incubadora: proveedor.slice(0, 60) })
    }
    await db.facturas.update(id, {
      estado: 'guardada',
      fotos,
      proveedor,
      total: centavos(signo * total),
      error: undefined,
    })
    return nuevos
  })
  if (gastos.some((g) => g.categoria === 'alimento')) aprenderPreciosAlimento().catch(() => {})
  return ids
}

// ---------------------------------------------------------------------------
// Las fotos que ya no sirven

function facturasDelRespaldo(json: string): string[] {
  try {
    const data = JSON.parse(json) as { gastos?: { factura?: { id?: unknown } }[] }
    return (data.gastos ?? []).map((g) => g.factura?.id).filter((x): x is string => typeof x === 'string')
  } catch {
    return []
  }
}

/**
 * Las fotos de facturas guardadas cuyos gastos ya se borraron: pesan, y ya no
 * son comprobante de nada. Las de lo que había antes de restaurar un respaldo
 * se quedan: eso puede volver desde Ajustes.
 */
export async function limpiarFacturasSueltas() {
  const guardadas = (await db.facturas.where('estado').equals('guardada').primaryKeys()) as string[]
  if (!guardadas.length) return
  const usadas = new Set<string>()
  await db.gastos.each((g) => {
    if (g.factura?.id) usadas.add(g.factura.id)
  })
  const copia = await db.copias.orderBy('creado').last()
  if (copia) for (const id of facturasDelRespaldo(copia.json)) usadas.add(id)
  const sueltas = guardadas.filter((id) => !usadas.has(id))
  if (sueltas.length) await db.facturas.bulkDelete(sueltas)
}
