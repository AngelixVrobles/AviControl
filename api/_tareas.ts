import { sincronizar, type Consulta } from './sync.js'
import {
  agendas,
  asegurarTablas,
  conectar,
  diasEntre,
  esLunes,
  fechaEnPalabras,
  hoyEn,
  json,
  primeraVez,
  type Agenda,
  type RevisionPendiente,
} from './_servidor.js'
import { avisarGranja, clavesVapid, mandadorWebPush, type Mandador } from './_push.js'
import {
  armarRespaldo,
  carteroGmail,
  revisorClaude,
  type Cartero,
  type ResultadoRevision,
  type Respaldo,
  type Revisor,
} from './_semana.js'

// Las tareas de cada día, que Vercel corre solo (vercel.json): el aviso de la
// mañana, el de la tarde y lo del lunes. Cada una se hace una vez por día y
// granja aunque la llamen dos veces.

export interface Informe {
  granjas: number
  avisos: number
  correos: number
  revisiones: number
}

const informe = (): Informe => ({ granjas: 0, avisos: 0, correos: 0, revisiones: 0 })

/** Sin abrir la app en dos semanas, la granja ya no se avisa: lo que hay es viejo. */
const DIAS_VIGENCIA = 14

// ---------------------------------------------------------------------------
// La mañana: lo que toca hoy

export async function tareaManana(q: Consulta, ahora: Date, mandar: Mandador): Promise<Informe> {
  const r = informe()
  for (const { granja, agenda } of await agendas(q, true)) {
    const hoy = hoyEn(agenda.zona, ahora)
    if (diasEntre(agenda.hoy, hoy) > DIAS_VIGENCIA) continue
    const lineas = agenda.eventos.flatMap((e) => (e.avisos?.[hoy] ? [e.avisos[hoy]] : []))
    if (!lineas.length || !(await primeraVez(q, granja, `manana:${hoy}`))) continue
    r.granjas++
    // En la pantalla bloqueada caben unas cuatro líneas.
    const cuerpo = (lineas.length > 4 ? [...lineas.slice(0, 3), `Y ${lineas.length - 3} cosas más en la app.`] : lineas).join('\n')
    r.avisos += await avisarGranja(q, granja, { titulo: 'Hoy en la granja', cuerpo, url: '/', etiqueta: 'manana' }, mandar)
  }
  return r
}

// ---------------------------------------------------------------------------
// La tarde: si falta anotar el día

export async function tareaTarde(q: Consulta, ahora: Date, mandar: Mandador): Promise<Informe> {
  const r = informe()
  for (const { granja, agenda } of await agendas(q, true)) {
    const hoy = hoyEn(agenda.zona, ahora)
    if (diasEntre(agenda.hoy, hoy) > DIAS_VIGENCIA) continue
    // El día que llegan los pollitos no hay día que anotar.
    const ciclos = agenda.ciclos.filter((c) => diasEntre(c.fechaInicio, hoy) >= 1)
    if (!ciclos.length) continue
    const anotados = await q(
      `SELECT DISTINCT datos->>'loteId' AS lote FROM filas
       WHERE granja = $1 AND tabla = 'registros' AND datos IS NOT NULL
         AND datos->>'fecha' = $2 AND COALESCE(datos->>'soloPeso', 'false') <> 'true'`,
      [granja, hoy],
    )
    const ya = new Set(anotados.map((f) => String(f.lote)))
    const faltan = ciclos.filter((c) => !ya.has(String(c.id)))
    if (!faltan.length || !(await primeraVez(q, granja, `tarde:${hoy}`))) continue
    r.granjas++
    const uno = faltan.length === 1 ? faltan[0] : undefined
    const cuerpo = uno
      ? `Falta anotar el día ${diasEntre(uno.fechaInicio, hoy)}${agenda.ciclos.length > 1 ? ` de «${uno.nombre}»` : ''}: las muertes, el alimento y el agua.`
      : `Falta anotar el día de hoy en ${faltan.map((c) => `«${c.nombre}»`).join(' y ')}.`
    r.avisos += await avisarGranja(
      q,
      granja,
      { titulo: 'Falta anotar el día', cuerpo, url: uno ? `/lotes/${uno.id}?reg=1` : '/', etiqueta: 'tarde' },
      mandar,
    )
  }
  return r
}

