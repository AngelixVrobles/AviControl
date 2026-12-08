import type { Aplicacion, Gasto, Ingreso, Lote, Pesaje, Registro } from '../db/schema'
import type { LoteMetrics } from './metrics'
import type { Alerta } from './alerts'
import type { Proyeccion } from './proyeccion'
import { CAUSAS_BAJA, categoriaLabel } from './labels'
import { diasEntre, plural, sumarDias } from './format'
import { fcaEstandar, mortalidadEsperadaPct, pesoEstandarLb, tempRecomendadaC } from './standards'
import { pedirJson, ErrorLectura, MENSAJE_ERROR } from './claude'

// La revisión con IA: los números del ciclo, en texto, y Claude dice en
// palabras qué cambió y qué haría. El texto es el mismo que va al servidor
// para la revisión de cada semana: la app lo arma, porque es la que sabe sacar
// las cuentas.

export interface CicloParaRevisar {
  lote: Lote
  registros: Registro[]
  gastos: Gasto[]
  ingresos: Ingreso[]
  pesajes: Pesaje[]
  aplicaciones: Aplicacion[]
  metrics: LoteMetrics
  alertas: Alerta[]
  proyeccion?: Proyeccion | null
  /** Las polladas cerradas de la granja, de la más reciente a la más vieja. */
  cerrados?: { lote: Lote; metrics: LoteMetrics }[]
  hoy: string
}

// Los números como en un informe para leer, no como en la pantalla: sin
// separador de miles ni símbolos que confundan.
const n0 = (v: number) => String(Math.round(v))
const n1 = (v: number) => (Math.round(v * 10) / 10).toString()
const n2 = (v: number) => (Math.round(v * 100) / 100).toString()
const rd = (v: number) => `RD$${Math.round(v)}`
/** «1 muerta», «9 muertas». */
const cuantas = (n: number, una: string, varias: string) => `${Math.round(n)} ${plural(n, una, varias)}`
const prom = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)

