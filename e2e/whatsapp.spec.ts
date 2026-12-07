import { expect, test } from '@playwright/test'
import { cicloEnCurso, sembrar } from './ayuda'

// El enlace abre WhatsApp en otra pestaña: aquí no se sale a internet.
test.beforeEach(async ({ context }) => {
  await context.route('https://wa.me/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>WhatsApp</p>' }))
})

test('la cuenta del comprador se manda por WhatsApp y su número se recuerda', async ({ page }) => {
  await sembrar(page, async ({ db, hoy, sumarDias }) => {
    const loteId = (await db.lotes.add({
      tipo: 'engorde',
      nombre: 'Pollada',
      fechaInicio: sumarDias(hoy, -45),
      cantidadInicial: 500,
      costoInicial: 19000,
      estado: 'activo',
      creado: Date.now(),
    })) as number
    await db.ingresos.add({
      loteId,
      tipo: 'aves',
      cantidad: 50,
      pesoLb: 250,
      precioLb: 65,
      monto: 16250,
      fecha: sumarDias(hoy, -5),
      comprador: 'Don Pedro',
      credito: true,
      cobros: [{ fecha: sumarDias(hoy, -2), monto: 6250 }],
      creado: Date.now(),
    })
  })

  await page.goto('/cobros')
  await page.getByRole('button', { name: 'Cobrar por WhatsApp' }).click()
  const hoja = page.getByRole('dialog', { name: 'Cobrarle a Don Pedro' })
  const mensaje = hoja.getByLabel('Mensaje')
  await expect(mensaje).toHaveValue(/^Hola Don Pedro, saludos\./)
  await expect(mensaje).toHaveValue(/250 lb a RD\$65 = RD\$16,250; abonaste RD\$6,250, quedan RD\$10,000/)
  await expect(mensaje).toHaveValue(/Total pendiente: RD\$10,000\./)

  // Sin el código de área no se abre: saldría sin destinatario.
  const tel = hoja.getByLabel('WhatsApp de Don Pedro')
  await tel.fill('555 1234')
  await expect(hoja.getByRole('alert')).toContainText('código de área')
  await tel.fill('809 555 1234')
  const abrir = hoja.getByRole('link', { name: 'Abrir WhatsApp' })
  await expect(abrir).toHaveAttribute('href', /^https:\/\/wa\.me\/18095551234\?text=Hola%20Don%20Pedro/)

  // Lo que se cambia en el mensaje es lo que se manda.
  await mensaje.fill('Hola Don Pedro, ¿cuándo pasas?')
  await expect(abrir).toHaveAttribute('href', 'https://wa.me/18095551234?text=Hola%20Don%20Pedro%2C%20%C2%BFcu%C3%A1ndo%20pasas%3F')
  const pestana = page.waitForEvent('popup')
  await abrir.click()
  await (await pestana).close()
  await expect(hoja).toBeHidden()

  // La próxima vez el número ya está, y el mensaje vuelve a ser la cuenta.
  await page.getByRole('button', { name: 'Cobrar por WhatsApp' }).click()
  await expect(page.getByLabel('WhatsApp de Don Pedro')).toHaveValue('809 555 1234')
  await expect(page.getByLabel('Mensaje')).toHaveValue(/^Hola Don Pedro, saludos\./)
})

test('el alimento que falta se le pide al suplidor por WhatsApp', async ({ page }) => {
  const id = await cicloEnCurso(page, { dias: 30 })
  await sembrar(
    page,
    async ({ db, hoy, sumarDias }, loteId) => {
      await db.gastos.add({
        loteId: loteId as number,
        categoria: 'alimento',
        descripcion: 'MEGA BROILER CRECIMIENTO',
        fase: 'crecimiento',
        cantidadQq: 70,
        monto: 98000,
        fecha: sumarDias(hoy, -29),
        creado: Date.now(),
      })
    },
    id,
  )

  await page.goto(`/lotes/${id}/ficha/alimento`)
  await page.getByRole('button', { name: 'Pedir por WhatsApp' }).click()
  const hoja = page.getByRole('dialog', { name: 'Pedir alimento' })
  await expect(hoja.getByLabel('Mensaje')).toHaveValue(/^Hola, saludos\. Necesito \d+ quintales? de \w+/)
  await expect(hoja.getByLabel('Mensaje')).toHaveValue(/¿Me lo puedes mandar\? Gracias\.$/)
  // Sin número, WhatsApp pregunta a quién mandarlo.
  await expect(hoja.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=Hola/)
  await hoja.getByLabel('WhatsApp del suplidor').fill('829-555-0000')
  await expect(hoja.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/18295550000\?text=/)
})
