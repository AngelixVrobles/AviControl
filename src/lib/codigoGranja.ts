// El código de la granja: lo que une el teléfono con la PC. Es la llave de los
// datos en el servidor —quien lo tiene los ve y los cambia—, así que sale al
// azar y es largo: 120 bits, imposible de adivinar. Se escribe con las letras
// de Crockford, sin I, L, O ni U, que se confunden con 1, 0 y V: quien lo copia
// a mano no tiene que distinguirlas, y si las escribe igual se entienden.

const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const LARGO_CODIGO = 24

/** 15 bytes al azar son 120 bits: justo 24 letras de 5 bits. */
export function nuevoCodigo(azar: Uint8Array = crypto.getRandomValues(new Uint8Array(15))): string {
  let valor = 0
  let bits = 0
  let out = ''
  for (const b of azar) {
    valor = (valor << 8) | b
    bits += 8
    while (bits >= 5) {
      out += ALFABETO[(valor >>> (bits - 5)) & 31]
      bits -= 5
    }
    valor &= (1 << bits) - 1
  }
  return out
}

/**
 * Lo que escribió o pegó la persona, como código: sin espacios ni guiones, en
 * mayúsculas, con la O como cero y la I y la L como uno. Si pegó el enlace
 * entero, se toma lo que va después de «granja=».
 */
export function normalizarCodigo(texto: string): string {
  const s = String(texto ?? '')
  const enlace = /granja=([0-9a-z\s-]+)/i.exec(s)
  return (enlace ? enlace[1] : s)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
}

export const codigoValido = (c: string) => /^[0-9A-HJKMNP-TV-Z]{24}$/.test(c)

/** De cuatro en cuatro, para leerlo y dictarlo: «7Q2M-…». */
export const mostrarCodigo = (c: string) => (c.match(/.{1,4}/g) ?? []).join('-')

/** El enlace que abre la app y conecta: el código va después del #, que no llega al servidor. */
export const enlaceGranja = (origen: string, c: string) => `${origen.replace(/\/+$/, '')}/#granja=${c}`

/** El código de un enlace «…/#granja=…», si trae uno que sirve. */
export function codigoDelEnlace(hash: string): string | undefined {
  if (!/granja=/i.test(hash)) return undefined
  const c = normalizarCodigo(hash)
  return codigoValido(c) ? c : undefined
}
