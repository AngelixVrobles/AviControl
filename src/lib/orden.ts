// Por fecha y, el mismo día, en el orden en que se anotaron. Los números de
// las filas salen al azar (ver db/cambios.ts): ya no dicen cuál se anotó
// primero.
type ConFecha = { fecha: string; creado?: number }

export const porFecha = (a: ConFecha, b: ConFecha) =>
  a.fecha.localeCompare(b.fecha) || (a.creado ?? 0) - (b.creado ?? 0)

export const porFechaDesc = (a: ConFecha, b: ConFecha) => porFecha(b, a)
