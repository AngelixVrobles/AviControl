import 'fake-indexeddb/auto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoriaStorage } from '../test/storage'
import {
  ErrorSync,
  idDeGranja,
  revisarCodigo,
  revisarCuerpo,
  sincronizar as servidor,
  type Consulta,
  type FilaEnviada,
} from '../../api/sync'
import { db, type Gasto, type Lote } from './schema'
import { crearGranja, desconectar, encolarTodo, leerEstado, sincronizar, unirse, usarAgenda } from './sincronia'
import { guardarRevision, revisionGuardada } from '../lib/revisiones'
import { leerConexion } from '../lib/conexion'
import { getSettings, saveSettings } from '../lib/settings'

// Este teléfono contra el servidor de verdad, con su Postgres en memoria. La
// otra computadora de la granja habla con el servidor directamente.
let pg: PGlite
let q: Consulta
let llamadas = 0

beforeAll(async () => {
  // Que arranque antes de que la prueba ponga su `window`: con él, se cree en un navegador.
  pg = await PGlite.create()
  q = async (texto, params) => (await pg.query<Record<string, unknown>>(texto, params)).rows
})

async function fetchFalso(_url: string, init: RequestInit): Promise<Response> {
  llamadas++
  const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status })
  try {
    const codigo = revisarCodigo(new Headers(init.headers).get('authorization'))
    const { desde, cambios } = revisarCuerpo(JSON.parse(String(init.body)))
    return json(await servidor(q, await idDeGranja(codigo), desde, cambios))
  } catch (e) {
    if (e instanceof ErrorSync) return json({ error: e.codigo }, e.estado)
    throw e
  }
}

beforeEach(async () => {
  vi.stubGlobal('localStorage', memoriaStorage())
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('fetch', fetchFalso)
  await Promise.all(db.tables.map((t) => t.clear()))
  await pg.exec('DROP TABLE IF EXISTS filas; DROP TABLE IF EXISTS granjas')
  llamadas = 0
})
afterAll(() => vi.unstubAllGlobals())

const lote = (patch: Partial<Lote> = {}) =>
  ({
    tipo: 'engorde',
    nombre: 'Ciclo 1',
    fechaInicio: '2026-11-01',
    cantidadInicial: 1000,
    costoInicial: 45000,
    estado: 'activo',
    creado: 1,
    ...patch,
  }) as Lote

const gasto = (loteId: number, patch: Partial<Gasto> = {}) =>
  ({ loteId, categoria: 'alimento', monto: 2500, fecha: '2026-11-02', creado: 2, ...patch }) as Gasto

/** Lo que la otra computadora ve en el servidor. */
async function enElServidor(codigo: string) {
  const r = await servidor(q, await idDeGranja(codigo), 0, [])
  return new Map(r.cambios.map((c) => [`${c.tabla}:${c.id}`, c.datos]))
}

/** La otra computadora manda filas. */
async function laOtraManda(codigo: string, filas: FilaEnviada[]) {
  await servidor(q, await idDeGranja(codigo), 0, filas)
}