/** Lo que se sabe del ciclo, en renglones cortos con sus números. */
export function resumenParaRevision(c: CicloParaRevisar): string {
  const { lote, metrics: m, hoy } = c
  const activo = lote.estado === 'activo'
  const fin = activo ? hoy : (lote.fechaCierre ?? hoy)
  const diaDe = (f: string) => diasEntre(lote.fechaInicio, f)
  const lineas: string[] = []

  lineas.push(
    activo
      ? `Ciclo «${lote.nombre}», en curso: hoy ${hoy} es el día ${m.dias}. Empezó el ${lote.fechaInicio}.`
      : `Ciclo «${lote.nombre}», cerrado el ${lote.fechaCierre} con ${m.dias} días. Empezó el ${lote.fechaInicio}.`,
  )
  lineas.push(
    `Entraron ${lote.cantidadInicial} pollitos${lote.muertosLlegada ? ` (${lote.muertosLlegada} llegaron muertos)` : ''}. ` +
      `Vivas ${m.avesVivas}; muertas ${m.bajas} (${n1(m.mortalidadPct)} %; lo normal a este día, hasta ${n1(mortalidadEsperadaPct(m.dias))} %); ` +
      `descartadas ${c.registros.reduce((a, r) => a + (r.descarte ?? 0), 0)}; vendidas ${m.vendidas}.`,
  )

  // Por semana: lo que se murió, lo que se comió y el calor.
  const semanas = new Map<number, Registro[]>()
  for (const r of c.registros) {
    if (r.fecha > fin) continue
    const s = Math.floor(diaDe(r.fecha) / 7) + 1
    semanas.set(s, [...(semanas.get(s) ?? []), r])
  }
  if (semanas.size) {
    lineas.push('Por semana del ciclo (muertas, descartadas, alimento en lb, temperatura máxima del galpón):')
    for (const [s, rs] of [...semanas.entries()].sort((a, b) => a[0] - b[0])) {
      const temps = rs.map((r) => r.tempMaxC).filter((t): t is number => t != null && t > 0)
      lineas.push(
        `- Semana ${s}: ${cuantas(rs.reduce((a, r) => a + (r.mortalidad ?? 0), 0), 'muerta', 'muertas')}, ` +
          `${cuantas(rs.reduce((a, r) => a + (r.descarte ?? 0), 0), 'descartada', 'descartadas')}, ${n0(rs.reduce((a, r) => a + r.alimentoLb, 0))} lb` +
          (temps.length ? `, hasta ${n1(Math.max(...temps))} °C` : '') +
          (rs.length < 7 ? ` (${rs.length} días anotados)` : ''),
      )
    }
  }

  // Los últimos días, uno por uno.
  const desde = sumarDias(fin, -9)
  const recientes = c.registros.filter((r) => r.fecha >= desde && r.fecha <= fin).sort((a, b) => a.fecha.localeCompare(b.fecha))
  if (recientes.length) {
    lineas.push('Los últimos días anotados:')
    for (const r of recientes) {
      const d = diaDe(r.fecha)
      const partes = [cuantas(r.mortalidad, 'muerta', 'muertas')]
      if (r.causa && r.mortalidad > 0) partes[0] += ` (${CAUSAS_BAJA.find((x) => x.id === r.causa)?.label.toLowerCase()})`
      if (r.descarte) partes.push(cuantas(r.descarte, 'descartada', 'descartadas'))
      if (r.alimentoLb > 0) partes.push(`${n0(r.alimentoLb)} lb de alimento`)
      if (r.aguaL) partes.push(`${n0(r.aguaL)} L de agua`)
      if (r.tempMaxC) partes.push(`${n1(r.tempMaxC)} °C (lo recomendado a su edad, ${tempRecomendadaC(d)} °C)`)
      if (r.humedadPct) partes.push(`${n0(r.humedadPct)} % de humedad`)
      if (r.pesoPromedio) partes.push(`peso ${n2(r.pesoPromedio)} lb`)
      if (r.soloPeso) partes.push('solo se anotó el peso')
      lineas.push(`- ${r.fecha}, día ${d}: ${partes.join(', ')}${r.nota ? `. Nota: ${r.nota}` : ''}`)
    }
    const ultima = recientes[recientes.length - 1].fecha
    if (activo && ultima < hoy) {
      const faltan = diasEntre(ultima, hoy)
      lineas.push(`El último día anotado es el ${ultima}: ${faltan === 1 ? 'falta' : 'faltan'} ${cuantas(faltan, 'día', 'días')} por anotar.`)
    }
  } else if (activo) lineas.push('No hay días anotados en los últimos diez días.')

  // El peso, contra el estándar Cobb a la misma edad.
  const pesajes = [...c.pesajes].filter((p) => p.pesos.length).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-4)
  for (const p of pesajes) {
    const d = diaDe(p.fecha)
    const promedio = prom(p.pesos)!
    lineas.push(
      `Pesaje del ${p.fecha} (día ${d}): ${p.pesos.length} aves, promedio ${n2(promedio)} lb, ` +
        `de ${n2(Math.min(...p.pesos))} a ${n2(Math.max(...p.pesos))} lb; el estándar Cobb a ese día, ${n2(pesoEstandarLb(d))} lb.`,
    )
  }
  if (m.pesoEstimadoLb != null)
    lineas.push(
      `Peso estimado ${activo ? 'hoy' : 'al cerrar'}: ${n2(m.pesoEstimadoLb)} lb (el estándar Cobb, ${n2(pesoEstandarLb(m.dias))} lb).` +
        (m.pesoVentaLb ? ` Lo que pesaron en pie las vendidas: ${n2(m.pesoVentaLb)} lb.` : ''),
    )
  else if (!pesajes.length) lineas.push('No se ha pesado en este ciclo.')

  if (m.alimentoTotalLb > 0)
    lineas.push(
      `Alimento: ${n0(m.alimentoTotalLb)} lb en total` +
        (m.fca != null && m.diaAlimento != null
          ? `; conversión (libras de alimento por libra de pollo) ${n2(m.fca)}, el estándar a ese día ${n2(fcaEstandar(m.diaAlimento))}.`
          : '.'),
    )

  const vacunas = c.aplicaciones.filter((a) => a.fecha <= fin).sort((a, b) => a.fecha.localeCompare(b.fecha))
  if (vacunas.length)
    lineas.push(
      `Vacunas y medicinas: ${vacunas.map((a) => `${a.nombre} (${a.tipo}, día ${diaDe(a.fecha)})`).join('; ')}.`,
    )

  // El dinero.
  const porCategoria = new Map<string, number>()
  for (const g of c.gastos) porCategoria.set(g.categoria, (porCategoria.get(g.categoria) ?? 0) + g.monto)
  const gastos = [...porCategoria.entries()].sort((a, b) => b[1] - a[1])
  lineas.push(
    `Dinero: gastado ${rd(m.costos)} (pollitos ${rd(lote.costoInicial)}` +
      gastos.map(([cat, v]) => `; ${categoriaLabel(cat).toLowerCase()} ${rd(v)}`).join('') +
      `). Vendido ${rd(m.ingresos)}${m.porCobrar > 0 ? `, de eso falta por cobrar ${rd(m.porCobrar)}` : ''}.` +
      (m.costoPorLb != null ? ` Costo por libra ${rd(m.costoPorLb)}.` : ''),
  )
  if (!activo) lineas.push(`Resultado: ganancia ${rd(m.ganancia)} (${n1(m.margenPct)} % de lo vendido).`)

  const p = c.proyeccion
  if (activo && p)
    lineas.push(
      `Lo que calcula la app: ${p.listo ? 'ya están para vender' : `venta el día ${p.diaVenta} (${p.fechaEstimada}), en ${p.diasRestantes} días`}, ` +
        `${p.avesAlVender} aves a unas ${n2(p.pesoVentaLb)} lb` +
        (p.pesoVentaRango ? ` (entre ${n2(p.pesoVentaRango[0])} y ${n2(p.pesoVentaRango[1])})` : '') +
        `; falta comprar ${n1(p.alimentoPorComprarQuintales)} quintales de alimento; precio para no perder ${rd(p.precioEquilibrioLb)} la libra` +
        (p.gananciaProyectada != null ? `; ganancia estimada ${rd(p.gananciaProyectada)}` : '') +
        (p.gananciaRango ? ` (entre ${rd(p.gananciaRango[0])} y ${rd(p.gananciaRango[1])})` : '') +
        '.',
    )

  if (c.alertas.length) lineas.push(`Avisos que da la app hoy: ${c.alertas.map((a) => a.texto).join('; ')}.`)

  const cerrados = (c.cerrados ?? []).filter((x) => x.lote.id !== lote.id).slice(0, 3)
  if (cerrados.length) {
    lineas.push('Sus ciclos anteriores, ya cerrados:')
    for (const x of cerrados) {
      const xm = x.metrics
      lineas.push(
        `- «${x.lote.nombre}» (${x.lote.fechaInicio}): ${xm.dias} días, ${x.lote.cantidadInicial} pollitos, mortalidad ${n1(xm.mortalidadPct)} %` +
          (xm.pesoFinalLb != null ? `, peso final ${n2(xm.pesoFinalLb)} lb` : '') +
          (xm.fca != null ? `, conversión ${n2(xm.fca)}` : '') +
          `, ganancia ${rd(xm.ganancia)}.`,
      )
    }
  }
  return lineas.join('\n')
}

