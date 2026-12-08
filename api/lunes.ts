import { ejecutarTarea } from './_tareas.js'

// Lo del lunes: la revisión de la semana y la copia al correo. Lo llama Vercel
// los lunes a las 7 de la mañana de aquí (vercel.json).

export function GET(request: Request): Promise<Response> {
  return ejecutarTarea(request, 'lunes')
}
