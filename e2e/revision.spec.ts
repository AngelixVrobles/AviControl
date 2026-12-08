import { expect, test, type Page } from '@playwright/test'
import { cicloEnCurso, sembrar } from './ayuda'

// La revisión con IA: los números del ciclo van a la API de Claude, que aquí se
// simula, y vuelve en palabras qué cambió y qué haría.

const CLAVE = 'sk-ant-api03-prueba-prueba-prueba-prueba'

const REVISION = {
  titular: 'El calor de esta semana está subiendo las muertes',
  puntos: [
    { tipo: 'ojo', texto: 'Las muertes subieron de 2 a 6 por día desde el martes, con 34 °C en el galpón.' },
    { tipo: 'hacer', texto: 'Abre las cortinas desde las 10 de la mañana y revisa que no falte agua fresca.' },
    { tipo: 'bien', texto: 'El alimento va justo en lo que se espera para su edad.' },
  ],
}

/** La API, simulada: devuelve `respuesta()` y guarda lo que se le mandó. */
async function simularApi(page: Page, respuesta: () => unknown) {
  const pedidos: string[] = []
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const cuerpo = route.request().postDataJSON() as { model: string; messages: { content: { text?: string }[] }[] }
    pedidos.push(cuerpo.messages[0].content.map((c) => c.text ?? '').join(''))
    const r = respuesta()
    return route.fulfill({
      status: 200,
      headers: cors,
      json: {
        id: 'msg_prueba',
        type: 'message',
        role: 'assistant',
        model: cuerpo.model,
        content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 2000, output_tokens: 300 },
      },
    })
  })
  return pedidos
}

async function conClave(page: Page) {
  await page.evaluate((c) => localStorage.setItem('avicontrol.claveApi', c), CLAVE)
}

test('se pide la revisión del ciclo, se lee y queda guardada', async ({ page }) => {
  // Una pollada cerrada antes, para comparar.
  await sembrar(page, async ({ db, hoy, sumarDias }) => {
    await db.lotes.add({
      tipo: 'engorde',
      nombre: 'La de octubre',
      fechaInicio: sumarDias(hoy, -100),
      fechaCierre: sumarDias(hoy, -58),
      cantidadInicial: 800,
      costoInicial: 30400,
      estado: 'cerrado',
      creado: Date.now(),
    })
  })
  const id = await cicloEnCurso(page, { dias: 20 })
  await conClave(page)
  const pedidos = await simularApi(page, () => REVISION)
  await page.goto(`/lotes/${id}`)

  const main = page.getByRole('main')
  await main.getByRole('button', { name: /Revisar el ciclo con IA/ }).click()
  const hoja = page.getByRole('dialog', { name: 'Revisión del ciclo' })
  await expect(hoja).toContainText(REVISION.titular)
  await expect(hoja.getByRole('listitem')).toHaveCount(3)
  await expect(hoja.getByRole('listitem').nth(0)).toHaveText(`Ojo: ${REVISION.puntos[0].texto}`)
  await expect(hoja.getByRole('listitem').nth(1)).toHaveText(`Para hacer: ${REVISION.puntos[1].texto}`)
  await expect(hoja).toContainText('Del día 20, hace un momento')

  // Lo que se mandó: los números del ciclo y la pollada de antes.
  expect(pedidos).toHaveLength(1)
  expect(pedidos[0]).toContain('<ciclo>')
  expect(pedidos[0]).toContain('Ciclo «Ciclo de prueba», en curso')
  expect(pedidos[0]).toContain('es el día 20')
  expect(pedidos[0]).toContain('«La de octubre»')

  // Cerrada la hoja, el titular queda en el ciclo, y sigue ahí al volver.
  await page.keyboard.press('Escape')
  await expect(hoja).toBeHidden()
  await expect(main.getByRole('button', { name: /Ver la revisión/ })).toContainText(REVISION.titular)
  await page.reload()
  await main.getByRole('button', { name: /Ver la revisión/ }).click()
  await expect(hoja).toContainText(REVISION.puntos[2].texto)
  expect(pedidos).toHaveLength(1)
})

test('si no sale, se dice y se intenta otra vez; sin la clave no se ofrece', async ({ page }) => {
  const id = await cicloEnCurso(page, { dias: 12 })
  await page.goto(`/lotes/${id}`)
  const main = page.getByRole('main')
  await expect(main.getByText('Historial', { exact: true })).toBeVisible()
  await expect(main.getByRole('button', { name: /Revisar el ciclo con IA/ })).toHaveCount(0)

  await conClave(page)
  let bien = false
  await simularApi(page, () => (bien ? REVISION : 'esto no es lo que se pidió'))
  await page.goto(`/lotes/${id}`)
  await main.getByRole('button', { name: /Revisar el ciclo con IA/ }).click()
  const hoja = page.getByRole('dialog', { name: 'Revisión del ciclo' })
  await expect(hoja.getByRole('alert')).toHaveText('No salió la revisión. Intenta otra vez.')

  bien = true
  await hoja.getByRole('button', { name: 'Intentar otra vez' }).click()
  await expect(hoja).toContainText(REVISION.titular)
})
