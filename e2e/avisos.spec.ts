import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { PGlite } from '@electric-sql/pglite'
import { ErrorSync, idDeGranja, revisarCodigo, revisarCuerpo, sincronizar, type Consulta } from '../api/sync'
import { cicloEnCurso } from './ayuda'

// Lo que llega solo: los avisos, el calendario, la copia y la revisión del
// lunes. El servidor de la granja es el de verdad, con su Postgres en memoria;
// los avisos y el calendario contestan como en Vercel.

/** Una clave pública de ejemplo, con la forma de las de Web Push. */
const CLAVE = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'
const ID = 'a'.repeat(64)

async function servidor(page: Page, { correo = false, ia = false } = {}) {
  const pg = await PGlite.create()
  const q: Consulta = async (texto, params) => (await pg.query<Record<string, unknown>>(texto, params)).rows
  const s = {
    suscripciones: [] as unknown[],
    quitadas: [] as unknown[],
    /** Quién dijo ser cada vez que sincronizó. */
    quien: [] as (string | undefined)[],
    agenda: async () =>
      (await q(`SELECT datos FROM filas WHERE tabla = 'agenda'`, []))[0]?.datos as Record<string, unknown> | undefined,
  }
  await page.route('**/api/sync', async (route) => {
    const req = route.request()
    s.quien.push(req.headers()['x-avisos'])
    try {
      const codigo = revisarCodigo(req.headers()['authorization'])
      const { desde, cambios } = revisarCuerpo(req.postDataJSON())
      await route.fulfill({ json: await sincronizar(q, await idDeGranja(codigo), desde, cambios) })
    } catch (e) {
      if (!(e instanceof ErrorSync)) throw e
      await route.fulfill({ status: e.estado, json: { error: e.codigo } })
    }
  })
  await page.route('**/api/avisos', async (route) => {
    const req = route.request()
    if (req.method() === 'GET') return route.fulfill({ json: { clave: CLAVE, correo, ia } })
    if (req.method() === 'POST') {
      s.suscripciones.push(req.postDataJSON())
      return route.fulfill({ json: { id: ID, probado: 1 } })
    }
    s.quitadas.push(req.postDataJSON())
    return route.fulfill({ json: { ok: true } })
  })
  await page.route('**/api/calendario', async (route) => {
    const codigo = revisarCodigo(route.request().headers()['authorization'])
    const token = createHash('sha256').update(`avicontrol-calendario:${codigo}`).digest('hex').slice(0, 40)
    await route.fulfill({ json: { token } })
  })
  return s
}

async function conectar(page: Page) {
  await page.goto('/ajustes')
  await page.getByRole('button', { name: 'Crear el código de la granja' }).click()
  const hoja = page.getByRole('dialog', { name: 'El código de la granja' })
  await expect(hoja.getByText(/por subir/)).toBeHidden()
  await hoja.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Al día' })).toBeVisible()
}

