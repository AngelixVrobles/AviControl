import { useState } from 'react'
import { clsx } from 'clsx'
import { nombreModelo, useClaveApi } from '../lib/claveApi'
import { ultimosCerrados } from '../lib/hooks'
import { haceRato, hoyISO, num } from '../lib/format'
import type { CicloParaRevisar, PuntoRevision, Revision } from '../lib/revision'
import { cancelarRevision, olvidarError, pedirRevision, useRevision } from './useRevision'
import { useSegundos } from './useFacturas'
import { IconAlerta, IconCheck, IconChevron, IconChispas } from './icons'
import { Button, Sheet } from './ui'

type Ciclo = Omit<CicloParaRevisar, 'hoy' | 'cerrados'>

// Cada punto con su ícono y su nombre a la vista, como en el correo del lunes:
// el color solo no dice qué es.
const TIPO: Record<PuntoRevision['tipo'], { etiqueta: string; Icono: typeof IconCheck; clase: string; texto: string }> = {
  bien: { etiqueta: 'Va bien', Icono: IconCheck, clase: 'bg-forest-50 text-forest-700', texto: 'text-forest-700' },
  ojo: { etiqueta: 'Ojo', Icono: IconAlerta, clase: 'bg-amber-tint text-amber-text', texto: 'text-amber-text' },
  hacer: { etiqueta: 'Para hacer', Icono: IconChevron, clase: 'bg-forest-600 text-paper-raised', texto: 'text-ink' },
}

/** «Del día 23, hace 2 h»; de un ciclo cerrado, solo cuándo. */
const cuando = (r: Revision, activo: boolean) =>
  activo ? `Del día ${num(r.dia)}, ${haceRato(r.creado)}` : `Hecha ${haceRato(r.creado)}`

/** El espacio entre un número y su unidad: «34 °C», «290 lb». */
const ANTES_DE_UNIDAD = /(\d) (?=(°C|°F|%|lb|qq|kg|L)(?![\p{L}\d]))/gu

/** «34 °C», «290 lb»: el número no se queda solo al final del renglón. */
const sinPartir = (t: string) => t.replace(ANTES_DE_UNIDAD, '$1\u00a0')

// En la pestaña Hoy del ciclo: Claude mira los números y dice en palabras qué
// cambió y qué haría. Se pide con la clave de la API, la misma de las facturas;
// la última queda guardada y se ve aunque ya no haya clave.
export function RevisionDelCiclo({ ciclo }: { ciclo: Ciclo }) {
  const { lote, metrics } = ciclo
  const { hay } = useClaveApi()
  const { revision, desde, error } = useRevision(lote.id)
  const segundos = useSegundos(desde)
  const [abierta, setAbierta] = useState(false)
  const activo = lote.estado === 'activo'
  const pidiendo = desde != null
  // Con dos o tres días anotados todavía no hay de qué hablar.
  const conDatos = !activo || ciclo.registros.length >= 3
  if (!revision && !pidiendo && !error && !(hay && conDatos)) return null

  function revisar() {
    void pedirRevision(lote.id, async () => ({
      ...ciclo,
      hoy: hoyISO(),
      // Se compara con las polladas de la granja; un ciclo del socio, con nada.
      cerrados: lote.compartido ? [] : await ultimosCerrados(lote.id),
    }))
  }

  function cerrar() {
    setAbierta(false)
    olvidarError(lote.id)
  }

  return (
    <div className="mt-5">
      <button
        type="button"
        onClick={() => {
          if (!revision && !pidiendo) revisar()
          setAbierta(true)
        }}
        className="flex w-full items-start gap-3 rounded-xl2 border border-line bg-paper-raised p-4 text-left transition hover:border-borde active:scale-[0.99]"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-forest-50 text-forest-700">
          {/* Lo que late es la caja, no el dibujo: así lo mueve la tarjeta gráfica. */}
          <span className={pidiendo ? 'motion-safe:animate-pulse' : undefined}>
            <IconChispas width={20} height={20} aria-hidden />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          {pidiendo ? (
            <>
              <span className="block text-xs text-ink-faint">Revisión con IA</span>
              <span className="block font-display text-lg font-semibold leading-tight">
                Revisando el ciclo… <span className="tnum">{segundos}&nbsp;s</span>
              </span>
            </>
          ) : revision ? (
            <>
              <span className="block text-xs text-ink-faint">
                {revision.semanal ? 'Revisión de la semana' : 'Revisión con IA'}
                {activo ? ` · del día ${num(revision.dia)}` : ''}
              </span>
              <span className="mt-0.5 block text-pretty font-display text-lg font-semibold leading-snug">
                {sinPartir(revision.titular)}
              </span>
              <span className="mt-1.5 block text-sm font-semibold text-forest-600">
                Ver la revisión <span aria-hidden>→</span>
              </span>
            </>
          ) : (
            <>
              <span className="block font-display text-lg font-semibold leading-tight">Revisar el ciclo con IA</span>
              <span className="mt-0.5 block text-sm leading-relaxed text-ink-soft">
                Claude mira los números y te dice qué cambió y qué haría.
              </span>
              {/* Como «Ver la revisión»: que se vea que la tarjeta se toca. */}
              <span className="mt-1.5 block text-sm font-semibold text-forest-600">
                Revisar ahora <span aria-hidden>→</span>
              </span>
            </>
          )}
        </span>
      </button>
      {error && !abierta && (
        <p role="alert" className="mt-2 text-sm leading-relaxed text-clay-text">
          {error}
          {hay && (
            <>
              {' '}
              <button type="button" onClick={revisar} className="font-semibold underline underline-offset-2">
                Intentar otra vez
              </button>
            </>
          )}
        </p>
      )}

      <Sheet open={abierta} onClose={cerrar} title="Revisión del ciclo">
        {pidiendo ? (
          <Revisando
            segundos={segundos}
            dias={metrics.dias}
            onCancelar={() => {
              cancelarRevision(lote.id)
              // Con una anterior, se queda viendo esa.
              if (!revision) setAbierta(false)
            }}
          />
        ) : error ? (
          <div className="space-y-4">
            <p
              role="alert"
              className="rounded-xl border-l-4 border-clay bg-clay-tint px-4 py-3 text-sm font-medium leading-relaxed text-clay-text"
            >
              {error}
            </p>
            {hay && (
              <Button block onClick={revisar}>
                Intentar otra vez
              </Button>
            )}
            {revision && (
              <Button block variant="ghost" onClick={() => olvidarError(lote.id)}>
                Ver la revisión anterior
              </Button>
            )}
          </div>
        ) : revision ? (
          <VerRevision r={revision} activo={activo} diaHoy={metrics.dias} hay={hay} onOtra={revisar} />
        ) : (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-ink-soft">
              Claude mira las muertes, el alimento, el agua, el calor, el peso y el dinero del ciclo, y te dice en
              palabras qué cambió y qué haría.
            </p>
            {hay && (
              <Button block onClick={revisar}>
                Revisar el ciclo
              </Button>
            )}
          </div>
        )}
      </Sheet>
    </div>
  )
}

