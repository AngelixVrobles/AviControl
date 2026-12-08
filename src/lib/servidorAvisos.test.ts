import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CREAR_TABLAS, sincronizar, type Consulta } from '../../api/sync'
import { CREAR_TABLAS_AVISOS, fechaEnPalabras, hoyEn, leerAgenda } from '../../api/_servidor'
import {
  avisarGranja,
  avisarUrgentes,
  leerSuscripcion,
  suscribir,
  type Aviso,
  type Mandador,
  type Resultado,
  type Suscripcion,
} from '../../api/_push'
import { enHora, tareaLunes, tareaManana, tareaTarde } from '../../api/_tareas'
import { VERSION_RESPALDO as VERSION_DEL_SERVIDOR, type Correo, type Revisor } from '../../api/_semana'
import { armarIcs } from '../../api/_calendario'
import { tokenCalendario } from '../../api/calendario'
import { VERSION_RESPALDO } from '../db/respaldo'
import { validarRespaldo } from './respaldo'

// Los avisos, el calendario y lo del lunes, con un Postgres de verdad en
// memoria. Lo que sale —los avisos, el correo, la revisión— lo recibe una
// función de prueba en vez del teléfono, Gmail o Claude.
let pg: PGlite
let q: Consulta

beforeAll(async () => {
  pg = await PGlite.create()
  q = async (texto, params) => (await pg.query<Record<string, unknown>>(texto, params)).rows
})

beforeEach(async () => {
  await pg.exec(
    'DROP TABLE IF EXISTS filas, granjas, avisos, hechos, calendarios, servidor',
  )
  for (const s of [...CREAR_TABLAS, ...CREAR_TABLAS_AVISOS]) await q(s, [])
})

// El lunes 7 de diciembre de 2026, a las 7:20 de la mañana y a las 6:15 de la
// tarde en la República Dominicana (UTC−4).
const MANANA = new Date('2026-12-07T11:20:00Z')
const TARDE = new Date('2026-12-07T22:15:00Z')
const MARTES = new Date('2026-12-08T11:20:00Z')

const agenda = (p: Record<string, unknown> = {}) => ({
  v: 1,
  hoy: '2026-12-07',
  zona: 'America/Santo_Domingo',
  granja: 'Granja La Esperanza',
  eventos: [
    {
      id: 'vacuna-1-gumboro-14',
      fecha: '2026-12-07',
      titulo: 'Gumboro · Pollada 12',
      avisos: { '2026-12-06': 'Mañana toca Gumboro', '2026-12-07': 'Hoy toca Gumboro' },
    },
    {
      id: 'alimento-1-inicio',
      fecha: '2026-12-10',
      titulo: 'Se acaba el inicio · Pollada 12',
      avisos: { '2026-12-07': 'El inicio se acaba el jueves: compra crecimiento' },
    },
  ],
  urgentes: [],
  ciclos: [{ id: 1, nombre: 'Pollada 12', fechaInicio: '2026-11-23' }],
  ...p,
})

const subir = (datos: Record<string, unknown>, granja = 'g1') =>
  sincronizar(q, granja, 0, [{ tabla: 'agenda', id: 'granja', datos }])

const aparato = async (n: string): Promise<Suscripcion> =>
  (await leerSuscripcion({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: `BPk${n}`, auth: `au${n}` } }))!

/** Un mandador que anota lo que manda. */
function cartero(resultado: (s: Suscripcion) => Resultado = () => 'ok') {
  const enviados: (Aviso & { a: string })[] = []
  const mandar: Mandador = async (s, aviso) => {
    enviados.push({ ...aviso, a: s.endpoint.split('/').pop()! })
    return resultado(s)
  }
  return { enviados, mandar }
}