// ---------------------------------------------------------------------------
// La pregunta y la respuesta

export const ESQUEMA_REVISION = {
  type: 'object' as const,
  properties: {
    titular: { type: 'string' },
    puntos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tipo: { type: 'string', enum: ['bien', 'ojo', 'hacer'] },
          texto: { type: 'string' },
        },
        required: ['tipo', 'texto'],
        additionalProperties: false,
      },
    },
  },
  required: ['titular', 'puntos'],
  additionalProperties: false,
}

export function instruccionesRevision(resumen: string, activo: boolean): string {
  return [
    'Eres un asesor con mucha experiencia en granjas de pollos de engorde en República Dominicana. Le hablas al dueño de una granja pequeña, de tú, en español sencillo, como se habla en el campo, sin palabras en inglés ni siglas.',
    activo
      ? 'Revisa cómo va su ciclo y dile qué cambió en los últimos días o qué se sale de lo normal —mortalidad, consumo de alimento y de agua, calor, peso contra el estándar Cobb, conversión, costos, cobros—, y qué harías tú, en concreto: qué hacer, cuándo y por qué.'
      : 'Este ciclo ya cerró. Dile cómo le fue contra lo normal y contra sus ciclos anteriores, qué hizo bien y qué cambiarías en el próximo, en concreto.',
    'Usa solo los datos de abajo: lo que no está anotado no lo inventes, y si para decidir hace falta un dato —pesar, anotar la temperatura—, dilo. Los números ya los ve en la app: repite solo los que explican lo que dices. Si todo va bien, dilo corto y no busques problemas. No recomiendes medicinas por nombre ni dosis: para eso, que llame al veterinario.',
    'Responde con:',
    '- titular: lo más importante, en una frase corta.',
    '- puntos: de 2 a 5, de lo más importante a lo menos, cada uno de una o dos frases. tipo "bien" para lo que va bien, "ojo" para lo que hay que vigilar o va mal, "hacer" para lo que harías ya.',
    '<ciclo>',
    resumen,
    '</ciclo>',
  ].join('\n')
}

