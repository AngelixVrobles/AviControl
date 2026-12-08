import { ejecutarTarea } from './_tareas.js'

// El aviso de la mañana: lo que toca hoy en la granja. Lo llama Vercel cada día
// a las 7 de la mañana de aquí (vercel.json).

export function GET(request: Request): Promise<Response> {
  return ejecutarTarea(request, 'manana')
}