describe('la agenda que sube la app', () => {
  it('lo que no tiene la forma se deja fuera', () => {
    expect(leerAgenda('{roto')).toBeUndefined()
    expect(leerAgenda({ ...agenda(), v: 2 })).toBeUndefined()
    const a = leerAgenda(
      agenda({
        eventos: [{ id: 'x', titulo: 'Sin fecha' }, ...agenda().eventos],
        correo: 'no es un correo',
        revisiones: Array.from({ length: 8 }, (_, i) => ({ loteId: i, nombre: `C${i}`, dia: 9, instrucciones: 'x' })),
      }),
    )!
    expect(a.eventos.map((e) => e.id)).toEqual(['vacuna-1-gumboro-14', 'alimento-1-inicio'])
    expect(a.correo).toBeUndefined()
    expect(a.revisiones).toHaveLength(5)
    expect(leerAgenda(JSON.stringify(agenda({ correo: ' yo@ejemplo.com ' })))?.correo).toBe('yo@ejemplo.com')
  })

  it('el día es el de la granja, no el del servidor', () => {
    // Las 11:30 de la noche del lunes aquí ya son las 3:30 del martes en Londres.
    expect(hoyEn('America/Santo_Domingo', new Date('2026-12-08T03:30:00Z'))).toBe('2026-12-07')
    expect(hoyEn('Zona/Inventada', new Date('2026-12-08T03:30:00Z'))).toBe('2026-12-07')
    expect(fechaEnPalabras('2026-12-07')).toBe('lunes 7 de diciembre')
  })
})

describe('el aviso de la mañana', () => {
  it('dice lo que toca hoy, una sola vez aunque lo llamen dos veces', async () => {
    await subir(agenda())
    await suscribir(q, 'g1', await aparato('telefono'))
    await suscribir(q, 'g1', await aparato('pc'))
    const { enviados, mandar } = cartero()
    expect(await tareaManana(q, MANANA, mandar)).toMatchObject({ granjas: 1, avisos: 2 })
    expect(enviados.map((e) => e.a).sort()).toEqual(['pc', 'telefono'])
    expect(enviados[0]).toMatchObject({
      titulo: 'Hoy en la granja',
      cuerpo: 'Hoy toca Gumboro\nEl inicio se acaba el jueves: compra crecimiento',
      url: '/',
    })
    expect(await tareaManana(q, MANANA, mandar)).toMatchObject({ granjas: 0, avisos: 0 })
    expect(enviados).toHaveLength(2)
  })

  it('sin nada para hoy, sin aparatos o con la agenda vieja, no avisa', async () => {
    const { enviados, mandar } = cartero()
    // Sin aparatos.
    await subir(agenda())
    // Sin nada para hoy: el aviso era de ayer.
    await subir(agenda({ eventos: [{ ...agenda().eventos[0], avisos: { '2026-12-06': 'Mañana toca Gumboro' } }] }), 'g2')
    await suscribir(q, 'g2', await aparato('g2'))
    // La app no se abre hace tres semanas: lo que dice ya no vale.
    await subir(agenda({ hoy: '2026-11-15', eventos: [{ ...agenda().eventos[0], avisos: { '2026-12-07': 'x' } }] }), 'g3')
    await suscribir(q, 'g3', await aparato('g3'))
    await tareaManana(q, MANANA, mandar)
    expect(enviados).toEqual([])
  })

  it('con muchas cosas, tres y cuántas más: en la pantalla bloqueada no cabe más', async () => {
    const eventos = Array.from({ length: 6 }, (_, i) => ({
      id: `e${i}`,
      fecha: '2026-12-07',
      titulo: `Cosa ${i}`,
      avisos: { '2026-12-07': `Cosa ${i}` },
    }))
    await subir(agenda({ eventos }))
    await suscribir(q, 'g1', await aparato('telefono'))
    const { enviados, mandar } = cartero()
    await tareaManana(q, MANANA, mandar)
    expect(enviados[0].cuerpo).toBe('Cosa 0\nCosa 1\nCosa 2\nY 3 cosas más en la app.')
  })
})