export interface PuntoRevision {
  tipo: 'bien' | 'ojo' | 'hacer'
  texto: string
}

export interface Revision {
  titular: string
  puntos: PuntoRevision[]
  /** Cuándo se hizo, en milisegundos. */
  creado: number
  /** El día del ciclo que se revisó. */
  dia: number
  modelo?: string
}

const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')

/** Lo que volvió, revisado: sin titular no hay revisión, y como mucho cinco puntos. */
export function leerRevision(raw: unknown): Pick<Revision, 'titular' | 'puntos'> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const titular = limpio(o.titular, 240)
  if (!titular) return undefined
  const puntos = (Array.isArray(o.puntos) ? o.puntos : [])
    .map((p): PuntoRevision | undefined => {
      if (!p || typeof p !== 'object') return undefined
      const { tipo, texto } = p as Record<string, unknown>
      const t = limpio(texto, 600)
      return t && (tipo === 'bien' || tipo === 'ojo' || tipo === 'hacer') ? { tipo, texto: t } : undefined
    })
    .filter((p): p is PuntoRevision => !!p)
    .slice(0, 5)
  return { titular, puntos }
}

export async function revisarCiclo(c: CicloParaRevisar, senal?: AbortSignal): Promise<Revision> {
  const raw = await pedirJson({
    instrucciones: instruccionesRevision(resumenParaRevision(c), c.lote.estado === 'activo'),
    imagenes: [],
    esquema: ESQUEMA_REVISION,
    esfuerzo: 'medium',
    senal,
  })
  const r = leerRevision(raw)
  if (!r) throw new ErrorLectura('invalida')
  return { ...r, creado: Date.now(), dia: c.metrics.dias }
}

export function mensajeErrorRevision(e: unknown): string {
  const codigo = e instanceof ErrorLectura ? e.codigo : 'fallo'
  switch (codigo) {
    case 'sin_internet':
      return 'No hay internet. La revisión se pide cuando haya señal.'
    case 'lenta':
      return 'Tardó demasiado. Intenta otra vez, mejor con buena señal.'
    case 'rechazo':
    case 'incompleta':
    case 'invalida':
    case 'fallo':
      return 'No salió la revisión. Intenta otra vez.'
    default:
      return MENSAJE_ERROR[codigo]
  }
}

// ---------------------------------------------------------------------------
// La última de cada ciclo, guardada en este aparato

const CLAVE = 'avicontrol.revisiones'
const MAX_GUARDADAS = 20

function leerTodas(): Record<string, Revision> {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Revision>) : {}
  } catch {
    return {}
  }
}

export function revisionGuardada(loteId: number): Revision | undefined {
  const r = leerTodas()[String(loteId)]
  const ok = r && typeof r.creado === 'number' && typeof r.dia === 'number' && leerRevision(r)
  return ok ? { ...r, ...ok } : undefined
}

export function guardarRevision(loteId: number, r: Revision) {
  const todas = { ...leerTodas(), [String(loteId)]: r }
  // Las más viejas se van: de un ciclo de hace un año ya no hace falta.
  const quedan = Object.entries(todas)
    .sort((a, b) => (b[1]?.creado ?? 0) - (a[1]?.creado ?? 0))
    .slice(0, MAX_GUARDADAS)
  try {
    localStorage.setItem(CLAVE, JSON.stringify(Object.fromEntries(quedan)))
  } catch {
    // Sin dónde guardarla, se ve ahora y se pide otra vez la próxima.
  }
}
