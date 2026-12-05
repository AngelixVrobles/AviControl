import { expect, test, type Page } from '@playwright/test'
import { sembrar } from './ayuda'

// Leer una factura con una foto. La API de Claude se simula: devuelve lo que
// devolvería con esta factura, y la prueba mira lo que hace la app con eso.

// Un PNG de 1 × 1: la app no mira la imagen, la manda.
const FOTO = {
  name: 'factura.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
    'base64',
  ),
}

const linea = (o: Record<string, unknown>) => ({
  cantidad: '',
  unidad: '',
  descripcion: '',
  precio: '',
  importe: '',
  tachada: false,
  categoria: 'otros',
  tipo_alimento: '',
  libras_por_unidad: '',
  lleva_itbis: false,
  dudosa: false,
  ...o,
})

function facturaLeida(fecha: string) {
  return {
    es_factura: true,
    documento: 'factura',
    proveedor: 'Agropecuaria del Cibao, S.R.L.',
    rnc_proveedor: '101012341',
    ncf: 'B0100004521',
    ncf_vence: '2027-12-31',
    fecha,
    numero: 'F-20931',
    condicion_pago: 'contado',
    moneda: 'DOP',
    subtotal: '46725.00',
    descuento: '',
    itbis: '306.00',
    otros_cargos: '',
    total: '47031.00',
    total_corregido: '',
    lineas: [
      linea({
        cantidad: '5',
        unidad: 'sacos',
        descripcion: 'PREINICIO POLLO 100 LBS',
        precio: '1985.00',
        importe: '9925.00',
        categoria: 'alimento',
        tipo_alimento: 'preinicio',
        libras_por_unidad: '100',
      }),
      linea({
        cantidad: '20',
        unidad: 'sacos',
        descripcion: 'MEGA BROILER CRECIMIENTO',
        precio: '1755.00',
        importe: '35100.00',
        categoria: 'alimento',
        tipo_alimento: 'crecimiento',
      }),
      linea({
        cantidad: '2',
        unidad: 'frasco',
        descripcion: 'ENROFLOXACINA 10% 1L',
        precio: '850.00',
        importe: '1700.00',
        categoria: 'medicina',
        lleva_itbis: true,
      }),
      // Se devolvió: está tachada y no se cuenta.
      linea({
        cantidad: '1',
        descripcion: 'VITAMINAS ELECTROLITOS',
        precio: '450.00',
        importe: '450.00',
        categoria: 'vitamina',
        tachada: true,
      }),
    ],
    dudas: '',
  }
}

/** La API de Claude, simulada: la prueba de la clave y la lectura de la factura. */
async function simularApi(page: Page, respuesta: () => unknown, { status = 200 }: { status?: number } = {}) {
  const pedidos: { modelo: string; imagenes: number }[] = []
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const cuerpo = route.request().postDataJSON() as {
      model: string
      messages: { content: { type: string; text?: string }[] }[]
    }
    const contenido = cuerpo.messages[0].content
    pedidos.push({ modelo: cuerpo.model, imagenes: contenido.filter((c) => c.type === 'image').length })
    if (status !== 200)
      return route.fulfill({
        status,
        headers: cors,
        json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
      })
    const prueba = contenido.some((c) => c.text?.includes('{"ok": true}'))
    return route.fulfill({
      status: 200,
      headers: cors,
      json: {
        id: 'msg_prueba',
        type: 'message',
        role: 'assistant',
        model: cuerpo.model,
        content: [{ type: 'text', text: JSON.stringify(prueba ? { ok: true } : respuesta()) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 5000, output_tokens: 900 },
      },
    })
  })
  return pedidos
}

/** Dos ciclos: uno va por el día 24 y el otro recibió los pollitos hace dos días. */
function dosCiclos(page: Page, { clave = true }: { clave?: boolean } = {}) {
  return sembrar(
    page,
    async ({ db, hoy, sumarDias }, conClave) => {
      if (conClave) localStorage.setItem('avicontrol.claveApi', 'sk-ant-api03-prueba-prueba-prueba-prueba')
      const viejo = (await db.lotes.add({
        tipo: 'engorde',
        nombre: 'Pollada de noviembre',
        fechaInicio: sumarDias(hoy, -24),
        cantidadInicial: 1000,
        costoInicial: 38000,
        estado: 'activo',
        pesoObjetivoLb: 5.5,
        creado: Date.now(),
      })) as number
      const nuevo = (await db.lotes.add({
        tipo: 'engorde',
        nombre: 'Pollada de diciembre',
        fechaInicio: sumarDias(hoy, -2),
        cantidadInicial: 800,
        costoInicial: 30400,
        estado: 'activo',
        pesoObjetivoLb: 5.5,
        creado: Date.now(),
      })) as number
      return { viejo, nuevo, ayer: sumarDias(hoy, -1) }
    },
    clave,
  )
}

async function leerFoto(page: Page) {
  const hoja = page.getByRole('dialog')
  const [selector] = await Promise.all([
    page.waitForEvent('filechooser'),
    hoja.getByRole('button', { name: 'Elegir una foto guardada' }).click(),
  ])
  await selector.setFiles(FOTO)
  return hoja
}

