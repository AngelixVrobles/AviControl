import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Gasto, type Lote } from '../db/schema'
import { fecha as fechaCorta, money, num, plural } from '../lib/format'
import { categoriaLabel } from '../lib/labels'
import { useHoy, useLotes, useSettings } from '../lib/hooks'
import { getSettings, saveSettings } from '../lib/settings'
import {
  cicloAnterior,
  DIAS_PARA_PROPONER,
  gastosDelArranque,
  gastosDelMes,
  mesAnterior,
  mesDe,
  omitidosVigentes,
  type GastoPropuesto,
} from '../lib/repetidos'
import { Banda, Button, Seccion } from './ui'
import { toast } from './confirm'
import { useEnvio } from './useEnvio'

// Al empezar un ciclo, lo que se gastó al empezar el anterior: la cama, el gas,
// el transporte de los pollitos. Se anotan con un toque, cada uno corregible.
export function GastosDelArranque({ lote, gastos, dia }: { lote: Lote; gastos: Gasto[]; dia: number }) {
  const hoy = useHoy()
  const lotes = useLotes()
  const anterior = lotes ? cicloAnterior(lote, lotes) : undefined
  const delAnterior = useLiveQuery(
    async (): Promise<Gasto[]> => (anterior ? db.gastos.where('loteId').equals(anterior.id).toArray() : []),
    [anterior?.id],
  )
  if (lote.estado !== 'activo' || lote.gastosDelArranqueVistos || dia > DIAS_PARA_PROPONER) return null
  if (!anterior || !delAnterior) return null
  const propuestos = gastosDelArranque(lote, anterior, delAnterior, gastos, hoy)
  if (!propuestos.length) return null

  const visto = () => db.lotes.update(lote.id, { gastosDelArranqueVistos: true })
  return (
    <section aria-label="Gastos de siempre">
      <Seccion
        className="mb-3 mt-8"
        etiqueta="Gastos de siempre"
        nota={`Al empezar ${anterior.nombre} anotaste ${propuestos.length === 1 ? 'este gasto' : 'estos gastos'}. Marca los de este ciclo y corrige lo que cambió.`}
      />
      <Propuesta
        key={firma(propuestos)}
        propuestos={propuestos}
        detalle={(p) => fechaCorta(p.fecha)}
        textoNo="No, gracias"
        onAnotar={visto}
        onNo={visto}
      />
    </section>
  )
}

// En Inicio, los fijos de cada mes que este mes todavía no se anotan: la luz,
// el agua, el alquiler. Lo que se dice que no, ese mes no vuelve.
export function GastosDelMes() {
  const hoy = useHoy()
  const { gastosOmitidos } = useSettings()
  const lotes = useLotes()
  const desde = `${mesAnterior(mesAnterior(mesDe(hoy)))}-01`
  const gastos = useLiveQuery(() => db.gastos.where('fecha').aboveOrEqual(desde).toArray(), [desde])
  if (!lotes || !gastos) return null
  const propuestos = gastosDelMes(gastos, lotes, hoy, gastosOmitidos)
  if (!propuestos.length) return null

  const activos = lotes.filter((l) => l.estado === 'activo')
  const nombre = (id: number) => lotes.find((l) => l.id === id)?.nombre
  // Los que se dejaron sin marcar tampoco vuelven este mes: se dijo que no.
  const omitir = (dejados: GastoPropuesto[]) => {
    if (!dejados.length) return
    const ya = omitidosVigentes(getSettings().gastosOmitidos, hoy)
    saveSettings({ gastosOmitidos: [...ya, ...dejados.map((p) => `${p.clave}@${mesDe(hoy)}`)] })
  }
  return (
    <section className="mt-7" aria-label="Gastos del mes">
      <Seccion
        className="mb-3"
        etiqueta="Gastos del mes"
        nota="Los pagas cada mes y este mes todavía no están anotados. Corrige el monto si cambió."
      />
      <Propuesta
        key={firma(propuestos)}
        propuestos={propuestos}
        detalle={(p) => {
          const dia = propuestos.find((x) => x.clave === p.clave)?.dia
          return `${dia ? `El ${num(dia)} de cada mes` : 'Cada mes'}${activos.length > 1 ? ` · ${nombre(p.loteId) ?? ''}` : ''}`
        }}
        textoNo="Este mes no"
        onAnotar={(_, dejados) => omitir(dejados)}
        onNo={(todos) => omitir(todos)}
      />
    </section>
  )
}

