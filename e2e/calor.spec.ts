import { expect, test, type Page } from '@playwright/test'
import { sembrar } from './ayuda'

// El pronóstico y la búsqueda de pueblos son de Open-Meteo: aquí no se sale a
// internet, se contestan con lo de la prueba.
const diaDeAqui = (masDias = 0) => {
  const d = new Date(Date.now() + masDias * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(d)
}

const curva = (max: number) =>
  Array.from({ length: 24 }, (_, h) => Math.round((max - 9 + 9 * Math.max(0, Math.cos(((h - 14) / 10) * Math.PI))) * 10) / 10)

async function pronostico(page: Page, maxHoy: number, maxManana: number) {
  const dias = [diaDeAqui(), diaDeAqui(1)]
  const temps = [...curva(maxHoy), ...curva(maxManana)]
  await page.route('https://api.open-meteo.com/**', (r) =>
    r.fulfill({
      json: {
        hourly: {
          time: dias.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`)),
          temperature_2m: temps,
          relative_humidity_2m: temps.map(() => 55),
        },
        daily: { time: dias, temperature_2m_max: [maxHoy, maxManana] },
      },
    }),
  )
}

const cicloGrande = (page: Page, ajustes?: Record<string, unknown>) =>
  sembrar(
    page,
    async ({ db, hoy, sumarDias }) =>
      db.lotes.add({
        tipo: 'engorde',
        nombre: 'Pollada',
        fechaInicio: sumarDias(hoy, -29),
        cantidadInicial: 1000,
        costoInicial: 38000,
        estado: 'activo',
        creado: Date.now(),
      }),
    undefined,
    ajustes,
  )

test('sin ubicación, Inicio pregunta una vez dónde está la granja; se busca el pueblo en Ajustes', async ({ page }) => {
  await page.route('https://geocoding-api.open-meteo.com/**', (r) =>
    r.fulfill({
      json: {
        results: [
          { name: 'Mocán', latitude: 19.33071, longitude: -70.65062, country_code: 'DO', admin1: 'Santiago', country: 'República Dominicana' },
          { name: 'Moca', latitude: 19.39289, longitude: -70.52347, country_code: 'DO', admin1: 'Espaillat', country: 'República Dominicana' },
        ],
      },
    }),
  )
  await pronostico(page, 28, 29)
  await cicloGrande(page)
  await page.goto('/')
  const pregunta = page.getByRole('region', { name: 'Dónde está la granja' })
  await expect(pregunta).toContainText('te aviso un día antes si viene calor peligroso')
  await pregunta.getByRole('button', { name: 'Decirlo' }).click()
  await expect(page).toHaveURL(/\/ajustes#ubicacion$/)

  await page.getByRole('button', { name: 'Decir dónde está' }).click()
  const hoja = page.getByRole('dialog', { name: 'Dónde está la granja' })
  await hoja.getByLabel('O busca el pueblo o el paraje').fill('Moca')
  await hoja.getByRole('button', { name: /^Moca Espaillat/ }).click()
  await expect(hoja).toBeHidden()
  await expect(page.getByRole('main')).toContainText('19.39° N, 70.52° O')
  const guardada = await page.evaluate(() => JSON.parse(localStorage.getItem('avicontrol.settings')!).ubicacion)
  expect(guardada).toEqual({ lat: 19.39, lon: -70.52, nombre: 'Moca' })

  // Con la ubicación, Inicio ya no pregunta; y un día sin peligro, no avisa.
  await page.goto('/')
  await expect(page.getByRole('main')).toContainText('Pollada')
  await expect(page.getByRole('region', { name: 'Dónde está la granja' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Calor que viene' })).toHaveCount(0)
})

test('«Ahora no» deja de preguntar', async ({ page }) => {
  await cicloGrande(page)
  await page.goto('/')
  await page.getByRole('region', { name: 'Dónde está la granja' }).getByRole('button', { name: 'Ahora no' }).click()
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Pollada')
  await expect(page.getByRole('region', { name: 'Dónde está la granja' })).toHaveCount(0)
})

test('el día antes del calor, Inicio dice qué preparar y las horas sin comida', async ({ page }) => {
  await pronostico(page, 28, 34)
  await cicloGrande(page, { ubicacion: { lat: 19.39, lon: -70.52, nombre: 'Moca' } })
  await page.goto('/')
  const aviso = page.getByRole('region', { name: 'Calor que viene' })
  await expect(aviso).toContainText(/^Mañana, .+ viene calor peligroso/)
  await expect(aviso).toContainText('Afuera llega a 34 °C a las 2 de la tarde; en el galpón, unos 36 °C.')
  await expect(aviso).toContainText('agua fresca con electrolitos')
  await expect(aviso).toContainText(/De (la|las) \d+ .+ sin comida\./)
  await expect(aviso).toContainText('Pronóstico de Open-Meteo para Moca.')
})
