import { useEffect, useState } from 'react'

// La clave de la API de Claude con la que se leen las facturas. Es de quien usa
// la app —la misma de su app de Facturas— y se guarda solo en este teléfono,
// fuera de los Ajustes: los Ajustes viajan en el respaldo y en el ciclo que se
// le manda al socio, y la clave no tiene que salir de aquí.

const CLAVE = 'avicontrol.claveApi'
const MODELO = 'avicontrol.modeloApi'
const EVENTO = 'clave-api-changed'

// Lo que cuesta cada lectura sale de los precios de la API por millón de
// tokens —Opus 5.5 a US$4 y US$20, Sonnet 5.5 a 2 y 10, Haiku 5.5 a 0.10 y
// 0.50— con una foto de unos 5,000 tokens y la respuesta con lo que piensa.
export const MODELOS = [
  {
    id: 'claude-opus-5-5',
    label: 'Más precisa',
    nombre: 'Opus 5.5',
    detalle: 'La que mejor lee la letra a mano y las fotos malas. Unos 5 a 10 centavos de dólar por factura.',
  },
  {
    id: 'claude-sonnet-5-5',
    label: 'Equilibrada',
    nombre: 'Sonnet 5.5',
    detalle: 'Casi igual de buena, a la mitad del precio: unos 3 a 5 centavos de dólar por factura.',
  },
  {
    id: 'claude-haiku-5-5',
    label: 'Más económica',
    nombre: 'Haiku 5.5',
    detalle: 'Para facturas impresas y claras. Menos de un centavo de dólar por factura.',
  },
] as const

export type ModeloId = (typeof MODELOS)[number]['id']

const leer = (k: string) => {
  try {
    return localStorage.getItem(k) ?? ''
  } catch {
    return ''
  }
}

const escribir = (k: string, v: string) => {
  try {
    if (v) localStorage.setItem(k, v)
    else localStorage.removeItem(k)
  } catch {
    // Sin almacenamiento (modo privado): se pide otra vez la próxima vez.
  }
  window.dispatchEvent(new Event(EVENTO))
}

/** La clave sin espacios ni saltos: al pegarla, el teléfono a veces le mete uno. */
export const limpiarClave = (c: string) => c.replace(/\s+/g, '')

export const getClave = () => limpiarClave(leer(CLAVE))
export const hayClave = () => getClave() !== ''
export const setClave = (c: string) => escribir(CLAVE, limpiarClave(c))

export function getModelo(): ModeloId {
  const m = leer(MODELO)
  return MODELOS.some((x) => x.id === m) ? (m as ModeloId) : MODELOS[0].id
}

export const setModelo = (m: ModeloId) => escribir(MODELO, m === MODELOS[0].id ? '' : m)

/** Las claves de la API empiezan así; otra cosa pegada por error se avisa antes de probarla. */
export const pareceClave = (c: string) => /^sk-ant-[\w-]{20,}$/.test(limpiarClave(c))

/** Para decir cuál está puesta sin enseñarla: «sk-ant-…x7Qa». */
export const claveOculta = (c: string) => (c.length > 14 ? `${c.slice(0, 7)}…${c.slice(-4)}` : '••••')

export const nombreModelo = (m: ModeloId) => MODELOS.find((x) => x.id === m)?.nombre ?? m

/** Si hay clave y cuál modelo, al día cuando se cambian en Ajustes. */
export function useClaveApi() {
  const [estado, setEstado] = useState(() => ({ hay: hayClave(), modelo: getModelo() }))
  useEffect(() => {
    const al = () => setEstado({ hay: hayClave(), modelo: getModelo() })
    window.addEventListener(EVENTO, al)
    // Otra pestaña con la app abierta.
    window.addEventListener('storage', al)
    return () => {
      window.removeEventListener(EVENTO, al)
      window.removeEventListener('storage', al)
    }
  }, [])
  return estado
}