// ---------------------------------------------------------------------------
// El lunes: la revisión de la semana y la copia al correo

export interface DelLunes {
  mandar?: Mandador
  cartero?: Cartero
  revisor?: Revisor
}

type Revisado = RevisionPendiente & ResultadoRevision

const ETIQUETA = { bien: 'Va bien', ojo: 'Ojo', hacer: 'Para hacer' } as const

const escaparHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'granja'

function horaEn(zona: string, ahora: Date): string {
  try {
    return new Intl.DateTimeFormat('es-DO', { timeZone: zona, hour: 'numeric', minute: '2-digit' }).format(ahora)
  } catch {
    return ''
  }
}

function cuantoHay(c: Respaldo['cuenta']): string {
  const partes = (
    [
      [c.lotes, 'ciclo', 'ciclos'],
      [c.registros, 'día anotado', 'días anotados'],
      [c.gastos, 'gasto', 'gastos'],
      [c.ingresos, 'venta', 'ventas'],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, uno, varios]) => `${n.toLocaleString('en-US')} ${n === 1 ? uno : varios}`)
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : (partes[0] ?? 'nada anotado todavía')
}

/** El correo del lunes: la copia adjunta y, si se hizo, la revisión. */
export function correoDelLunes(agenda: Agenda, hoy: string, ahora: Date, respaldo: Respaldo, revisados: Revisado[]) {
  const hora = horaEn(agenda.zona, ahora)
  const p1 = `Va adjunta la copia completa de ${agenda.granja}: ${cuantoHay(respaldo.cuenta)}, como estaba el ${fechaEnPalabras(hoy)}${hora ? ` a las ${hora}` : ''}.`
  const p2 = 'Si algún día hace falta, en AviControl entra a Ajustes, toca «Restaurar» y elige este archivo.'
  const lineas = [p1, '', p2]
  const html = [`<p>${escaparHtml(p1)}</p>`, `<p>${escaparHtml(p2)}</p>`]
  if (revisados.length) {
    lineas.push('', 'LA REVISIÓN DE LA SEMANA')
    html.push('<h2 style="font-size:18px;margin:28px 0 4px">La revisión de la semana</h2>')
    for (const r of revisados) {
      const cabeza = `«${r.nombre}», día ${r.dia}`
      lineas.push('', cabeza, r.titular, ...r.puntos.map((p) => `- ${ETIQUETA[p.tipo]}: ${p.texto}`))
      html.push(
        `<p style="margin:16px 0 4px;color:#57534e;font-size:13px">${escaparHtml(cabeza)}</p>`,
        `<p style="margin:0 0 8px;font-size:17px;font-weight:600">${escaparHtml(r.titular)}</p>`,
        `<ul style="margin:0;padding-left:20px">${r.puntos
          .map((p) => `<li style="margin:4px 0"><strong>${ETIQUETA[p.tipo]}:</strong> ${escaparHtml(p.texto)}</li>`)
          .join('')}</ul>`,
      )
    }
    const nota =
      'La hizo Claude con los números anotados. Puede equivocarse: compárala con lo que ves en el galpón. Para medicinas, el veterinario.'
    lineas.push('', nota)
    html.push(`<p style="margin-top:20px;color:#78716c;font-size:13px">${escaparHtml(nota)}</p>`)
  }
  return {
    asunto: `Copia de ${agenda.granja}, ${fechaEnPalabras(hoy)}`,
    texto: lineas.join('\n'),
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1917;max-width:560px">${html.join('')}</div>`,
  }
}