describe('el aviso de la tarde', () => {
  const dia = (id: number, loteId: number, extra: Record<string, unknown> = {}) => ({
    tabla: 'registros',
    id: String(id),
    datos: { id, loteId, fecha: '2026-12-07', mortalidad: 0, descarte: 0, alimentoLb: 300, creado: 0, ...extra },
  })

  it('si falta anotar el día, lo dice con el día del ciclo y abre el registro', async () => {
    await subir(agenda())
    await suscribir(q, 'g1', await aparato('telefono'))
    // Un pesaje solo no es el día anotado.
    await sincronizar(q, 'g1', 0, [dia(5, 1, { soloPeso: true })])
    const { enviados, mandar } = cartero()
    expect(await tareaTarde(q, TARDE, mandar)).toMatchObject({ granjas: 1, avisos: 1 })
    expect(enviados[0]).toMatchObject({
      titulo: 'Falta anotar el día',
      cuerpo: 'Falta anotar el día 14: las muertes, el alimento y el agua.',
      url: '/lotes/1?reg=1',
    })
    await tareaTarde(q, TARDE, mandar)
    expect(enviados).toHaveLength(1)
  })

  it('con el día anotado no avisa, y el día que llegan los pollitos tampoco', async () => {
    await subir(agenda())
    await subir(agenda({ ciclos: [{ id: 2, nombre: 'Nueva', fechaInicio: '2026-12-07' }] }), 'g2')
    await suscribir(q, 'g1', await aparato('telefono'))
    await suscribir(q, 'g2', await aparato('otro'))
    await sincronizar(q, 'g1', 0, [dia(5, 1)])
    const { enviados, mandar } = cartero()
    await tareaTarde(q, TARDE, mandar)
    expect(enviados).toEqual([])
  })

  it('con dos ciclos dice cuál falta', async () => {
    const ciclos = [
      { id: 1, nombre: 'Pollada 12', fechaInicio: '2026-11-23' },
      { id: 2, nombre: 'Pollada 13', fechaInicio: '2026-11-30' },
    ]
    await subir(agenda({ ciclos }))
    await subir(agenda({ ciclos }), 'g2')
    await suscribir(q, 'g1', await aparato('uno'))
    await suscribir(q, 'g2', await aparato('dos'))
    await sincronizar(q, 'g1', 0, [dia(5, 1)])
    const { enviados, mandar } = cartero()
    await tareaTarde(q, TARDE, mandar)
    const de = (a: string) => enviados.find((e) => e.a === a)
    expect(de('uno')).toMatchObject({
      cuerpo: 'Falta anotar el día 7 de «Pollada 13»: las muertes, el alimento y el agua.',
      url: '/lotes/2?reg=1',
    })
    expect(de('dos')).toMatchObject({ cuerpo: 'Falta anotar el día de hoy en «Pollada 12» y «Pollada 13».', url: '/' })
  })
})

