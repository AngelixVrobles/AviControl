import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoriaStorage } from '../test/storage'
import { CLAVE_CONEXION } from '../lib/conexion'
import { db, type Gasto } from './schema'
import { alAnotar, sinRegistrar } from './cambios'

const conectar = () =>
  localStorage.setItem(CLAVE_CONEXION, JSON.stringify({ codigo: '0123456789ABCDEFGHJKMNPQ', cursor: 0 }))

const gasto = (patch: Partial<Gasto> = {}) =>
  ({ loteId: 7, categoria: 'otros', monto: 100, fecha: '2026-11-02', creado: 1, ...patch }) as Gasto

const pendientes = async () => (await db.cambios.toArray()).map((c) => c.k).sort()

describe('el registro de cambios', () => {
  beforeEach(async () => {
    vi.stubGlobal('localStorage', memoriaStorage())
    await Promise.all(db.tables.map((t) => t.clear()))
  })
  afterAll(() => vi.unstubAllGlobals())

  it('cada fila nueva lleva un número al azar entre 2⁵² y 2⁵³, y no el siguiente', async () => {
    const ids = [await db.gastos.add(gasto()), await db.gastos.add(gasto()), ...(await db.registros.bulkAdd(
      [{ loteId: 7, fecha: '2026-11-02', mortalidad: 0, descarte: 0, alimentoLb: 0, creado: 1 }],
      { allKeys: true },
    ))] as number[]
    for (const id of ids) {
      expect(Number.isSafeInteger(id)).toBe(true)
      expect(id).toBeGreaterThanOrEqual(2 ** 52)
    }
    expect(new Set(ids).size).toBe(3)
    // El objeto que se guardó sabe su número, como con los números seguidos.
    const g = gasto()
    const id = await db.gastos.add(g)
    expect(g.id).toBe(id)
    expect((await db.gastos.get(id))?.monto).toBe(100)
  })

  it('el número que ya trae una fila se respeta: un respaldo vuelve con los suyos', async () => {
    await db.gastos.bulkAdd([gasto({ id: 3 }), gasto({ id: 9 })])
    expect(await db.gastos.toCollection().primaryKeys()).toEqual([3, 9])
  })

  it('sin la granja conectada no se anota nada', async () => {
    const id = await db.gastos.add(gasto())
    await db.gastos.update(id, { monto: 5 })
    await db.gastos.delete(id)
    expect(await db.cambios.count()).toBe(0)
  })

  it('conectada, se anota lo que se agrega, cambia o borra, una vez por fila', async () => {
    conectar()
    const avisos = vi.fn()
    alAnotar(avisos)
    const a = await db.gastos.add(gasto())
    const b = await db.lotes.add({
      tipo: 'engorde',
      nombre: 'Ciclo 1',
      fechaInicio: '2026-11-01',
      cantidadInicial: 100,
      costoInicial: 0,
      estado: 'activo',
      creado: 1,
    } as never)
    expect(await pendientes()).toEqual([`gastos:${a}`, `lotes:${b}`].sort())
    const antes = (await db.cambios.get(`gastos:${a}`))!.n
    await db.gastos.update(a, { monto: 5 })
    const despues = (await db.cambios.get(`gastos:${a}`))!
    expect(despues.n).not.toBe(antes)
    expect(despues).toMatchObject({ tabla: 'gastos', id: a })
    await db.gastos.delete(a)
    expect(await pendientes()).toEqual([`gastos:${a}`, `lotes:${b}`].sort())
    expect(avisos).toHaveBeenCalledTimes(4)
    alAnotar(undefined)
  })

  it('borrar por consulta o vaciar la tabla anota cada fila que se fue', async () => {
    const [x, y, z] = (await db.gastos.bulkAdd([gasto(), gasto(), gasto({ loteId: 8 })], { allKeys: true })) as number[]
    conectar()
    await db.gastos.where('loteId').equals(7).delete()
    expect(await pendientes()).toEqual([`gastos:${x}`, `gastos:${y}`].sort())
    await db.cambios.clear()
    await db.gastos.clear()
    expect(await pendientes()).toEqual([`gastos:${z}`])
  })

  it('dentro de una transacción, y si se deshace, la nota también', async () => {
    conectar()
    await db.transaction('rw', db.gastos, async () => {
      await db.gastos.add(gasto())
      await db.gastos.add(gasto())
    })
    expect(await db.cambios.count()).toBe(2)
    await expect(
      db.transaction('rw', db.gastos, async () => {
        await db.gastos.add(gasto())
        throw new Error('algo')
      }),
    ).rejects.toThrow('algo')
    expect(await db.cambios.count()).toBe(2)
    expect(await db.gastos.count()).toBe(2)
  })

  it('lo que llega del servidor se guarda sin anotarse otra vez', async () => {
    conectar()
    await db.transaction('rw', [db.gastos, db.cambios], async (tx) => {
      sinRegistrar(tx)
      await db.gastos.bulkPut([gasto({ id: 2 ** 52 + 1 }), gasto({ id: 2 ** 52 + 2 })])
      await db.gastos.delete(2 ** 52 + 1)
    })
    expect(await db.cambios.count()).toBe(0)
    expect(await db.gastos.count()).toBe(1)
  })

  it('las fotos de las facturas y las copias no se anotan: se quedan en su teléfono', async () => {
    conectar()
    await db.facturas.add({ id: 'f1', estado: 'pendiente', fotos: [], creado: 1 })
    await db.copias.add({ creado: 1, json: '{}', resumen: '' })
    expect(await db.cambios.count()).toBe(0)
  })
})