test('con la granja conectada, el ciclo va al calendario y lo del lunes se pide aquí', async ({ page }) => {
  const s = await servidor(page)
  await cicloEnCurso(page, { nombre: 'Pollada 12', dias: 20 })
  await page.goto('/ajustes')
  // Sin conectar, dice qué hace falta y lleva al botón que conecta.
  await expect(page.getByRole('button', { name: 'Ponerlo en el calendario' })).toBeHidden()
  await page.getByRole('button', { name: 'Conectar la granja' }).click()
  await expect(page.getByRole('button', { name: 'Crear el código de la granja' })).toBeFocused()
  await conectar(page)

  // La agenda sube sola con lo demás, con las vacunas del plan.
  await expect.poll(async () => (await s.agenda())?.ciclos).toEqual([expect.objectContaining({ nombre: 'Pollada 12' })])
  const eventos = (await s.agenda())!.eventos as { titulo: string }[]
  expect(eventos.map((e) => e.titulo)).toContainEqual(expect.stringMatching(/ · Pollada 12$/))

  await page.getByRole('button', { name: 'Ponerlo en el calendario' }).click()
  const cal = page.getByRole('dialog', { name: 'El ciclo en tu calendario' })
  await expect(cal.getByRole('link', { name: 'Suscribirme en el Calendario' })).toHaveAttribute(
    'href',
    /^webcal:\/\/127\.0\.0\.1:5199\/api\/calendario\?t=[0-9a-f]{40}$/,
  )
  await cal.getByRole('button', { name: 'Cerrar' }).click()

  const correo = page.getByLabel('Tu correo, para la copia')
  await correo.fill('granja@example.com')
  await correo.blur()
  await expect(page.getByText('Cada lunes, la copia a granja@example.com.')).toBeVisible()
  // El servidor todavía no tiene el Gmail.
  await expect(page.getByText('falta decirle al servidor desde qué Gmail mandarla')).toBeVisible()
  await expect.poll(async () => (await s.agenda())?.correo).toBe('granja@example.com')

  await page.getByRole('button', { name: 'Que llegue sola' }).click()
  await expect(page.getByText('falta poner tu clave de Claude en el servidor')).toBeVisible()
  await expect
    .poll(async () => ((await s.agenda())?.revisiones as { nombre: string; instrucciones: string }[] | undefined)?.[0])
    .toMatchObject({ nombre: 'Pollada 12', instrucciones: expect.stringContaining('<ciclo>') })

  // Un correo mal escrito no se guarda, y se dice ahí mismo cómo va.
  await correo.fill('granja@')
  await correo.blur()
  await expect(page.getByRole('alert').filter({ hasText: 'Ese correo está incompleto' })).toHaveText(
    'Ese correo está incompleto: escríbelo como nombre@gmail.com.',
  )
  await expect(correo).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(async () => (await s.agenda())?.correo).toBe('granja@example.com')
  await correo.fill('granja@example.co')
  await expect(page.getByRole('alert').filter({ hasText: 'Ese correo está incompleto' })).toHaveCount(0)
})

test('los avisos se activan en este teléfono, llega el primero y se pueden quitar', async ({ page }) => {
  // El servidor de desarrollo no tiene service worker ni servicio de avisos:
  // el del navegador se cambia por uno que guarda la suscripción. El permiso
  // también: el Chromium sin ventana del CI dice siempre que están bloqueados,
  // aunque se le den.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    Notification.requestPermission = async () => 'granted'
    let sub: unknown = null
    const reg = {
      pushManager: {
        getSubscription: async () => sub,
        subscribe: async (o: { applicationServerKey: Uint8Array }) => {
          sub = {
            options: { applicationServerKey: o.applicationServerKey.buffer },
            toJSON: () => ({ endpoint: 'https://push.example.com/telefono', keys: { p256dh: 'BPk1', auth: 'au1' } }),
            unsubscribe: async () => {
              sub = null
              return true
            },
          }
          return sub
        },
      },
    }
    Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) })
    navigator.serviceWorker.getRegistration = async () => reg as unknown as ServiceWorkerRegistration
  })
  const s = await servidor(page)
  await cicloEnCurso(page, { dias: 5 })
  await conectar(page)

  await page.getByRole('button', { name: 'Activar los avisos' }).click()
  await expect(page.getByText('Listo: ya te llegó el primero.')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Llegan a este teléfono' })).toBeVisible()
  expect(s.suscripciones).toEqual([
    {
      suscripcion: { endpoint: 'https://push.example.com/telefono', keys: { p256dh: 'BPk1', auth: 'au1' } },
      probar: true,
    },
  ])

  // Al sincronizar dice quién es: lo urgente que anota él no le llega a él.
  await page.getByRole('button', { name: 'Sincronizar', exact: true }).click()
  await expect.poll(() => s.quien.at(-1)).toBe(ID)

  await page.getByRole('button', { name: 'Quitar los avisos' }).click()
  await expect(page.getByText('Ya no llegan avisos a este teléfono.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Activar los avisos' })).toBeVisible()
  expect(s.quitadas).toEqual([{ id: ID }])
})