describe('el lunes', () => {
  const revision = { loteId: 1, nombre: 'Pollada 12', dia: 14, instrucciones: '<ciclo>Pollada 12, día 14</ciclo>' }
  const datosDeLaGranja = [
    { tabla: 'ajustes', id: 'granja', datos: { granja: 'Granja La Esperanza' } },
    {
      tabla: 'lotes',
      id: '1',
      datos: {
        id: 1,
        tipo: 'engorde',
        nombre: 'Pollada 12',
        fechaInicio: '2026-11-23',
        cantidadInicial: 500,
        costoInicial: 24000,
        estado: 'activo',
        pesoObjetivoLb: 5.5,
        creado: 0,
      },
    },
    ...[6, 7].map((d) => ({
      tabla: 'registros',
      id: String(d),
      datos: { id: d, loteId: 1, fecha: `2026-12-0${d}`, mortalidad: 1, descarte: 0, alimentoLb: 250, creado: 0 },
    })),
    { tabla: 'gastos', id: '3', datos: { id: 3, loteId: 1, categoria: 'alimento', monto: 15000, fecha: '2026-11-23', creado: 0 } },
    {
      tabla: 'ingresos',
      id: '4',
      datos: { id: 4, loteId: 1, tipo: 'aves', cantidad: 10, monto: 3000, fecha: '2026-12-06', creado: 0 },
    },
  ]

  function deLunes({ falla }: { falla?: number } = {}) {
    const correos: Correo[] = []
    const pedidas: { loteId: number; instrucciones: string; esquema: unknown }[] = []
    const revisor: Revisor = async (r, esquema) => {
      pedidas.push({ loteId: r.loteId, instrucciones: r.instrucciones, esquema })
      if (r.loteId === falla) throw new Error('se cayó')
      return {
        titular: `«${r.nombre}» va bien, pero el agua <bajó>`,
        puntos: [
          { tipo: 'bien', texto: 'El peso va por encima de lo esperado.' },
          { tipo: 'ojo', texto: 'El agua bajó 15% el sábado.' },
        ],
      }
    }
    return { correos, pedidas, revisor, cartero: async (c: Correo) => void correos.push(c) }
  }

  it('revisa el ciclo, la revisión vuelve a la app y llega al correo con la copia', async () => {
    await sincronizar(q, 'g1', 0, datosDeLaGranja)
    await subir(agenda({ correo: 'granja@example.com', revisiones: [revision], esquemaRevision: { type: 'object' } }))
    await suscribir(q, 'g1', await aparato('telefono'))
    const l = deLunes()
    const { enviados, mandar } = cartero()
    expect(await tareaLunes(q, MANANA, { mandar, cartero: l.cartero, revisor: l.revisor })).toEqual({
      granjas: 1,
      avisos: 1,
      correos: 1,
      revisiones: 1,
    })
    expect(l.pedidas).toEqual([{ loteId: 1, instrucciones: revision.instrucciones, esquema: { type: 'object' } }])

    // En la app aparece sola en la tarjeta del ciclo.
    const bajada = await sincronizar(q, 'g1', 0, [])
    expect(bajada.cambios.find((c) => c.tabla === 'revisiones')).toMatchObject({
      id: '1',
      datos: { titular: '«Pollada 12» va bien, pero el agua <bajó>', dia: 14, semanal: true, creado: MANANA.getTime() },
    })

    const [c] = l.correos
    expect(c.para).toBe('granja@example.com')
    expect(c.asunto).toBe('Copia de Granja La Esperanza, lunes 7 de diciembre')
    expect(c.texto).toContain('Va adjunta la copia completa de Granja La Esperanza: 1 ciclo, 2 días anotados, 1 gasto y 1 venta, como estaba el lunes 7 de diciembre a las 7:20')
    expect(c.texto).toContain('toca «Restaurar» y elige este archivo')
    expect(c.texto).toContain('«Pollada 12», día 14\n«Pollada 12» va bien, pero el agua <bajó>\n- Va bien: El peso va por encima de lo esperado.\n- Ojo: El agua bajó 15% el sábado.')
    expect(c.html).toContain('el agua &lt;bajó&gt;')
    expect(c.html).not.toContain('<bajó>')
    expect(c.adjunto?.nombre).toBe('avicontrol-granja-la-esperanza-2026-12-07.json')

    // La copia es un respaldo que Ajustes sabe restaurar.
    const lectura = validarRespaldo(JSON.parse(c.adjunto!.contenido), VERSION_RESPALDO)
    expect(lectura.ok).toBe(true)
    if (lectura.ok) {
      expect(lectura.respaldo.lotes.map((x) => x.nombre)).toEqual(['Pollada 12'])
      expect(lectura.respaldo.registros.map((x) => x.id)).toEqual([6, 7])
      expect(lectura.respaldo.settings?.granja).toBe('Granja La Esperanza')
      expect(lectura.respaldo.exportado).toBe(MANANA.toISOString())
    }

    expect(enviados).toEqual([
      expect.objectContaining({
        titulo: 'La revisión de la semana',
        cuerpo: '«Pollada 12» va bien, pero el agua <bajó>',
        url: '/lotes/1',
      }),
    ])

    // Una vez por lunes.
    expect(await tareaLunes(q, MANANA, { mandar, cartero: l.cartero, revisor: l.revisor })).toMatchObject({ granjas: 0 })
    expect(l.correos).toHaveLength(1)
  })

  it('otro día no hace nada', async () => {
    await subir(agenda({ hoy: '2026-12-08', correo: 'granja@example.com', revisiones: [revision], esquemaRevision: {} }))
    const l = deLunes()
    expect(await tareaLunes(q, MARTES, { cartero: l.cartero, revisor: l.revisor })).toMatchObject({ granjas: 0 })
    expect(l.correos).toEqual([])
  })

  it('sin el correo en Vercel, la revisión igual; sin la clave de la API, la copia igual', async () => {
    await sincronizar(q, 'g1', 0, datosDeLaGranja)
    await subir(agenda({ correo: 'granja@example.com', revisiones: [revision], esquemaRevision: {} }))
    await subir(agenda({ correo: 'otra@example.com', revisiones: [revision], esquemaRevision: {} }), 'g2')
    const sinCorreo = deLunes()
    const sinClave = deLunes()
    expect(await tareaLunes(q, MANANA, { revisor: sinCorreo.revisor })).toMatchObject({ granjas: 2, revisiones: 2, correos: 0 })
    await pg.exec('DELETE FROM hechos')
    expect(await tareaLunes(q, MANANA, { cartero: sinClave.cartero })).toMatchObject({ granjas: 2, revisiones: 0, correos: 2 })
    expect(sinClave.correos.map((c) => c.para).sort()).toEqual(['granja@example.com', 'otra@example.com'])
    expect(sinClave.correos[0].texto).not.toContain('REVISIÓN')
  })

  it('si una revisión falla, las otras siguen y el correo sale', async () => {
    const otra = { ...revision, loteId: 2, nombre: 'Pollada 13', dia: 7 }
    await subir(agenda({ correo: 'granja@example.com', revisiones: [revision, otra], esquemaRevision: {} }))
    const l = deLunes({ falla: 1 })
    expect(await tareaLunes(q, MANANA, { cartero: l.cartero, revisor: l.revisor })).toMatchObject({
      revisiones: 1,
      correos: 1,
    })
    expect(l.pedidas.map((p) => p.loteId)).toEqual([1, 2])
    expect(l.correos[0].texto).toContain('«Pollada 13», día 7')
    expect(l.correos[0].texto).not.toContain('«Pollada 12», día 14')
  })

  it('la copia sale en la misma versión que restaura la app', () => {
    expect(VERSION_DEL_SERVIDOR).toBe(VERSION_RESPALDO)
  })
})

