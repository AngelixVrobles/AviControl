import { ejecutarTarea } from './_tareas.js'

// El aviso de la tarde: si falta anotar el día. Lo llama Vercel cada día a las
// 6 de la tarde de aquí (vercel.json).

export function GET(request: Request): Promise<Response> {
  return ejecutarTarea(request, 'tarde')
}
