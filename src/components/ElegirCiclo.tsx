import { clsx } from 'clsx'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sheet } from './ui'
import type { QueAnotar } from './Anotar'
import { db, type Lote } from '../db/schema'
import { diasEntre } from '../lib/format'
import { nombreGalpon } from '../lib/galpones'
import { useHoy, useSettings } from '../lib/hooks'

const PREGUNTA: Record<QueAnotar, string> = {
  registro: '¿En cuál ciclo anotas?',
  pesaje: '¿En cuál ciclo pesas?',
  gasto: '¿De cuál ciclo es el gasto?',
  ingreso: '¿De cuál ciclo es la venta?',
}

export function ElegirCiclo({
  open,
  que,
  lotes,
  onClose,
  onElegir,
}: {
  open: boolean
  que: QueAnotar
  lotes: Lote[]
  onClose: () => void
  onElegir: (id: number) => void
}) {
  const hoy = useHoy()
  const settings = useSettings()
  // Cuáles ya tienen el día de hoy: el que falta es casi siempre el que se busca.
  const anotados = useLiveQuery(
    async () =>
      open && que === 'registro'
        ? new Set(
            (await db.registros.where('fecha').equals(hoy).toArray()).filter((r) => !r.soloPeso).map((r) => r.loteId),
          )
        : new Set<number>(),
    [open, hoy, que],
  )
  return (
    <Sheet open={open} onClose={onClose} title={PREGUNTA[que]}>
      <div className="space-y-2">
        {lotes.map((l) => {
          const listo = anotados?.has(l.id)
          const galpon = nombreGalpon(l, settings)
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => onElegir(l.id)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl2 border border-line bg-paper-raised p-4 text-left transition hover:border-borde active:scale-[0.98]"
            >
              <div className="min-w-0">
                <div className="truncate font-display text-base font-semibold">{l.nombre}</div>
                <div className="truncate text-sm text-ink-soft tnum">
                  Día {diasEntre(l.fechaInicio, hoy)}
                  {galpon ? ` · ${galpon}` : ''}
                </div>
              </div>
              {que === 'registro' && (
                <span className={clsx('shrink-0 text-sm font-medium', listo ? 'text-forest-600' : 'text-amber-text')}>
                  {listo ? 'Hoy ya está' : 'Falta hoy'}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}