describe('lo urgente', () => {
  const conAgua = agenda({
    urgentes: [{ clave: 'agua-1-2026-12-07', texto: 'El agua bajó 40% de golpe: revisa bebederos y aves hoy mismo', url: '/lotes/1' }],
  })

  it('llega en el momento a los otros aparatos, una sola vez', async () => {
    await subir(agenda())
    const telefono = await aparato('telefono')
    await suscribir(q, 'g1', telefono)
    await suscribir(q, 'g1', await aparato('pc'))
    const { enviados, mandar } = cartero()
    // Lo anotó el teléfono: ya lo está viendo.
    expect(await avisarUrgentes(q, 'g1', conAgua, async () => mandar, telefono.id)).toBe(1)
    expect(enviados).toEqual([
      expect.objectContaining({
        a: 'pc',
        titulo: 'Urgente en la granja',
        cuerpo: 'El agua bajó 40% de golpe: revisa bebederos y aves hoy mismo',
        url: '/lotes/1',
      }),
    ])
    expect(await avisarUrgentes(q, 'g1', conAgua, async () => mandar, telefono.id)).toBe(0)
  })

  it('sin aparatos, o sin la tabla todavía, no hace nada', async () => {
    const { enviados, mandar } = cartero()
    expect(await avisarUrgentes(q, 'g1', conAgua, async () => mandar)).toBe(0)
    await pg.exec('DROP TABLE avisos')
    expect(await avisarUrgentes(q, 'g1', conAgua, async () => mandar)).toBe(0)
    expect(enviados).toEqual([])
  })
})

