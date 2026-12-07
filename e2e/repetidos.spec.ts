import { expect, test } from '@playwright/test'
import { sembrar } from './ayuda'

test('al empezar un ciclo, se anotan con un toque los gastos del arranque del anterior', async ({ page }) => {
  const { nuevo, inicio } = await sembrar(page, async ({ db, hoy, sumarDias }) => {
    const antes = sumarDias(hoy, -70)
    const anterior = (await db.lotes.add({
      tipo: 'engorde',
      nombre: 'Pollada de septiembre',
      fechaInicio: antes,
      cantidadInicial: 1000,
      costoInicial: 38000,
      estado: 'cerrado',
      fechaCierre: sumarDias(antes, 42),
      creado: Date.now(),
    })) as number
    await db.gastos.bulkAdd([
      { loteId: anterior, categoria: 'cama', descripcion: 'Cascarilla', monto: 3500, fecha: sumarDias(antes, -2), creado: Date.now() },
      { loteId: anterior, categoria: 'transporte', descripcion: 'Flete de los pollitos', monto: 1500, fecha: antes, creado: Date.now() },
      { loteId: anterior, categoria: 'energia', descripcion: 'Gas', monto: 2000, fecha: sumarDias(antes, 1), creado: Date.now() },
      { loteId: anterior, categoria: 'alimento', descripcion: 'Iniciador', cantidadQq: 20, monto: 28000, fecha: antes, creado: Date.now() },
      { loteId: anterior, categoria: 'medicina', descripcion: 'Antibiótico', monto: 2500, fecha: sumarDias(antes, 20), creado: Date.now() },
    ])
    const inicio = sumarDias(hoy, -3)
    const nuevo = (await db.lotes.add({
      tipo: 'engorde',
      nombre: 'Pollada de diciembre',
      fechaInicio: inicio,
      cantidadInicial: 1000,
      costoInicial: 38000,
      estado: 'activo',
      creado: Date.now(),
    })) as number
    return { nuevo, inicio }
  })

  await page.goto(`/lotes/${nuevo}`)
  const propuesta = page.getByRole('region', { name: 'Gastos de siempre' })
  await expect(propuesta).toContainText('Al empezar Pollada de septiembre')
  await expect(propuesta.getByRole('checkbox')).toHaveCount(3)
  // Ni el alimento ni lo que no fue del arranque.
  await expect(propuesta).not.toContainText('Iniciador')
  await expect(propuesta).not.toContainText('Antibiótico')

  // Este ciclo no lleva gas, y la cascarilla subió.
  await propuesta.getByRole('checkbox', { name: /Gas/ }).uncheck()
  await propuesta.getByLabel('Monto de Cascarilla').fill('3800')
  await propuesta.getByRole('button', { name: 'Anotar · RD$5,300' }).click()
  await expect(propuesta).toBeHidden()

  const anotados = await page.evaluate(async (id) => {
    const { db } = await import('/src/db/schema.ts')
    const gastos = await db.gastos.where('loteId').equals(id).sortBy('fecha')
    return { gastos: gastos.map((g) => [g.descripcion, g.monto, g.fecha]), visto: (await db.lotes.get(id))?.gastosDelArranqueVistos }
  }, nuevo)
  const dia = (n: number) => {
    const d = new Date(`${inicio}T00:00:00`)
    d.setDate(d.getDate() + n)
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  }
  expect(anotados.gastos).toEqual([
    ['Cascarilla', 3800, dia(-2)],
    ['Flete de los pollitos', 1500, inicio],
  ])
  // Lo que no se marcó no se vuelve a proponer.
  expect(anotados.visto).toBe(true)
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Pollada de diciembre')
  await expect(page.getByRole('region', { name: 'Gastos de siempre' })).toHaveCount(0)
})

test('los fijos del mes salen en Inicio cuando toca, y «Este mes no» los deja', async ({ page }) => {
  await sembrar(page, async ({ db, hoy, sumarDias }) => {
    const loteId = (await db.lotes.add({
      tipo: 'engorde',
      nombre: 'Pollada',
      fechaInicio: sumarDias(hoy, -20),
      cantidadInicial: 1000,
      costoInicial: 38000,
      estado: 'activo',
      creado: Date.now(),
    })) as number
    // La luz se pagó el mismo día en cada uno de los dos meses pasados.
    const [a, m] = hoy.split('-').map(Number)
    const mes = (atras: number) => {
      const d = new Date(a, m - 1 - atras, 1)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    }
    const dia = String(Math.min(Number(hoy.slice(8, 10)), 28)).padStart(2, '0')
    await db.gastos.bulkAdd([
      { loteId, categoria: 'energia', descripcion: 'Luz', monto: 2200, fecha: `${mes(2)}-${dia}`, creado: Date.now() },
      { loteId, categoria: 'energia', descripcion: 'Luz', monto: 2350, fecha: `${mes(1)}-${dia}`, creado: Date.now() },
    ])
  })

  await page.goto('/')
  const delMes = page.getByRole('region', { name: 'Gastos del mes' })
  await expect(delMes).toContainText('Luz')
  await expect(delMes.getByLabel('Monto de Luz')).toHaveValue('2350')
  await delMes.getByRole('button', { name: 'Este mes no' }).click()
  await expect(delMes).toBeHidden()
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Pollada')
  await expect(page.getByRole('region', { name: 'Gastos del mes' })).toHaveCount(0)
})