function Revisando({ segundos, dias, onCancelar }: { segundos: number; dias: number; onCancelar: () => void }) {
  const { modelo } = useClaveApi()
  return (
    <div className="space-y-5 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-forest-50 text-forest-700">
        <span className="motion-safe:animate-pulse">
          <IconChispas width={30} height={30} aria-hidden />
        </span>
      </div>
      {/* Los segundos no van en una región que se anuncia: el lector los diría cada segundo. */}
      <div>
        <div className="font-display text-2xl font-semibold tnum">{segundos}&nbsp;s</div>
        <div className="mt-0.5 text-xs text-ink-faint">Con {nombreModelo(modelo)}</div>
      </div>
      <p role="status" className="text-sm leading-relaxed text-ink-soft">
        {segundos < 60
          ? `Revisando los ${num(dias)} días del ciclo: las muertes, el alimento, el agua, el calor, el peso y el dinero.`
          : 'Está tardando más de lo normal: con poca señal puede tardar hasta dos minutos.'}
      </p>
      <p className="text-xs leading-relaxed text-ink-faint">
        Puedes cerrar esta hoja: la revisión sigue y queda guardada en el ciclo.
      </p>
      <Button block variant="ghost" onClick={onCancelar}>
        Cancelar la revisión
      </Button>
    </div>
  )
}

function VerRevision({
  r,
  activo,
  diaHoy,
  hay,
  onOtra,
}: {
  r: Revision
  activo: boolean
  diaHoy: number
  hay: boolean
  onOtra: () => void
}) {
  // De días atrás, pedir otra vale la pena; de hoy mismo, casi nunca.
  const vieja = activo && diaHoy > r.dia
  return (
    <div>
      <p className="text-xs text-ink-faint">{cuando(r, activo)}</p>
      <p className="mt-1 text-pretty font-display text-xl font-semibold leading-snug">{sinPartir(r.titular)}</p>
      {r.puntos.length > 0 && (
        <ul className="mt-4 space-y-3.5">
          {r.puntos.map((p, i) => {
            const t = TIPO[p.tipo]
            return (
              <li key={i} className="flex items-start gap-3">
                <span className={clsx('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full', t.clase)}>
                  <t.Icono width={16} height={16} aria-hidden />
                </span>
                <p className="min-w-0 flex-1 leading-relaxed">
                  <span className={clsx('font-semibold', t.texto)}>{t.etiqueta}: </span>
                  {sinPartir(p.texto)}
                </p>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-5 text-xs leading-relaxed text-ink-faint">
        La hizo Claude con los números anotados {activo ? `hasta el día ${num(r.dia)}` : 'en el ciclo'}. Puede
        equivocarse: compárala con lo que ves en el galpón. Para medicinas, el veterinario.
      </p>
      {hay ? (
        <Button block variant={vieja ? 'soft' : 'ghost'} className="mt-4" onClick={onOtra}>
          {vieja ? 'Revisar con los días nuevos' : 'Revisar otra vez'}
        </Button>
      ) : (
        <p className="mt-4 text-xs leading-relaxed text-ink-faint">
          Para pedir otra, pon tu clave de la API de Claude en Ajustes.
        </p>
      )}
    </div>
  )
}
