import { db } from './schema'
import { armarAgenda, type Agenda, type CicloDeAgenda } from '../lib/agenda'
import { computeAlertas } from '../lib/alerts'
import { computeMetrics } from '../lib/metrics'
import { proyectarVenta } from '../lib/proyeccion'
import { pesoObjetivoDe } from '../lib/lote'
import { modoVenta } from '../lib/venta'
import { getSettings } from '../lib/settings'
import { hoyISO } from '../lib/format'
import { porFecha } from '../lib/orden'
import { leerPerfilGranja, ultimosCerrados } from '../lib/hooks'
import { ESQUEMA_REVISION, instruccionesRevision, resumenParaRevision } from '../lib/revision'

// La agenda de la granja con lo que hay anotado aquí, con las mismas cuentas
// que se ven en Inicio y en cada ciclo. La sube la sincronización.

/** La zona del teléfono: el servidor la usa para saber qué día es en la granja. */
function zona(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Santo_Domingo'
  } catch {
    return 'America/Santo_Domingo'
  }
}

export async function agendaDeLaGranja(): Promise<Agenda> {
  const settings = getSettings()
  const hoy = hoyISO()
  const [lotes, ingresos] = await Promise.all([db.lotes.toArray(), db.ingresos.toArray()])
  ingresos.sort(porFecha)
  const activos = lotes.filter((l) => l.estado === 'activo' && !l.compartido)
  const revisar = !!settings.revisionSemanal
  const perfil = activos.length ? await leerPerfilGranja() : undefined
  const cerrados = revisar && activos.length ? await ultimosCerrados() : []
  const modo = modoVenta(settings)

  const ciclos: CicloDeAgenda[] = []
  for (const lote of activos) {
    const [registros, gastos, pesajes, aplicaciones] = await Promise.all([
      db.registros.where('loteId').equals(lote.id).toArray(),
      db.gastos.where('loteId').equals(lote.id).toArray(),
      db.pesajes.where('loteId').equals(lote.id).toArray(),
      db.aplicaciones.where('loteId').equals(lote.id).toArray(),
    ])
    for (const filas of [registros, gastos, pesajes, aplicaciones]) filas.sort(porFecha)
    const suyos = ingresos.filter((i) => i.loteId === lote.id)
    const metrics = computeMetrics(lote, registros, gastos, suyos, { pesajes, perfil })
    const proyeccion = proyectarVenta(lote, registros, gastos, metrics, pesoObjetivoDe(lote), modo)
    const alertas = computeAlertas(lote, registros, gastos, metrics, {
      plan: settings.planSanitario,
      aplicaciones,
      ingresos: suyos,
      settings,
    })
    // Lo que se le pregunta a Claude el lunes: el mismo texto que la revisión
    // que se pide en el ciclo.
    const instrucciones = revisar
      ? instruccionesRevision(
          resumenParaRevision({
            lote,
            registros,
            gastos,
            ingresos: suyos,
            pesajes,
            aplicaciones,
            metrics,
            alertas,
            proyeccion,
            cerrados,
            hoy,
          }),
          true,
        )
      : undefined
    ciclos.push({ lote, registros, gastos, pesajes, aplicaciones, metrics, proyeccion, alertas, instrucciones })
  }

  return armarAgenda({
    hoy,
    zona: zona(),
    granja: settings.granja,
    plan: settings.planSanitario,
    ciclos,
    ingresos,
    lotes,
    correo: settings.correoCopia?.trim() || undefined,
    revisar,
    esquemaRevision: ESQUEMA_REVISION,
  })
}
