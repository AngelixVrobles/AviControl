import type { Aplicacion, Gasto, Ingreso, Lote, Pesaje, Registro } from '../db/schema'
import type { LoteMetrics } from './metrics'
import type { Alerta } from './alerts'
import type { Proyeccion } from './proyeccion'
import { agendaSanitaria } from './sanidad'
import { alimentoPorTipo, nombreFase } from './alimentos'
import { retiroEn } from './retiro'
import { nombreComprador, pendienteDe } from './cobros'
import { sinAves } from './lote'
import { tamanoMuestra } from './muestreo'
import { fecha, money, num, numCorto, sumarDias } from './format'
import { DIAS_RETIRO, FASES_ALIMENTO, type HitoSanitario } from './standards'

// La agenda de la granja: lo que tiene fecha —vacunas, cambios y fin del
// alimento, retiro, venta, pesajes y cobros— y lo urgente de ahora. La arma la
// app, que es la que sabe sacar las cuentas, y la sube con lo demás; con ella
// el servidor manda los avisos de la mañana, arma el calendario y la revisión
// del lunes sin saber nada de pollos. Cada aviso ya va escrito para el día en
// que toca: el servidor solo busca el de hoy.

export interface EventoAgenda {
  /** El mismo para la misma cosa aunque cambie de fecha: el calendario la mueve en vez de repetirla. */
  id: string
  fecha: string
  /** Para el calendario: «Gumboro · Pollada 12». */
  titulo: string
  detalle?: string
  /** Lo que dice el aviso de la mañana en cada día que toca avisar: «Hoy toca Gumboro». */
  avisos?: Record<string, string>
}

export interface UrgenteAgenda {
  /** No cambia mientras sea lo mismo: lo ya avisado no se repite. */
  clave: string
  texto: string
  url?: string
}

export interface CicloAgenda {
  id: number
  nombre: string
  fechaInicio: string
}

export interface RevisionPendiente {
  loteId: number
  nombre: string
  dia: number
  instrucciones: string
}

export interface Agenda {
  v: 1
  /** El día en que se armó, en la hora de la granja. */
  hoy: string
  zona: string
  granja: string
  eventos: EventoAgenda[]
  urgentes: UrgenteAgenda[]
  /** Los ciclos con aves: el aviso de la tarde dice si falta anotar su día. */
  ciclos: CicloAgenda[]
  correo?: string
  revisiones?: RevisionPendiente[]
  esquemaRevision?: object
}

export interface CicloDeAgenda {
  lote: Lote
  registros: Registro[]
  gastos: Gasto[]
  pesajes: Pesaje[]
  aplicaciones: Aplicacion[]
  metrics: LoteMetrics
  proyeccion: Proyeccion | null
  alertas: Alerta[]
  /** Lo que se le pregunta a Claude en la revisión del lunes, ya armado. */
  instrucciones?: string
}

export interface EntradaAgenda {
  hoy: string
  zona: string
  granja: string
  plan: HitoSanitario[]
  /** Los ciclos en curso de la granja. */
  ciclos: CicloDeAgenda[]
  /** Todas las ventas y todos los ciclos: lo que se debe no es de un solo ciclo. */
  ingresos: Ingreso[]
  lotes: Lote[]
  correo?: string
  revisar?: boolean
  esquemaRevision?: object
}

/** Lo de la semana pasada sigue en el calendario; lo de dentro de dos meses todavía no. */
export const DIAS_ATRAS = 7
export const DIAS_ADELANTE = 60
/** Los avisos de lo que se le debe a la granja: a los 15 días de la venta, y cada 15 después. */
export const AVISOS_COBRO = [15, 30, 45, 60]

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
/** Días de `desde` a `hasta`, negativo si `hasta` es antes. */
const entre = (desde: string, hasta: string) => Math.round((utc(hasta) - utc(desde)) / 86_400_000)
const diaSemana = (iso: string) => DIAS_SEMANA[new Date(utc(iso)).getUTCDay()]

/** Cómo se dice `fecha` el día `dia`: «hoy», «mañana», «el jueves» o «el jueves 17». */
export function cuandoEs(fecha: string, dia: string): string {
  const d = entre(dia, fecha)
  if (d === 0) return 'hoy'
  if (d === 1) return 'mañana'
  if (d > 1 && d < 7) return `el ${diaSemana(fecha)}`
  return `el ${diaSemana(fecha)} ${Number(fecha.slice(8))}`
}

/** «gumboro-refuerzo»: para los id, que el calendario quiere sin espacios ni acentos. */
const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30) || 'x'

/** Un aviso cada día de `desde` a `hasta`, cada uno dicho para su día. */
function avisosEntre(desde: string, hasta: string, texto: (dia: string) => string): Record<string, string> {
  const out: Record<string, string> = {}
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) out[d] = texto(d)
  return out
}