const firma = (ps: GastoPropuesto[]) => ps.map((p) => `${p.clave}|${p.fecha}|${p.monto}|${p.loteId}`).join(';')

// La lista que se confirma: cada gasto marcado, con su monto para corregir.
function Propuesta({
  propuestos,
  detalle,
  textoNo,
  onAnotar,
  onNo,
}: {
  propuestos: GastoPropuesto[]
  detalle: (p: GastoPropuesto) => string
  textoNo: string
  onAnotar: (anotados: GastoPropuesto[], dejados: GastoPropuesto[]) => unknown
  onNo: (todos: GastoPropuesto[]) => unknown
}) {
  const { ocupado, enviar } = useEnvio(true)
  const [marcados, setMarcados] = useState(() => propuestos.map(() => true))
  const [montos, setMontos] = useState(() => propuestos.map((p) => String(p.monto)))
  const elegidos = propuestos.flatMap((p, i) => (marcados[i] ? [{ ...p, monto: Number(montos[i]) || 0 }] : []))
  const sinMonto = elegidos.some((p) => !(p.monto > 0))
  const total = elegidos.reduce((a, p) => a + p.monto, 0)

  async function anotar() {
    const dejados = propuestos.filter((_, i) => !marcados[i])
    await db.gastos.bulkAdd(
      elegidos.map((p) => ({
        loteId: p.loteId,
        categoria: p.categoria,
        descripcion: p.descripcion,
        monto: p.monto,
        fecha: p.fecha,
        creado: Date.now(),
      })),
    )
    await onAnotar(elegidos, dejados)
    toast(`${elegidos.length === 1 ? 'Se anotó 1 gasto' : `Se anotaron ${num(elegidos.length)} gastos`} · ${money(total)}`)
  }

  return (
    <Banda className="divide-y divide-line">
      {propuestos.map((p, i) => {
        const nombre = p.descripcion ?? categoriaLabel(p.categoria)
        // La casilla se marca tocando el nombre; el monto va aparte, para que la
        // casilla se llame como el gasto y no lleve el número dentro.
        return (
          // El renglón entero, menos el monto, marca la casilla: sin bordes muertos arriba y abajo.
          <div key={i} className="flex items-center gap-3 px-5 text-sm">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch py-3">
              <input
                type="checkbox"
                checked={marcados[i]}
                onChange={(e) => setMarcados((m) => m.map((v, j) => (j === i ? e.target.checked : v)))}
                className="h-5 w-5 shrink-0 accent-forest-600"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{nombre}</span>
                <span className="block truncate text-xs text-ink-faint tnum">
                  {p.descripcion ? `${categoriaLabel(p.categoria)} · ` : ''}
                  {detalle(p)}
                </span>
              </span>
            </label>
            <input
              type="number"
              name="monto"
              inputMode="decimal"
              autoComplete="off"
              value={montos[i]}
              disabled={!marcados[i]}
              onChange={(e) => setMontos((m) => m.map((v, j) => (j === i ? e.target.value : v)))}
              aria-label={`Monto de ${nombre}`}
              className="h-11 w-28 shrink-0 rounded-xl border border-borde bg-paper-raised px-3 text-right text-base font-semibold text-ink tnum outline-none transition focus:border-forest-600 focus:ring-2 focus:ring-forest-200 disabled:opacity-40"
            />
          </div>
        )
      })}
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        {/* Lo que se anota se ve en las casillas marcadas; el botón dice cuánto es. */}
        {/* En la computadora no se estira a lo ancho de la columna. */}
        <Button
          className="grow whitespace-nowrap lg:grow-0"
          disabled={!elegidos.length || sinMonto || ocupado}
          onClick={enviar(anotar)}
        >
          {elegidos.length ? `Anotar · ${money(total)}` : 'Anotar'}
        </Button>
        <Button variant="ghost" disabled={ocupado} onClick={enviar(async () => onNo(propuestos))}>
          {textoNo}
        </Button>
      </div>
      {sinMonto && (
        <p className="px-5 pb-3 text-xs font-medium text-clay-text" role="alert">
          Falta el monto de {plural(elegidos.filter((p) => !(p.monto > 0)).length, 'un gasto', 'algunos gastos')}.
        </p>
      )}
    </Banda>
  )
}
