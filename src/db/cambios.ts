import type { DBCore, DBCoreMutateRequest, DBCoreMutateResponse, Middleware, Transaction } from 'dexie'
import { conectada } from '../lib/conexion'

// Lo que hace que el teléfono y la PC tengan lo mismo. Va debajo de todas las
// escrituras de la base, así que no hay que acordarse de nada al escribir una
// hoja nueva:
//
// 1. Cada fila nueva recibe un número al azar entre 2⁵² y 2⁵³, y no el
//    siguiente de la lista: el teléfono y la PC anotan a la vez sin pasarse
//    números, y con números seguidos los dos le darían el 41 a gastos
//    distintos. Al azar, que dos coincidan es una en millones de millones.
// 2. Con la granja conectada, cada fila que cambia o se borra se anota en
//    `cambios`, en la misma transacción: si la escritura se deshace, la nota
//    también. Lo anotado se manda y se borra cuando el servidor lo recibe.

export const TABLAS_SYNC = [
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

export type TablaSync = (typeof TABLAS_SYNC)[number]

const SYNC = new Set<string>(TABLAS_SYNC)

export const esTablaSync = (t: string): t is TablaSync => SYNC.has(t)

/**
 * Un cambio por mandar: el último de cada fila. Los ajustes de la granja y la
 * revisión con IA de cada ciclo, que no están en la base, van como una fila más.
 */
export interface Cambio {
  /** `tabla:id`. */
  k: string
  tabla: TablaSync | 'ajustes' | 'revisiones'
  id: number | string
  /** Al azar en cada cambio: si la fila cambia otra vez mientras se manda, la nota no se borra. */
  n: number
  ts: number
}

export const claveCambio = (tabla: string, id: number | string) => `${tabla}:${id}`

/** Un número al azar entre 2⁵² y 2⁵³ − 1: entero exacto en JavaScript y nunca uno de los de antes. */
export function idNuevo(): number {
  const [a, b] = crypto.getRandomValues(new Uint32Array(2))
  return 2 ** 52 + (a & 0xfffff) * 2 ** 32 + b
}

// Las transacciones que aplican lo que llegó del servidor: eso no se vuelve a
// mandar.
const sinRegistro = new WeakSet<object>()

export function sinRegistrar(tx: Transaction) {
  sinRegistro.add(tx.idbtrans)
}

let oyente: (() => void) | undefined

/** Avisa cuando se anotó algo por mandar. */
export function alAnotar(f: (() => void) | undefined) {
  oyente = f
}

function conIdNuevo(v: unknown): unknown {
  if (!v || typeof v !== 'object' || (v as { id?: unknown }).id != null) return v
  return { ...v, id: idNuevo() }
}

export const registroDeCambios: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'registroDeCambios',
  create(down) {
    return {
      ...down,
      transaction(stores, mode, options) {
        const anotar =
          mode === 'readwrite' && !stores.includes('cambios') && stores.some((s) => SYNC.has(s)) && conectada()
        return down.transaction(anotar ? [...stores, 'cambios'] : stores, mode, options)
      },
      table(nombre) {
        const tabla = down.table(nombre)
        if (!SYNC.has(nombre)) return tabla
        return {
          ...tabla,
          async mutate(req: DBCoreMutateRequest): Promise<DBCoreMutateResponse> {
            if (
              (req.type === 'add' || req.type === 'put') &&
              !req.keys &&
              req.values.some((v) => (v as { id?: unknown } | null)?.id == null)
            ) {
              req = { ...req, values: req.values.map(conIdNuevo) }
            }
            const trans = req.trans as unknown as IDBTransaction
            const anotar =
              trans.mode === 'readwrite' &&
              !sinRegistro.has(trans) &&
              !!trans.objectStoreNames?.contains('cambios') &&
              conectada()
            // Para borrar por rango —vaciar la tabla— hay que saber antes qué
            // filas había.
            let enRango: readonly unknown[] = []
            if (anotar && req.type === 'deleteRange') {
              enRango = (
                await tabla.query({
                  trans: req.trans,
                  values: false,
                  query: { index: tabla.schema.primaryKey, range: req.range },
                })
              ).result
            }
            const res = await tabla.mutate(req)
            if (!anotar) return res
            const ok = (_: unknown, i: number) => !res.failures[i]
            const ids =
              req.type === 'deleteRange'
                ? res.numFailures
                  ? []
                  : enRango
                : req.type === 'delete'
                  ? req.keys.filter(ok)
                  : (res.results ?? req.keys ?? req.values.map((v) => (v as { id?: unknown } | null)?.id)).filter(
                      (k, i) => k != null && ok(k, i),
                    )
            if (ids.length) {
              const ts = Date.now()
              await down.table('cambios').mutate({
                type: 'put',
                trans: req.trans,
                values: ids.map(
                  (id): Cambio => ({
                    k: claveCambio(nombre, id as number),
                    tabla: nombre as TablaSync,
                    id: id as number,
                    n: idNuevo(),
                    ts,
                  }),
                ),
              })
              oyente?.()
            }
            return res
          },
        }
      },
    }
  },
}