describe('los aparatos', () => {
  it('solo se acepta una suscripción del navegador', async () => {
    expect(await leerSuscripcion({ endpoint: 'http://push.example.com/x', keys: { p256dh: 'a', auth: 'b' } })).toBeUndefined()
    expect(await leerSuscripcion({ endpoint: 'https://push.example.com/x', keys: { p256dh: 'a b', auth: 'b' } })).toBeUndefined()
    expect(await leerSuscripcion({ endpoint: 'no es una dirección', keys: { p256dh: 'a', auth: 'b' } })).toBeUndefined()
    const s = await aparato('x')
    expect(s.id).toMatch(/^[0-9a-f]{64}$/)
    expect((await aparato('x')).id).toBe(s.id)
  })

  it('diez por granja como mucho, y el que ya no existe se borra al avisar', async () => {
    for (let i = 0; i < 12; i++) await suscribir(q, 'g1', await aparato(`a${i}`))
    expect(await q('SELECT count(*)::int AS n FROM avisos', [])).toEqual([{ n: 10 }])
    const vencido = await aparato('a11')
    const { mandar } = cartero((s) => (s.id === vencido.id ? 'vencida' : 'ok'))
    expect(await avisarGranja(q, 'g1', { titulo: 'x', cuerpo: 'y' }, mandar)).toBe(9)
    expect(await q('SELECT count(*)::int AS n FROM avisos', [])).toEqual([{ n: 9 }])
  })
})

describe('el calendario', () => {
  it('cada cosa con fecha es una cita de todo el día con su alarma', () => {
    const ics = armarIcs(
      {
        granja: 'Granja La Esperanza',
        zona: 'America/Santo_Domingo',
        eventos: [
          {
            id: 'cobro-4',
            fecha: '2026-12-21',
            titulo: 'Cobrar a Juan, el de la esquina; RD$1,500',
            detalle: 'Le vendió 10 pollos el domingo 6 de diciembre. Lleva quince días debiendo y no ha dado nada todavía.',
          },
        ],
      },
      MANANA,
    )
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
    const desdoblado = ics.replace(/\r\n /g, '')
    expect(desdoblado).toContain('X-WR-CALNAME:AviControl · Granja La Esperanza')
    expect(desdoblado).toContain(
      [
        'BEGIN:VEVENT',
        'UID:cobro-4@avicontrol',
        'DTSTAMP:20261207T112000Z',
        'DTSTART;VALUE=DATE:20261221',
        'DTEND;VALUE=DATE:20261222',
        'SUMMARY:Cobrar a Juan\\, el de la esquina\\; RD$1\\,500',
        'DESCRIPTION:Le vendió 10 pollos el domingo 6 de diciembre. Lleva quince días debiendo y no ha dado nada todavía.',
      ].join('\r\n'),
    )
    expect(desdoblado).toContain('TRIGGER;RELATED=START:PT7H')
  })

  it('el enlace es siempre el mismo para la granja y no dice el código', async () => {
    const codigo = 'ABCDEFGHJKMNPQRSTVWXYZ01'
    const t = await tokenCalendario(codigo)
    expect(t).toMatch(/^[0-9a-f]{40}$/)
    expect(await tokenCalendario(codigo)).toBe(t)
    expect(await tokenCalendario('ABCDEFGHJKMNPQRSTVWXYZ02')).not.toBe(t)
  })
})

describe('las horas de Vercel', () => {
  it('sin el secreto, solo en su hora: otro no adelanta los avisos', () => {
    expect(enHora('manana', MANANA)).toBe(true)
    expect(enHora('manana', TARDE)).toBe(false)
    expect(enHora('tarde', TARDE)).toBe(true)
    expect(enHora('lunes', MANANA)).toBe(true)
    expect(enHora('lunes', MARTES)).toBe(false)
  })
})