function eventosDelCiclo(c: CicloDeAgenda, e: EntradaAgenda, varios: boolean): EventoAgenda[] {
  const { lote, metrics: m, proyeccion: p } = c
  const { hoy } = e
  // Con un solo ciclo, «Hoy toca Gumboro»; con varios, de cuál.
  const en = varios ? ` en «${lote.nombre}»` : ''
  const de = ` · ${lote.nombre}`
  const out: EventoAgenda[] = []
  const venta = p && !p.listo ? p.fechaEstimada : undefined
  const finCiclo = venta ?? sumarDias(lote.fechaInicio, Math.max(m.dias, m.diaObjetivo))

  // Las vacunas del plan que no se han puesto.
  for (const s of agendaSanitaria(lote, m.dias, e.plan, c.aplicaciones)) {
    if (s.diaPlan == null || !s.fechaPlan || s.estado === 'aplicado' || s.estado === 'extra') continue
    out.push({
      id: `vacuna-${lote.id}-${slug(s.nombre)}-${s.diaPlan}`,
      fecha: s.fechaPlan,
      titulo: `${s.nombre}${de}`,
      detalle: `Día ${s.diaPlan} del plan sanitario. Cuando la pongas, márcala en Sanidad.`,
      avisos: {
        [sumarDias(s.fechaPlan, -1)]: `Mañana toca ${s.nombre}${en}`,
        [s.fechaPlan]: `Hoy toca ${s.nombre}${en}`,
        [sumarDias(s.fechaPlan, 1)]: `Ayer tocaba ${s.nombre}${en}: si ya se puso, márcala en Sanidad`,
      },
    })
  }

  // El alimento. Con las compras anotadas, cuándo se acaba el que se está
  // dando; sin compras, los días en que cambia por la edad.
  const porTipo = alimentoPorTipo(lote, c.registros, c.gastos, m)
  if (porTipo.partidas.length) {
    const actual = porTipo.fases.find((f) => f.fase === porTipo.actual)
    const sigue = porTipo.siguiente ? porTipo.fases.find((f) => f.fase === porTipo.siguiente) : undefined
    const fin = sumarDias(hoy, porTipo.alcanzaActual)
    // El último que alcanza hasta la venta no es noticia.
    if (actual && actual.quedaLb > 0 && porTipo.alcanzaActual <= 21 && (porTipo.siguiente || fin < finCiclo)) {
      const nombre = nombreFase(porTipo.actual).toLowerCase()
      const comprar =
        porTipo.siguiente && (!sigue || sigue.quedaLb <= 0) ? nombreFase(porTipo.siguiente).toLowerCase() : undefined
      const consejo = comprar ? `: compra ${comprar}` : porTipo.siguiente ? '' : ': compra más'
      out.push({
        id: `alimento-${lote.id}-${porTipo.actual}`,
        fecha: fin,
        titulo: `Se acaba el ${nombre}${de}`,
        detalle: comprar
          ? `Lo que sigue es ${comprar}, y todavía no se ha comprado.`
          : porTipo.siguiente
            ? `Después sigue el ${nombreFase(porTipo.siguiente).toLowerCase()}, que ya está comprado.`
            : 'No alcanza hasta la venta: hay que comprar más.',
        avisos: avisosEntre(sumarDias(fin, -3), fin, (d) => `El ${nombre} se acaba ${cuandoEs(fin, d)}${en}${consejo}`),
      })
    }
  } else {
    for (const f of FASES_ALIMENTO) {
      if (f.desde <= m.dias) continue
      const dia = sumarDias(lote.fechaInicio, f.desde)
      if (dia > finCiclo) continue
      const nombre = f.nombre.toLowerCase()
      out.push({
        id: `fase-${lote.id}-${f.id}`,
        fecha: dia,
        titulo: `Cambio a ${nombre}${de}`,
        detalle: `Desde el día ${f.desde}, alimento ${nombre}: ${f.proteinaPct} % de proteína, en ${f.presentacion.toLowerCase()}.`,
        avisos: {
          [sumarDias(dia, -1)]: `Mañana cambia a alimento ${nombre}${en}`,
          [dia]: `Hoy cambia a alimento ${nombre}${en}`,
        },
      })
    }
  }

  // Lo que se dio con retiro: desde cuándo se puede vender.
  const retiro = retiroEn(c.aplicaciones, hoy)
  if (retiro)
    out.push({
      id: `retiro-${lote.id}-${slug(retiro.nombre)}`,
      fecha: retiro.libreDesde,
      titulo: `Fin del retiro de ${retiro.nombre}${de}`,
      detalle: `Desde este día se puede vender: se cumplen los ${retiro.dias} días de retiro.`,
      avisos: { [retiro.libreDesde]: `Desde hoy se puede vender${en}: se cumplió el retiro de ${retiro.nombre}` },
    })

  // La venta que calcula la app, y antes, quitar el alimento medicado.
  if (p && venta) {
    const quitar = sumarDias(venta, -DIAS_RETIRO)
    if (quitar >= hoy)
      out.push({
        id: `medicado-${lote.id}`,
        fecha: quitar,
        titulo: `Quitar el alimento medicado${de}`,
        detalle: `Faltan ${DIAS_RETIRO} días para la venta que calcula la app.`,
        avisos: { [quitar]: `Faltan ${DIAS_RETIRO} días para la venta${en}: retira el alimento medicado` },
      })
    const antes = sumarDias(venta, -3)
    out.push({
      id: `venta-${lote.id}`,
      fecha: venta,
      titulo: `Venta calculada${de}`,
      detalle: `Unas ${num(p.avesAlVender)} aves a ${numCorto(p.pesoVentaLb, 2)} lb. La fecha se mueve sola con los pesajes y lo que anotas.`,
      avisos: {
        [antes]: `La venta${en} se calcula para ${cuandoEs(venta, antes)}: ve avisando al comprador`,
        [venta]: `Hoy es el día de venta que calcula la app${en}`,
      },
    })
  }

  // Pesar cada semana: sin peso no hay proyección.
  const pesados = [
    ...c.pesajes.filter((x) => x.pesos.length).map((x) => x.fecha),
    ...c.registros.filter((r) => r.pesoPromedio != null).map((r) => r.fecha),
  ].sort()
  const ultimo = pesados[pesados.length - 1]
  const pesar = sumarDias(ultimo ?? lote.fechaInicio, 7)
  if (pesar < finCiclo) {
    const aves = tamanoMuestra(m.avesVivas)
    out.push({
      id: `pesar-${lote.id}`,
      fecha: pesar,
      titulo: `Pesar ${num(aves)} aves${de}`,
      detalle: ultimo
        ? `Una semana desde el último pesaje, del ${fecha(ultimo)}.`
        : 'La primera semana: el peso dice si el arranque fue bueno.',
      avisos: { [pesar]: `Hoy toca pesar unas ${num(aves)} aves${en}` },
    })
  }
  return out
}

