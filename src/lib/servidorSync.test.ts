import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  ErrorSync,
  POST,
  idDeGranja,
  revisarCodigo,
  revisarCuerpo,
  sincronizar,
  type Consulta,
  type FilaEnviada,
} from '../../api/sync'

// El servidor de la granja con un Postgres de verdad, en memoria. Arrancarlo
// tarda: uno para todas las pruebas, vacío al empezar cada una.
let pg: PGlite
let q: Consulta

beforeAll(async () => {
  pg = await PGlite.create()
  q = async (texto, params) => (await pg.query<Record<string, unknown>>(texto, params)).rows
})

beforeEach(async () => {
  await pg.exec('DROP TABLE IF EXISTS filas; DROP TABLE IF EXISTS granjas')
})

const fila = (id: number, datos: Record<string, unknown> | null = { id, monto: id }): FilaEnviada => ({
  tabla: 'gastos',
  id: String(id),
  datos,
})

const error = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e instanceof ErrorSync ? `${e.estado} ${e.codigo}` : String(e)
  }
  return 'sin error'
}

describe('el servidor de la granja', () => {
  it('el primer envío crea la granja, y quien llega después baja todo', async () => {
    const r = await sincronizar(q, 'g1', 0, [fila(1), fila(2), fila(3)])
    // Lo que se acaba de mandar no se devuelve.
    expect(r).toMatchObject({ cambios: [], cursor: 3, mas: false })
    const pc = await sincronizar(q, 'g1', 0, [])
    expect(pc.cambios.map((c) => [c.id, c.v, c.datos])).toEqual([
      ['1', 1, { id: 1, monto: 1 }],
      ['2', 2, { id: 2, monto: 2 }],
      ['3', 3, { id: 3, monto: 3 }],
    ])
    expect(pc.cursor).toBe(3)
    expect(pc.serie).toBe(r.serie)
  })

  it('sin la granja, solo preguntar no la crea: un código mal escrito no abre una vacía', async () => {
    expect(await error(sincronizar(q, 'nadie', 0, []))).toBe('404 no_existe')
    expect((await pg.query('SELECT count(*)::int AS n FROM granjas')).rows).toEqual([{ n: 0 }])
  })

  it('cada granja ve lo suyo', async () => {
    await sincronizar(q, 'g1', 0, [fila(1)])
    await sincronizar(q, 'g2', 0, [fila(1, { id: 1, monto: 99 })])
    expect((await sincronizar(q, 'g1', 0, [])).cambios.map((c) => c.datos)).toEqual([{ id: 1, monto: 1 }])
    expect((await sincronizar(q, 'g2', 0, [])).cambios.map((c) => c.datos)).toEqual([{ id: 1, monto: 99 }])
  })

  it('una fila que cambia toma un número nuevo, y se baja solo como quedó', async () => {
    await sincronizar(q, 'g1', 0, [fila(1), fila(2)])
    const pc = await sincronizar(q, 'g1', 0, [])
    // El teléfono corrige el 1 y borra el 2.
    await sincronizar(q, 'g1', 2, [fila(1, { id: 1, monto: 50 }), fila(2, null)])
    const r = await sincronizar(q, 'g1', pc.cursor, [])
    expect(r.cambios.map((c) => [c.id, c.v, c.datos])).toEqual([
      ['1', 3, { id: 1, monto: 50 }],
      ['2', 4, null],
    ])
    // Desde el principio, cada fila una sola vez.
    expect((await sincronizar(q, 'g1', 0, [])).cambios.map((c) => c.id)).toEqual(['1', '2'])
  })

  it('manda y baja en la misma vuelta: lo del otro sí llega, lo propio no', async () => {
    await sincronizar(q, 'g1', 0, [fila(1)])
    await sincronizar(q, 'g1', 1, [fila(2)])
    // La PC, que bajó hasta el 1, manda el 3 y recibe el 2 del teléfono.
    const r = await sincronizar(q, 'g1', 1, [fila(3)])
    expect(r.cambios.map((c) => c.id)).toEqual(['2'])
    expect(r.cursor).toBe(3)
  })

  it('con muchos cambios baja por partes, sin saltarse ninguno', async () => {
    await sincronizar(q, 'g1', 0, [1, 2, 3, 4, 5].map((i) => fila(i)))
    const a = await sincronizar(q, 'g1', 0, [], 2)
    expect([a.cambios.map((c) => c.id), a.cursor, a.mas]).toEqual([['1', '2'], 2, true])
    const b = await sincronizar(q, 'g1', a.cursor, [], 2)
    expect([b.cambios.map((c) => c.id), b.cursor, b.mas]).toEqual([['3', '4'], 4, true])
    const c = await sincronizar(q, 'g1', b.cursor, [], 2)
    expect([c.cambios.map((x) => x.id), c.cursor, c.mas]).toEqual([['5'], 5, false])
  })

  it('si la app ya bajó más de lo que hay, la base es otra: que lo mande todo', async () => {
    await sincronizar(q, 'g1', 0, [fila(1)])
    expect(await sincronizar(q, 'g1', 40, [])).toMatchObject({ reiniciada: true, cursor: 0 })
  })

  it('las tablas se crean solas la primera vez', async () => {
    expect((await pg.query("SELECT to_regclass('filas') AS t")).rows).toEqual([{ t: null }])
    await sincronizar(q, 'g1', 0, [fila(1)])
    expect((await pg.query("SELECT to_regclass('filas')::text AS t")).rows).toEqual([{ t: 'filas' }])
  })
})

