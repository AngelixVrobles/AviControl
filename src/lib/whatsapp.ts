import type { CompradorQueDebe, VentaPorCobrar } from './cobros'
import { cobradoDe } from './cobros'
import { alimentoFuturo, nombreFase, type AlimentoPorTipo } from './alimentos'
import { eficienciaAlimento, type LoteMetrics } from './metrics'
import { fecha, fechaLarga, hoyISO, money, num, numCorto, plural, sumarDias } from './format'
import { alimentoDiaEstandarLb, LB_POR_QUINTAL, type FaseId } from './standards'
import { precioCorto, precioDe } from './venta'

// Los mensajes de WhatsApp que la app deja escritos: cobrarle a un comprador lo
// que debe y pedirle al suplidor el alimento que falta. Se arman aquí, sin
// pantalla, para poder probarlos; la hoja los muestra para cambiarlos antes de
// mandarlos, y el productor solo le da a enviar.

/**
 * El número como lo pide WhatsApp: solo dígitos y con el código del país. Los
 * de aquí —809, 829, 849— se escriben con diez dígitos y les falta el 1. Sin
 * el código de área no se sabe de dónde es, y no se adivina.
 */
export function numeroWhatsApp(tel?: string): string | undefined {
  let d = String(tel ?? '').replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 10 && /^[2-9]/.test(d)) return `1${d}`
  if (d.length >= 11 && d.length <= 15 && !d.startsWith('0')) return d
  return undefined
}

/** El enlace que abre WhatsApp con el mensaje. Sin número, WhatsApp pregunta a quién. */
export function enlaceWhatsApp(texto: string, tel?: string): string {
  return `https://wa.me/${numeroWhatsApp(tel) ?? ''}?text=${encodeURIComponent(texto)}`
}

// Cada venta con lo que el comprador reconoce: el día, las libras y el
// precio. Si ya abonó, lo que abonó y lo que queda.
function lineaVenta(v: VentaPorCobrar): string {
  const i = v.ingreso
  const precio = precioDe(i)
  const que =
    i.tipo !== 'aves'
      ? i.descripcion?.trim() || 'venta'
      : i.pesoLb && i.pesoLb > 0 && precio != null
        ? `${numCorto(i.pesoLb, 1)} lb${i.arreglado ? ' arregladas' : ''} a ${precioCorto(precio)}`
        : i.cantidad > 0
          ? `${num(i.cantidad)} ${plural(i.cantidad, 'pollo', 'pollos')}`
          : 'pollos'
  const abonado = cobradoDe(i)
  const balance = abonado >= 1 ? `; abonaste ${money(abonado)}, quedan ${money(v.pendiente)}` : ''
  return `• ${fecha(i.fecha)}: ${que} = ${money(i.monto)}${balance}`
}

/** El cobro a un comprador: cada venta que debe y el total. */
export function mensajeCobro(c: CompradorQueDebe): string {
  const saludo = c.comprador === 'Sin nombre' ? 'Hola' : `Hola ${c.comprador}`
  return [
    `${saludo}, saludos. Te paso la cuenta de lo que queda pendiente:`,
    '',
    ...c.ventas.map(lineaVenta),
    '',
    `Total pendiente: ${money(c.total)}.`,
    'Gracias.',
  ].join('\n')
}

export interface Pedido {
  /** Lo que falta comprar de cada tipo, en libras. */
  comprar: { fase: FaseId; lb: number }[]
  /** El último día que alcanza lo del almacén: el pedido tiene que llegar antes. */
  para?: string
  hoy?: string
}

/**
 * Cuántos sacos pedir: siempre enteros y hacia arriba, porque quedarse corto
 * es dejar las aves sin comer. Un pelo por encima de un quintal no pide otro.
 */
export const quintalesAPedir = (lb: number) => (lb > 0 ? Math.max(1, Math.ceil(lb / LB_POR_QUINTAL - 0.05)) : 0)

/**
 * Lo que se pide de cada tipo: lo que falta hasta la venta, repartido como lo
 * reparte la proyección, para que el pedido diga los mismos quintales que la
 * ficha del alimento. Sin tipos, todo del que se está dando.
 */
export function comprarParaPedido(
  p: { comprarPorTipo: { fase: FaseId; lb: number }[]; alimentoPorComprarLb: number },
  actual: FaseId,
): { fase: FaseId; lb: number }[] {
  if (!(p.alimentoPorComprarLb > 0)) return []
  const tipos = p.comprarPorTipo.filter((c) => c.lb > 0)
  const suma = tipos.reduce((a, c) => a + c.lb, 0)
  if (!(suma > 0)) return [{ fase: actual, lb: p.alimentoPorComprarLb }]
  return tipos.map((c) => ({ fase: c.fase, lb: (c.lb * p.alimentoPorComprarLb) / suma }))
}

/**
 * Sin pesajes no hay proyección, pero el alimento se acaba igual: lo que falta
 * hasta el día de venta sale del consumo del estándar, como en el plan, con lo
 * que hay en el almacén primero.
 */
export function comprarSinPesaje(porTipo: AlimentoPorTipo, m: LoteMetrics): { fase: FaseId; lb: number }[] {
  if (m.avesVivas <= 0) return []
  const ef = eficienciaAlimento(m)
  return alimentoFuturo(porTipo, m.dias, Math.max(m.dias, m.diaObjetivo), (d) => m.avesVivas * alimentoDiaEstandarLb(d) * ef)
    .comprar.map(({ fase, lb }) => ({ fase, lb }))
}

/** El pedido de alimento al suplidor: cuántos quintales de cada tipo y para cuándo. */
export function mensajePedido({ comprar, para, hoy = hoyISO() }: Pedido): string {
  const partes = comprar
    .filter((c) => c.lb > 0)
    .map((c) => {
      const qq = quintalesAPedir(c.lb)
      return `${num(qq)} ${plural(qq, 'quintal', 'quintales')} de ${nombreFase(c.fase).toLowerCase()}`
    })
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0]
  const cuando =
    !para || para <= hoy
      ? 'lo antes posible'
      : para === sumarDias(hoy, 1)
        ? 'para mañana'
        : `para el ${fechaLarga(para).replace(',', '')}`
  return `Hola, saludos. Necesito ${lista ?? 'alimento'} ${cuando}. ¿Me lo puedes mandar? Gracias.`
}
