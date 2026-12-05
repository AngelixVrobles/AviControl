import { codigoValido } from './codigoGranja'

// Con qué granja está conectado este teléfono o esta PC, y hasta dónde ha
// bajado. Se guarda aparte de los datos: borrar los datos no desconecta, y
// desconectar no borra nada.

export const CLAVE_CONEXION = 'avicontrol.granja'

export interface Conexion {
  codigo: string
  /** Hasta qué número de cambio del servidor ya se bajó. */
  cursor: number
  /** Cuándo fue la última vez que se sincronizó bien. */
  ultima?: number
  /** La granja en el servidor: si cambia, la base es otra y hay que mandarlo todo. */
  serie?: number
}

export function leerConexion(): Conexion | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_CONEXION) ?? 'null') as Partial<Conexion> | null
    if (!v || typeof v.codigo !== 'string' || !codigoValido(v.codigo)) return null
    return {
      codigo: v.codigo,
      cursor: Number.isSafeInteger(v.cursor) && v.cursor! >= 0 ? v.cursor! : 0,
      ultima: typeof v.ultima === 'number' ? v.ultima : undefined,
      serie: typeof v.serie === 'number' ? v.serie : undefined,
    }
  } catch {
    return null
  }
}

/** Si hay que anotar los cambios para mandarlos. Se mira en cada escritura: va rápido. */
export function conectada(): boolean {
  try {
    return localStorage.getItem(CLAVE_CONEXION) != null
  } catch {
    return false
  }
}

function avisar() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('conexion-changed'))
}

export function guardarConexion(c: Conexion) {
  localStorage.setItem(CLAVE_CONEXION, JSON.stringify(c))
  avisar()
}

export function actualizarConexion(patch: Partial<Omit<Conexion, 'codigo'>>) {
  const c = leerConexion()
  if (c) guardarConexion({ ...c, ...patch })
}

export function quitarConexion() {
  localStorage.removeItem(CLAVE_CONEXION)
  avisar()
}
