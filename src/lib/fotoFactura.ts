import type { FotoFactura } from '../db/schema'
import type { ImagenParaLeer } from './claude'
import { leerQrDgii, type QrDgii } from './rd'

// La foto de la factura, preparada en el teléfono antes de mandarla: del
// tamaño más grande que la API lee completo —más grande lo achica ella y es
// gastar señal—, en JPEG, y con el código QR de la DGII buscado en la foto
// original, donde se ve mejor.

/** Lo más grande que leen los modelos de ahora: 2576 px de lado y 4784 cuadritos de 28 px. */
const LADO_MAX = 2576
const CUADROS_MAX = 4784
const CUADRO = 28

/** El tamaño al que se manda: lo más grande que cabe en los dos límites, sin agrandar. */
export function medidaParaLeer(ancho: number, alto: number): { ancho: number; alto: number } {
  if (!(ancho > 0) || !(alto > 0)) return { ancho: 1, alto: 1 }
  let k = Math.min(1, LADO_MAX / Math.max(ancho, alto), Math.sqrt((CUADROS_MAX * CUADRO * CUADRO) / (ancho * alto)))
  const cuadros = (f: number) => Math.ceil((ancho * f) / CUADRO) * Math.ceil((alto * f) / CUADRO)
  // Al redondear hacia arriba puede pasarse por una fila: se baja un poco.
  while (k > 0.01 && cuadros(k) > CUADROS_MAX) k *= 0.99
  return { ancho: Math.max(1, Math.round(ancho * k)), alto: Math.max(1, Math.round(alto * k)) }
}

function abrirImagen(archivo: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(archivo)
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo abrir esta foto. Mándala como JPG o PNG.'))
    img.src = url
  }).finally(() => setTimeout(() => URL.revokeObjectURL(url), 1000))
}

function lienzo(ancho: number, alto: number) {
  const c = document.createElement('canvas')
  c.width = ancho
  c.height = alto
  return c
}

function aJpeg(c: HTMLCanvasElement, calidad: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo preparar la foto.'))), 'image/jpeg', calidad),
  )
}

async function dibujar(img: HTMLImageElement, ancho: number, alto: number, calidad: number): Promise<FotoFactura> {
  const c = lienzo(ancho, alto)
  const ctx = c.getContext('2d')!
  // Fondo blanco: una captura con transparencia sale negra en JPEG.
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, ancho, alto)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, ancho, alto)
  const blob = await aJpeg(c, calidad)
  return { datos: await blob.arrayBuffer(), tipo: 'image/jpeg' }
}

// En muchas facturas el QR es pequeño (2 a 3 cm) y va abajo, a la izquierda, al
// centro o a la derecha: primero se busca en la foto completa y después por partes.
const ZONAS_QR: [number, number, number, number][] = [
  [0, 0, 1, 1],
  [0, 0.45, 0.6, 0.55],
  [0.4, 0.45, 0.6, 0.55],
  [0.2, 0.45, 0.6, 0.55],
  [0, 0, 0.6, 0.55],
  [0.4, 0, 0.6, 0.55],
  [0, 0.6, 0.42, 0.4],
  [0.29, 0.6, 0.42, 0.4],
  [0.58, 0.6, 0.42, 0.4],
]

async function buscarQr(img: HTMLImageElement): Promise<QrDgii | undefined> {
  let jsQR: typeof import('jsqr').default
  try {
    jsQR = (await import('jsqr')).default
  } catch {
    return undefined
  }
  const W = img.naturalWidth
  const H = img.naturalHeight
  for (const [fx, fy, fw, fh] of ZONAS_QR) {
    const sx = Math.round(W * fx)
    const sy = Math.round(H * fy)
    const sw = Math.round(W * fw)
    const sh = Math.round(H * fh)
    const k = Math.min(2.5, 1400 / Math.max(sw, sh))
    const c = lienzo(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k)))
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height)
    const datos = ctx.getImageData(0, 0, c.width, c.height)
    const codigo = jsQR(datos.data, c.width, c.height, { inversionAttempts: 'dontInvert' })
    const qr = codigo?.data ? leerQrDgii(codigo.data) : undefined
    if (qr) return qr
  }
  return undefined
}

/** La foto lista para leer, y lo que dice su código QR si es una factura electrónica. */
export async function prepararFoto(archivo: Blob): Promise<{ foto: FotoFactura; qr?: QrDgii }> {
  const img = await abrirImagen(archivo)
  const { ancho, alto } = medidaParaLeer(img.naturalWidth, img.naturalHeight)
  const foto = await dibujar(img, ancho, alto, 0.85)
  let qr: QrDgii | undefined
  try {
    qr = await buscarQr(img)
  } catch {
    // Sin el QR se lee igual.
  }
  return { foto, qr }
}

/** Ya guardada, la foto queda como comprobante: más pequeña, que se lee igual. */
export async function achicarFoto(foto: FotoFactura, ladoMax = 1600): Promise<FotoFactura> {
  const img = await abrirImagen(new Blob([foto.datos], { type: foto.tipo }))
  const k = Math.min(1, ladoMax / Math.max(img.naturalWidth, img.naturalHeight))
  if (k >= 1) return foto
  const chica = await dibujar(img, Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k), 0.75)
  return chica.datos.byteLength < foto.datos.byteLength ? chica : foto
}

export function aBase64(foto: FotoFactura): Promise<ImagenParaLeer> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () =>
      resolve({
        datos: String(r.result).split(',')[1] ?? '',
        tipo: foto.tipo === 'image/png' || foto.tipo === 'image/webp' ? foto.tipo : 'image/jpeg',
      })
    r.onerror = () => reject(r.error)
    r.readAsDataURL(new Blob([foto.datos], { type: foto.tipo }))
  })
}

export const urlDeFoto = (foto: FotoFactura) => URL.createObjectURL(new Blob([foto.datos], { type: foto.tipo }))