// Lo que se le debe a la granja, venta por venta.
function eventosDeCobro(e: EntradaAgenda, varios: boolean): EventoAgenda[] {
  const lotes = new Map(e.lotes.map((l) => [l.id, l]))
  const out: EventoAgenda[] = []
  for (const i of e.ingresos) {
    const debe = pendienteDe(i)
    if (!i.credito || debe < 1) continue
    const quien = nombreComprador(i)
    const lote = i.loteId != null ? lotes.get(i.loteId) : undefined
    const de = varios && lote ? ` de «${lote.nombre}»` : ''
    const avisos: Record<string, string> = {}
    for (const n of AVISOS_COBRO) avisos[sumarDias(i.fecha, n)] = `${quien} lleva ${n} días debiendo ${money(debe)}${de}`
    out.push({
      id: `cobro-${i.id}`,
      fecha: sumarDias(i.fecha, AVISOS_COBRO[0]),
      titulo: `Cobrar a ${quien}: ${money(debe)}`,
      detalle: `Venta a crédito del ${fecha(i.fecha)}${lote ? `, de «${lote.nombre}»` : ''}.`,
      avisos,
    })
  }
  return out
}

export function armarAgenda(e: EntradaAgenda): Agenda {
  const { hoy } = e
  const conAves = e.ciclos.filter((c) => c.lote.estado === 'activo' && !c.lote.compartido && !sinAves(c.metrics))
  const varios = conAves.length > 1
  const desde = sumarDias(hoy, -DIAS_ATRAS)
  const hasta = sumarDias(hoy, DIAS_ADELANTE)

  const eventos = [...conAves.flatMap((c) => eventosDelCiclo(c, e, varios)), ...eventosDeCobro(e, varios)]
    .map((ev) => {
      // Los avisos de días que ya pasaron no se van a usar.
      const avisos = Object.fromEntries(Object.entries(ev.avisos ?? {}).filter(([d]) => d >= hoy && d <= hasta))
      return { ...ev, avisos: Object.keys(avisos).length ? avisos : undefined }
    })
    .filter((ev) => (ev.fecha >= desde && ev.fecha <= hasta) || ev.avisos)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))

  const urgentes: UrgenteAgenda[] = []
  for (const c of conAves)
    for (const a of c.alertas) {
      if (a.urgente !== 'agua') continue
      const dia = c.registros.filter((r) => r.aguaL).map((r) => r.fecha).sort().pop() ?? hoy
      urgentes.push({
        clave: `agua-${c.lote.id}-${dia}`,
        texto: varios ? `«${c.lote.nombre}»: ${a.texto}` : a.texto,
        url: `/lotes/${c.lote.id}`,
      })
    }

  const revisiones = e.revisar
    ? conAves
        .filter((c) => c.instrucciones && c.registros.length >= 3)
        .map((c) => ({ loteId: c.lote.id, nombre: c.lote.nombre, dia: c.metrics.dias, instrucciones: c.instrucciones! }))
    : []

  return {
    v: 1,
    hoy,
    zona: e.zona,
    granja: e.granja,
    eventos: eventos.map(({ avisos, ...ev }) => (avisos ? { ...ev, avisos } : ev)),
    urgentes,
    ciclos: conAves.map((c) => ({ id: c.lote.id, nombre: c.lote.nombre, fechaInicio: c.lote.fechaInicio })),
    ...(e.correo ? { correo: e.correo } : {}),
    ...(revisiones.length ? { revisiones, esquemaRevision: e.esquemaRevision } : {}),
  }
}