describe('el teléfono crea la granja', () => {
  it('sube todo lo que tenía, con los ajustes, y queda al día', async () => {
    saveSettings({ granja: 'Granja Los Pinos', ultimoRespaldo: '2026-11-30' })
    const l = await db.lotes.add(lote())
    const g = await db.gastos.add(gasto(l))
    const codigo = await crearGranja()
    expect(leerConexion()?.codigo).toBe(codigo)
    await sincronizar()
    expect(await db.cambios.count()).toBe(0)
    const servidorVe = await enElServidor(codigo)
    expect(servidorVe.get(`lotes:${l}`)).toMatchObject({ id: l, nombre: 'Ciclo 1' })
    expect(servidorVe.get(`gastos:${g}`)).toMatchObject({ id: g, monto: 2500 })
    // Los ajustes de la granja van; cuándo se respaldó en este teléfono, no.
    expect(servidorVe.get('ajustes:granja')).toMatchObject({ granja: 'Granja Los Pinos' })
    expect(servidorVe.get('ajustes:granja')).not.toHaveProperty('ultimoRespaldo')
    expect(leerEstado().error).toBeUndefined()
    expect(leerConexion()?.ultima).toBeTypeOf('number')
  })

  it('lo que se anota después se manda, y lo que anota la otra llega', async () => {
    const codigo = await crearGranja()
    await sincronizar()
    const l = await db.lotes.add(lote())
    await sincronizar()
    expect((await enElServidor(codigo)).get(`lotes:${l}`)).toMatchObject({ nombre: 'Ciclo 1' })

    // La PC anota un gasto y cambia el nombre del ciclo.
    const g = 2 ** 52 + 77
    await laOtraManda(codigo, [
      { tabla: 'gastos', id: String(g), datos: { ...gasto(l), id: g } },
      { tabla: 'lotes', id: String(l), datos: { ...lote({ nombre: 'Ciclo de diciembre' }), id: l } },
    ])
    await sincronizar()
    expect((await db.gastos.get(g))?.monto).toBe(2500)
    expect((await db.lotes.get(l))?.nombre).toBe('Ciclo de diciembre')
    // Lo que llegó no se vuelve a mandar.
    expect(await db.cambios.count()).toBe(0)

    // La PC borra el gasto.
    await laOtraManda(codigo, [{ tabla: 'gastos', id: String(g), datos: null }])
    await sincronizar()
    expect(await db.gastos.get(g)).toBeUndefined()
  })

  it('si los dos cambian lo mismo, lo de aquí que no se ha mandado no se pisa: se manda y queda', async () => {
    const codigo = await crearGranja()
    const l = await db.lotes.add(lote())
    await sincronizar()
    await db.lotes.update(l, { nombre: 'Lo del teléfono' })
    await laOtraManda(codigo, [{ tabla: 'lotes', id: String(l), datos: { ...lote({ nombre: 'Lo de la PC' }), id: l } }])
    await sincronizar()
    expect((await db.lotes.get(l))?.nombre).toBe('Lo del teléfono')
    expect((await enElServidor(codigo)).get(`lotes:${l}`)).toMatchObject({ nombre: 'Lo del teléfono' })
  })

  it('los ajustes que llegan cambian los de la granja, no los de este teléfono', async () => {
    saveSettings({ ultimoRespaldo: '2026-12-01' })
    const codigo = await crearGranja()
    await sincronizar()
    await laOtraManda(codigo, [{ tabla: 'ajustes', id: 'granja', datos: { ...getSettings(), granja: 'Desde la PC', ultimoRespaldo: '2020-01-01' } }])
    await sincronizar()
    expect(getSettings()).toMatchObject({ granja: 'Desde la PC', ultimoRespaldo: '2026-12-01' })
  })

  it('con muchas filas, sube por partes', async () => {
    const l = await db.lotes.add(lote())
    await db.registros.bulkAdd(
      Array.from({ length: 950 }, (_, i) => ({
        loteId: l,
        fecha: `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
        mortalidad: 1,
        descarte: 0,
        alimentoLb: 10,
        creado: i,
      })),
    )
    const codigo = await crearGranja()
    await sincronizar()
    expect(llamadas).toBeGreaterThanOrEqual(3)
    expect(await db.cambios.count()).toBe(0)
    expect((await enElServidor(codigo)).size).toBe(952)
  })

  it('si el servidor perdió la base, lo vuelve a subir todo', async () => {
    const codigo = await crearGranja()
    const l = await db.lotes.add(lote())
    await sincronizar()
    await pg.exec('DROP TABLE filas; DROP TABLE granjas')
    await sincronizar()
    expect(leerEstado().error).toBeUndefined()
    expect((await enElServidor(codigo)).get(`lotes:${l}`)).toMatchObject({ nombre: 'Ciclo 1' })
  })

  it('sin servidor queda pendiente y lo dice', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await crearGranja()
    await db.lotes.add(lote())
    await sincronizar()
    expect(leerEstado().error).toBe('conexion')
    expect(await db.cambios.count()).toBe(2)
    vi.stubGlobal('fetch', async () => new Response('<!doctype html>', { status: 404 }))
    await sincronizar()
    expect(leerEstado().error).toBe('sin_servidor')
  })
})

describe('la PC se une a la granja', () => {
  async function granjaDelTelefono() {
    const l = await db.lotes.add(lote({ nombre: 'Del teléfono' }))
    const g = await db.gastos.add(gasto(l))
    saveSettings({ granja: 'Granja Los Pinos' })
    const codigo = await crearGranja()
    await sincronizar()
    // Ahora esta base es la de la PC, con lo suyo.
    await desconectar()
    await Promise.all(db.tables.map((t) => t.clear()))
    saveSettings({ granja: 'Mi granja' })
    return { codigo, l, g }
  }

  it('baja todo, y lo que tenía queda como copia', async () => {
    const { codigo, l, g } = await granjaDelTelefono()
    await db.lotes.add(lote({ nombre: 'De prueba en la PC' }))
    expect(await unirse(codigo.toLowerCase().replace(/(.{4})/g, '$1 '))).toBe('bajo')
    expect((await db.lotes.toArray()).map((x) => x.nombre)).toEqual(['Del teléfono'])
    expect((await db.gastos.get(g))?.loteId).toBe(l)
    expect(getSettings().granja).toBe('Granja Los Pinos')
    expect((await db.copias.toArray()).map((c) => c.resumen)).toEqual(['1 ciclo y 0 registros'])
    expect(await db.cambios.count()).toBe(0)
    expect(leerConexion()).toMatchObject({ codigo })
    // Desde aquí, lo que anota la PC también se manda.
    const nuevo = await db.gastos.add(gasto(l, { monto: 900 }))
    await sincronizar()
    expect((await enElServidor(codigo)).get(`gastos:${nuevo}`)).toMatchObject({ monto: 900 })
  })

  it('si la granja del código está vacía, lo que hay aquí sube a ella', async () => {
    const codigo = await crearGranja()
    await sincronizar()
    // La agenda de una granja sin ciclos no son datos.
    await laOtraManda(codigo, [{ tabla: 'agenda', id: 'granja', datos: { v: 1, eventos: [] } }])
    await desconectar()
    const l = await db.lotes.add(lote({ nombre: 'Lo que había en el teléfono' }))
    expect(await unirse(codigo)).toBe('subio')
    expect((await db.lotes.toArray()).map((x) => x.nombre)).toEqual(['Lo que había en el teléfono'])
    expect((await enElServidor(codigo)).get(`lotes:${l}`)).toMatchObject({ nombre: 'Lo que había en el teléfono' })
    expect(await db.copias.count()).toBe(0)
  })

  it('un código que no es de ninguna granja no borra nada', async () => {
    await granjaDelTelefono()
    await db.lotes.add(lote({ nombre: 'De la PC' }))
    await expect(unirse('ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ')).rejects.toMatchObject({ codigo: 'no_existe' })
    await expect(unirse('ABC')).rejects.toMatchObject({ codigo: 'codigo' })
    expect((await db.lotes.toArray()).map((x) => x.nombre)).toEqual(['De la PC'])
    expect(leerConexion()).toBeNull()
  })
})

describe('desconectar', () => {
  it('deja los datos y deja de anotar', async () => {
    await crearGranja()
    await sincronizar()
    await db.lotes.add(lote())
    await desconectar()
    llamadas = 0
    expect(await db.cambios.count()).toBe(0)
    await db.lotes.add(lote())
    expect(await db.cambios.count()).toBe(0)
    expect(await db.lotes.count()).toBe(2)
    // Sin conexión, sincronizar no llama a nadie.
    await sincronizar()
    expect(llamadas).toBe(0)
  })

  it('encolar todo, conectada, deja una nota por fila y una por los ajustes', async () => {
    await crearGranja()
    await db.cambios.clear()
    await db.lotes.add(lote())
    await db.cambios.clear()
    await encolarTodo()
    expect((await db.cambios.toArray()).map((c) => c.tabla).sort()).toEqual(['ajustes', 'lotes'])
  })
})

describe('lo que va al servidor para los avisos', () => {
  const revision = {
    titular: 'El peso va bien; ojo con el agua',
    puntos: [{ tipo: 'ojo' as const, texto: 'El agua bajó el sábado.' }],
    creado: 1000,
    dia: 14,
  }

  it('la agenda va al quedar al día, y solo cuando cambió', async () => {
    let n = 0
    usarAgenda(async () => ({ v: 1, hoy: '2026-12-07', n }))
    try {
      const codigo = await crearGranja()
      await sincronizar()
      expect((await enElServidor(codigo)).get('agenda:granja')).toEqual({ v: 1, hoy: '2026-12-07', n: 0 })
      llamadas = 0
      await sincronizar()
      expect(llamadas).toBe(1)
      n = 1
      await sincronizar()
      expect(llamadas).toBe(3)
      expect((await enElServidor(codigo)).get('agenda:granja')).toMatchObject({ n: 1 })
      // Si falla al armarla, lo demás se sincroniza igual.
      usarAgenda(async () => {
        throw new Error('sin cuentas')
      })
      const g = await db.gastos.add(gasto(1))
      vi.spyOn(console, 'error').mockImplementationOnce(() => {})
      await sincronizar()
      expect(leerEstado().error).toBeUndefined()
      expect((await enElServidor(codigo)).get(`gastos:${g}`)).toMatchObject({ monto: 2500 })
    } finally {
      usarAgenda(undefined)
    }
  })

  it('la revisión del lunes baja al ciclo, y la que se pidió aquí sube', async () => {
    const codigo = await crearGranja()
    await sincronizar()
    await laOtraManda(codigo, [{ tabla: 'revisiones', id: '7', datos: { ...revision, semanal: true } }])
    await sincronizar()
    expect(revisionGuardada(7)).toMatchObject({ titular: revision.titular, dia: 14, semanal: true })
    // Una que no es revisión no se guarda.
    await laOtraManda(codigo, [{ tabla: 'revisiones', id: '8', datos: { titular: '' } }])
    await sincronizar()
    expect(revisionGuardada(8)).toBeUndefined()

    guardarRevision(9, { ...revision, creado: 2000 })
    await encolarTodo()
    await sincronizar()
    expect((await enElServidor(codigo)).get('revisiones:9')).toMatchObject({ titular: revision.titular, creado: 2000 })
  })

  it('una revisión más vieja que la de aquí no la reemplaza', async () => {
    const codigo = await crearGranja()
    await sincronizar()
    guardarRevision(7, { ...revision, titular: 'La nueva', creado: 5000 })
    await laOtraManda(codigo, [{ tabla: 'revisiones', id: '7', datos: { ...revision, titular: 'La vieja' } }])
    await sincronizar()
    expect(revisionGuardada(7)?.titular).toBe('La nueva')
  })
})