describe('lo que se acepta', () => {
  it('solo filas de tablas conocidas, con su número y la fila o null', () => {
    expect(revisarCuerpo({ desde: 4, cambios: [fila(1), fila(2, null)] }).cambios).toHaveLength(2)
    expect(revisarCuerpo({}).desde).toBe(0)
    for (const malo of [
      null,
      { desde: -1 },
      { desde: 1.5 },
      { cambios: 'x' },
      { cambios: [{ tabla: 'usuarios', id: '1', datos: {} }] },
      { cambios: [{ tabla: 'gastos', id: 'a b', datos: {} }] },
      { cambios: [{ tabla: 'gastos', id: '1', datos: [1] }] },
      { cambios: [{ tabla: 'gastos', id: 1, datos: {} }] },
      { cambios: Array.from({ length: 501 }, (_, i) => fila(i)) },
    ])
      expect(() => revisarCuerpo(malo)).toThrow(ErrorSync)
  })

  it('una fila repetida en el mismo envío: vale la última', () => {
    const { cambios } = revisarCuerpo({ cambios: [fila(1), fila(2), fila(1, { id: 1, monto: 7 })] })
    expect(cambios.map((c) => [c.id, c.datos?.monto])).toEqual([
      ['2', 2],
      ['1', 7],
    ])
  })

  it('el código va en la cabecera, y solo uno que pudo salir de la app', async () => {
    expect(revisarCodigo('Bearer 0123456789abcdefghjkmnpq')).toBe('0123456789ABCDEFGHJKMNPQ')
    expect(() => revisarCodigo('Bearer 0123456789ABCDEFGHJKMNPU')).toThrow(ErrorSync)
    expect(() => revisarCodigo('Bearer corto')).toThrow(ErrorSync)
    expect(() => revisarCodigo(null)).toThrow(ErrorSync)
    // La granja se guarda por el hash: el código no queda en la base.
    const id = await idDeGranja('0123456789ABCDEFGHJKMNPQ')
    expect(id).toMatch(/^[0-9a-f]{64}$/)
    expect(id).toBe(await idDeGranja('0123456789ABCDEFGHJKMNPQ'))
  })

  it('sin la base conectada en Vercel lo dice, en vez de fallar callado', async () => {
    const antes = { ...process.env }
    delete process.env.DATABASE_URL
    delete process.env.POSTGRES_URL
    delete process.env.NEON_DATABASE_URL
    const r = await POST(new Request('https://x/api/sync', { method: 'POST', body: '{}' }))
    expect(r.status).toBe(503)
    expect(await r.json()).toEqual({ error: 'sin_base' })
    process.env = antes
  })
})