export async function tareaLunes(q: Consulta, ahora: Date, d: DelLunes): Promise<Informe> {
  const r = informe()
  for (const { granja, agenda } of await agendas(q)) {
    const hoy = hoyEn(agenda.zona, ahora)
    if (!esLunes(hoy)) continue
    // La revisión, con lo de la última semana; la copia, siempre que haya a dónde mandarla.
    const revisar = !!d.revisor && !!agenda.esquemaRevision && agenda.revisiones.length > 0 && diasEntre(agenda.hoy, hoy) <= 7
    const copiar = !!d.cartero && !!agenda.correo
    if ((!revisar && !copiar) || !(await primeraVez(q, granja, `lunes:${hoy}`))) continue
    r.granjas++

    const revisados: Revisado[] = []
    if (revisar) {
      const hechas = await Promise.all(
        agenda.revisiones.map(async (p) => {
          try {
            const res = await d.revisor!(p, agenda.esquemaRevision!)
            return res ? { ...p, ...res } : undefined
          } catch (e) {
            console.error('revisión', (e as Error).message)
            return undefined
          }
        }),
      )
      revisados.push(...hechas.filter((x): x is Revisado => !!x))
      r.revisiones += revisados.length
      // Vuelven a la app como una fila más: el ciclo la muestra en su tarjeta.
      if (revisados.length)
        await sincronizar(
          q,
          granja,
          0,
          revisados.map((x) => ({
            tabla: 'revisiones',
            id: String(x.loteId),
            datos: { titular: x.titular, puntos: x.puntos, creado: ahora.getTime(), dia: x.dia, semanal: true },
          })),
          1,
        )
    }

    if (copiar) {
      try {
        const respaldo = await armarRespaldo(q, granja, ahora)
        await d.cartero!({
          para: agenda.correo!,
          ...correoDelLunes(agenda, hoy, ahora, respaldo, revisados),
          adjunto: { nombre: `avicontrol-${slug(agenda.granja)}-${hoy}.json`, contenido: respaldo.json },
        })
        r.correos++
      } catch (e) {
        console.error('correo', (e as Error).message)
      }
    }

    if (revisados.length && d.mandar) {
      const cuerpo = revisados.map((x) => (agenda.revisiones.length > 1 ? `«${x.nombre}»: ${x.titular}` : x.titular)).join('\n')
      r.avisos += await avisarGranja(
        q,
        granja,
        {
          titulo: 'La revisión de la semana',
          cuerpo,
          url: revisados.length === 1 ? `/lotes/${revisados[0].loteId}` : '/',
          etiqueta: 'semana',
        },
        d.mandar,
      )
    }
  }
  // Lo hecho hace meses ya no hace falta recordarlo.
  await q(`DELETE FROM hechos WHERE creado < now() - interval '120 days'`, [])
  return r
}

// ---------------------------------------------------------------------------
// La llamada de Vercel

export type Tarea = 'manana' | 'tarde' | 'lunes'

/**
 * Las horas en que Vercel las llama (UTC, en vercel.json), con una de margen:
 * sin CRON_SECRET, una llamada de otro fuera de hora no adelanta los avisos.
 */
const HORAS: Record<Tarea, number[]> = { manana: [11, 12], tarde: [22, 23], lunes: [11, 12] }

export function enHora(tarea: Tarea, ahora: Date): boolean {
  if (tarea === 'lunes' && ahora.getUTCDay() !== 1) return false
  return HORAS[tarea].includes(ahora.getUTCHours())
}

export async function ejecutarTarea(request: Request, tarea: Tarea): Promise<Response> {
  const secreto = process.env.CRON_SECRET
  if (secreto && request.headers.get('authorization') !== `Bearer ${secreto}`) return json({ error: 'codigo' }, 401)
  const ahora = new Date()
  if (!secreto && !enHora(tarea, ahora)) return json({ hecho: false, motivo: 'fuera_de_hora' })
  const q = conectar()
  if (!q) return json({ error: 'sin_base' }, 503)
  try {
    await asegurarTablas(q)
    const origen = new URL(request.url).origin
    const mandar = mandadorWebPush(await clavesVapid(q), origen)
    let r: Informe
    if (tarea === 'manana') r = await tareaManana(q, ahora, mandar)
    else if (tarea === 'tarde') r = await tareaTarde(q, ahora, mandar)
    else {
      const usuario = process.env.GMAIL_USER
      const clave = process.env.GMAIL_APP_PASSWORD
      const api = process.env.ANTHROPIC_API_KEY
      r = await tareaLunes(q, ahora, {
        mandar,
        cartero: usuario && clave ? carteroGmail(usuario, clave) : undefined,
        revisor: api ? revisorClaude(api, process.env.ANTHROPIC_MODEL || undefined) : undefined,
      })
    }
    console.log(tarea, JSON.stringify(r))
    return json({ hecho: true, ...r })
  } catch (e) {
    console.error(tarea, e)
    return json({ error: 'servidor' }, 500)
  }
}