test('lee la factura, pone cada alimento en su ciclo y anota todo junto', async ({ page }) => {
  const { viejo, nuevo, ayer } = await dosCiclos(page)
  const pedidos = await simularApi(page, () => facturaLeida(ayer))

  await page.goto(`/lotes/${viejo}`)
  await page.getByRole('button', { name: 'Gasto', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Leer la factura con una foto/ }).click()
  const hoja = await leerFoto(page)

  await expect(hoja).toContainText('Agropecuaria del Cibao, S.R.L.')
  await expect(hoja).toContainText('B0100004521 · Crédito fiscal')
  await expect(hoja).toContainText('RD$47,031.00')
  // El ITBIS va a lo que lo lleva, y lo tachado no cuenta.
  await expect(hoja).toContainText('Cuadra con el total; el ITBIS (RD$306.00) va repartido en lo que lo lleva.')
  await expect(hoja).toContainText('Un renglón tachado no se cuenta.')
  expect(pedidos).toEqual([{ modelo: 'claude-opus-5-5', imagenes: 1 }])

  // El pre-inicio es del ciclo que acaba de empezar; el crecimiento, del que va por el día 23.
  const preinicio = hoja.locator('div.rounded-xl2', { hasText: 'PREINICIO POLLO 100 LBS' })
  await expect(preinicio).toContainText('Ciclo: Pollada de diciembre')
  await expect(preinicio).toContainText('Es pre-inicio: Pollada de diciembre va por el día 1')
  await expect(preinicio).toContainText('5 qq · RD$1,985 el quintal')
  const crecimiento = hoja.locator('div.rounded-xl2', { hasText: 'MEGA BROILER CRECIMIENTO' })
  await expect(crecimiento).toContainText('Ciclo: Pollada de noviembre')
  // Sin el peso del saco se supone de 100 lb, y se dice.
  await expect(crecimiento).toContainText('Supuse sacos de 100 lb')
  const medicina = hoja.locator('div.rounded-xl2', { hasText: 'ENROFLOXACINA' })
  await expect(medicina).toContainText('RD$2,006.00')
  await expect(medicina).toContainText('Ciclo: Pollada de noviembre')

  await hoja.getByRole('button', { name: 'Anotar 3 gastos' }).click()
  await expect(hoja).toBeHidden()
  await expect(page.getByRole('status').filter({ hasText: 'Anotado: 3 gastos' })).toBeVisible()

  const gastos = await page.evaluate(async () => {
    const { db } = await import('/src/db/schema.ts')
    return (await db.gastos.toArray()).sort((a, b) => a.creado - b.creado).map((g) => ({
      loteId: g.loteId,
      categoria: g.categoria,
      monto: g.monto,
      qq: g.cantidadQq,
      fase: g.fase,
      ncf: g.factura?.ncf,
      fecha: g.fecha,
    }))
  })
  expect(gastos).toEqual([
    { loteId: nuevo, categoria: 'alimento', monto: 9925, qq: 5, fase: 'preinicio', ncf: 'B0100004521', fecha: ayer },
    { loteId: viejo, categoria: 'alimento', monto: 35100, qq: 20, fase: 'crecimiento', ncf: 'B0100004521', fecha: ayer },
    { loteId: viejo, categoria: 'medicina', monto: 2006, qq: undefined, fase: undefined, ncf: 'B0100004521', fecha: ayer },
  ])

  // La misma factura otra vez: ya se anotó, y no se guarda sin confirmarlo.
  await page.getByRole('button', { name: 'Gasto', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Leer la factura con una foto/ }).click()
  const otra = await leerFoto(page)
  await expect(otra).toContainText('Esta factura ya se anotó')
  await expect(otra.getByRole('button', { name: 'Anotar 3 gastos' })).toBeDisabled()
  await otra.getByLabel('Es otra compra: anotarla también').check()
  await expect(otra.getByRole('button', { name: 'Anotar 3 gastos' })).toBeEnabled()
})

test('sin clave la pide y la prueba; con una clave mala lo dice y la foto espera', async ({ page }) => {
  const { viejo, ayer } = await dosCiclos(page, { clave: false })
  const pedidos = await simularApi(page, () => facturaLeida(ayer))
  await page.goto(`/lotes/${viejo}?t=dinero`)
  await page.getByRole('button', { name: 'Gasto', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Leer la factura con una foto/ }).click()
  const hoja = page.getByRole('dialog')
  await expect(hoja).toContainText('la misma de tu app de Facturas')
  await hoja.getByLabel('Clave de la API de Claude').fill('no es una clave')
  await hoja.getByRole('button', { name: 'Probar y guardar' }).click()
  await expect(hoja).toContainText('Eso no parece una clave de la API')
  await hoja.getByLabel('Clave de la API de Claude').fill(' sk-ant-api03-prueba-prueba-prueba-prueba ')
  await hoja.getByRole('button', { name: 'Probar y guardar' }).click()
  await expect(hoja.getByRole('button', { name: 'Elegir una foto guardada' })).toBeVisible()
  expect(pedidos).toHaveLength(1)
  expect(await page.evaluate(() => localStorage.getItem('avicontrol.claveApi'))).toBe(
    'sk-ant-api03-prueba-prueba-prueba-prueba',
  )

  // La API dice que la clave no sirve: se dice qué hacer y la foto espera en Inicio.
  await page.unrouteAll()
  await simularApi(page, () => facturaLeida(ayer), { status: 401 })
  await leerFoto(page)
  await expect(hoja).toContainText('La clave no es válida')
  await hoja.getByRole('button', { name: 'Cerrar' }).click()
  await page.goto('/')
  await expect(page.getByRole('main')).toContainText('Factura por revisar')
  await expect(page.getByRole('main')).toContainText('No se pudo leer: revisa tu clave de la API')
})
