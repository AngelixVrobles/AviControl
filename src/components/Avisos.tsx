import { clsx } from 'clsx'
import { useEffect, useState } from 'react'
import {
  FalloAvisos,
  MENSAJE_AVISOS,
  activarAvisos,
  enlaceCalendario,
  enlaceWebcal,
  estadoAvisos,
  leerServidor,
  quitarAvisos,
  soporteAvisos,
  type DelServidor,
} from '../lib/avisos'
import { esIos } from '../lib/archivo'
import { esteAparato } from '../lib/aparato'
import { saveSettings } from '../lib/settings'
import { useSettings } from '../lib/hooks'
import { Banda, Button, Field, Input, Segmentado, Seccion, Sheet } from './ui'
import { toast } from './confirm'
import { useConexion } from './useSincronia'
import { IconCalendario, IconCampana, IconChispas, IconCorreo } from './icons'

// Lo que el servidor de la granja hace solo, sin abrir la app: los avisos al
// teléfono, el calendario, la copia de cada lunes al correo y la revisión de
// la semana con IA. Todo sale del servidor, así que hace falta la granja
// conectada.

type Estado = 'cargando' | 'activos' | 'apagados' | 'bloqueados'

function useEstadoAvisos(): Estado {
  const [estado, setEstado] = useState<Estado>('cargando')
  useEffect(() => {
    let vivo = true
    const leer = () => void estadoAvisos().then((e) => vivo && setEstado(e))
    leer()
    // El permiso se cambia también en los ajustes del teléfono: se mira al volver.
    window.addEventListener('avisos-changed', leer)
    document.addEventListener('visibilitychange', leer)
    return () => {
      vivo = false
      window.removeEventListener('avisos-changed', leer)
      document.removeEventListener('visibilitychange', leer)
    }
  }, [])
  return estado
}

/** Lo que tiene puesto el servidor en Vercel. Sin respuesta —sin internet—, no se dice nada. */
function useServidor(conectada: boolean): DelServidor | undefined {
  const [s, setS] = useState<DelServidor>()
  useEffect(() => {
    if (!conectada) return
    let vivo = true
    leerServidor()
      .then((d) => vivo && setS(d))
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [conectada])
  return s
}

const mensaje = (e: unknown) => (e instanceof FalloAvisos ? e.message : MENSAJE_AVISOS.servidor)

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Un enlace con la forma de un botón: el del calendario tiene que ser un enlace para abrirse. */
const BOTON =
  'flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-base font-semibold transition active:scale-[0.97]'

/** El nombre de una variable de Vercel, tal cual: el traductor del navegador no lo toca. */
const Variable = ({ children }: { children: string }) => (
  <code translate="no" className="font-mono text-[0.92em]">
    {children}
  </code>
)

/** Sube a «Teléfono y computadora», que está justo arriba, con el foco en el botón que conecta. */
function irAConectar() {
  document.getElementById('sincronia')?.scrollIntoView({ block: 'start' })
  document.getElementById('crear-codigo')?.focus({ preventScroll: true })
}

export function SeccionAvisos() {
  const conexion = useConexion()
  const s = useSettings()
  const servidor = useServidor(!!conexion)
  const [calendario, setCalendario] = useState(false)
  const [errorCorreo, setErrorCorreo] = useState<string>()

  return (
    <>
      <Seccion
        className="mb-3 mt-8 scroll-mt-6"
        id="avisos"
        etiqueta="Lo que te llega solo"
        nota={
          conexion
            ? 'El servidor de la granja te avisa lo del día, pone el ciclo en tu calendario y cada lunes te manda la copia y la revisión, aunque no abras la app.'
            : 'Avisos en el teléfono, el ciclo en tu calendario y cada lunes la copia en tu correo, aunque no abras la app. Salen del servidor de la granja: primero hay que conectarla.'
        }
      />
      {!conexion && (
        <Banda className="px-5 py-4">
          <Button variant="soft" onClick={irAConectar}>
            Conectar la granja
          </Button>
        </Banda>
      )}
      {conexion && (
        <Banda className="divide-y divide-line">
          <FilaAvisos />
          <div className="flex items-start gap-3 px-5 py-4">
            <IconCalendario width={22} height={22} className="mt-0.5 shrink-0 text-forest-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">El ciclo en tu calendario</p>
              <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">
                Vacunas, cambios de alimento, fin del retiro, la venta calculada y los cobros, como citas con alarma.
                Se mueven solas si cambia el plan.
              </p>
              <Button variant="soft" className="mt-3" onClick={() => setCalendario(true)}>
                Ponerlo en el calendario
              </Button>
            </div>
          </div>
          <div className="flex items-start gap-3 px-5 py-4">
            <IconCorreo width={22} height={22} className="mt-0.5 shrink-0 text-forest-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">La copia de cada lunes</p>
              <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">
                La copia completa de la granja, la misma que se restaura aquí arriba con «Restaurar».
              </p>
              <Field
                className="mt-3"
                label="Tu correo, para la copia"
                error={errorCorreo}
                hint="Vacío: no se manda."
              >
                <Input
                  key={s.correoCopia ?? ''}
                  type="email"
                  name="correo"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  placeholder="tucorreo@gmail.com"
                  defaultValue={s.correoCopia ?? ''}
                  aria-invalid={!!errorCorreo}
                  onChange={() => errorCorreo && setErrorCorreo(undefined)}
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    if (v && !CORREO.test(v)) {
                      setErrorCorreo('Ese correo está incompleto: escríbelo como nombre@gmail.com.')
                      return
                    }
                    setErrorCorreo(undefined)
                    if (v === (s.correoCopia ?? '')) return
                    saveSettings({ correoCopia: v || undefined })
                    toast(v ? `Cada lunes, la copia a ${v}.` : 'Ya no se manda la copia por correo.')
                  }}
                />
              </Field>
              {s.correoCopia && servidor && !servidor.correo && (
                <p className="mt-2 text-sm leading-relaxed text-amber-text">
                  Todavía no sale: falta decirle al servidor desde qué Gmail mandarla. En Vercel:{' '}
                  <Variable>GMAIL_USER</Variable> y <Variable>GMAIL_APP_PASSWORD</Variable>.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-start gap-3 px-5 py-4">
            <IconChispas width={22} height={22} className="mt-0.5 shrink-0 text-forest-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">La revisión con IA, cada lunes</p>
              <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">
                Claude revisa cada ciclo en curso: sale en su tarjeta, como aviso y en el correo del lunes.
              </p>
              <Segmentado
                className="mt-3"
                etiqueta="La revisión con IA, cada lunes"
                valor={s.revisionSemanal ? 'si' : 'no'}
                opciones={[
                  { id: 'si', label: 'Que llegue sola' },
                  { id: 'no', label: 'Solo si la pido' },
                ]}
                onCambio={(v) => saveSettings({ revisionSemanal: v === 'si' || undefined })}
              />
              {s.revisionSemanal && servidor && !servidor.ia && (
                <p className="mt-2 text-sm leading-relaxed text-amber-text">
                  Todavía no llega: falta poner tu clave de Claude en el servidor. En Vercel:{' '}
                  <Variable>ANTHROPIC_API_KEY</Variable>.
                </p>
              )}
            </div>
          </div>
        </Banda>
      )}
      <HojaCalendario open={calendario} onClose={() => setCalendario(false)} />
    </>
  )
}

function FilaAvisos() {
  const estado = useEstadoAvisos()
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string>()
  const soporte = soporteAvisos()
  const aqui = esteAparato()

  async function activar() {
    setOcupado(true)
    setError(undefined)
    try {
      const { probado } = await activarAvisos()
      toast(probado ? 'Listo: ya te llegó el primero.' : 'Listo. Si no ves el primero, revisa que el teléfono deje mostrar avisos de AviControl.')
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(false)
    }
  }

  async function quitar() {
    setOcupado(true)
    try {
      await quitarAvisos()
      toast(`Ya no llegan avisos a ${aqui}.`)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="flex items-start gap-3 px-5 py-4">
      <IconCampana width={22} height={22} className="mt-0.5 shrink-0 text-forest-600" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Avisos en {aqui}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">
          En la mañana, lo que toca ese día; en la tarde, si falta anotar el día; y lo urgente en el momento, como el
          agua que bajó de golpe.
        </p>
        {soporte === 'instalar' ? (
          <p className="mt-2 text-sm leading-relaxed text-amber-text">
            En el iPhone llegan solo a la app instalada. En Safari, toca Compartir y después «Añadir a pantalla de
            inicio»; luego ábrela desde su ícono y actívalos ahí.
          </p>
        ) : soporte === 'no' ? (
          <p className="mt-2 text-sm leading-relaxed text-ink-faint">Este navegador no recibe avisos.</p>
        ) : estado === 'activos' ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <p role="status" className="flex items-center gap-2 text-sm font-medium text-forest-700">
              <span aria-hidden className="h-2 w-2 rounded-full bg-forest-600" />
              Llegan a {aqui}
            </p>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void quitar()}
              className="-my-1 py-3 text-sm font-medium text-ink-soft hover:text-ink"
            >
              Quitar los avisos
            </button>
          </div>
        ) : estado === 'bloqueados' ? (
          // Es como está, no algo que acaba de pasar: no se anuncia como alerta cada vez que se abre Ajustes.
          <p className="mt-2 text-sm leading-relaxed text-clay-text">{MENSAJE_AVISOS.bloqueados}</p>
        ) : (
          <Button className="mt-3" onClick={() => void activar()} disabled={ocupado || estado === 'cargando'}>
            {ocupado ? 'Activando…' : 'Activar los avisos'}
          </Button>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm leading-relaxed text-clay-text">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}

function HojaCalendario({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [enlace, setEnlace] = useState<string>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!open || enlace) return
    let vivo = true
    setError(undefined)
    enlaceCalendario()
      .then((e) => vivo && setEnlace(e))
      .catch((e) => vivo && setError(mensaje(e)))
    return () => {
      vivo = false
    }
  }, [open, enlace])

  async function copiar() {
    if (!enlace) return
    try {
      await navigator.clipboard.writeText(enlace)
      toast('Enlace copiado.')
    } catch {
      toast('No se pudo copiar. Mantén el dedo sobre el enlace para copiarlo.')
    }
  }

  const apple = esIos() || /Mac/.test(navigator.platform)

  return (
    <Sheet open={open} onClose={onClose} title="El ciclo en tu calendario">
      <p className="text-sm leading-relaxed text-ink-soft">
        El calendario se suscribe a la granja y se pone al día solo: si cambia la fecha de venta o se anota una vacuna,
        la cita se mueve o se quita. Cada cita trae su alarma a las 7 de la mañana.
      </p>
      {error ? (
        <p role="alert" className="mt-4 text-sm leading-relaxed text-clay-text">
          {error}
        </p>
      ) : !enlace ? (
        <p role="status" className="mt-4 text-sm text-ink-faint">
          Buscando el enlace…
        </p>
      ) : (
        <>
          <div className="mt-4 space-y-2">
            {apple ? (
              <>
                <a href={enlaceWebcal(enlace)} className={clsx(BOTON, 'bg-forest-600 text-paper-raised shadow-card hover:bg-forest-700')}>
                  Suscribirme en el Calendario
                </a>
                <Button variant="soft" block onClick={() => void copiar()}>
                  Copiar el enlace
                </Button>
              </>
            ) : (
              <>
                <Button block onClick={() => void copiar()}>
                  Copiar el enlace
                </Button>
                {/* En Android ninguna app abre estos enlaces; en Windows, Outlook sí. */}
                {!/Android/i.test(navigator.userAgent) && (
                  <a href={enlaceWebcal(enlace)} className={clsx(BOTON, 'bg-forest-50 text-forest-700 hover:bg-forest-100')}>
                    Abrir en la app de calendario
                  </a>
                )}
              </>
            )}
          </div>
          <ul className="mt-4 space-y-2 text-sm leading-relaxed text-ink-soft">
            <li>
              <strong className="font-semibold text-ink">iPhone y Mac:</strong> «Suscribirme» abre el Calendario. Deja
              apagado «Eliminar alertas» para que suenen.
            </li>
            <li>
              <strong className="font-semibold text-ink">Google Calendar:</strong> en calendar.google.com, «Otros
              calendarios» › «Desde URL», y pega el enlace. Google lo pone al día unas veces al día.
            </li>
            <li>
              <strong className="font-semibold text-ink">Outlook:</strong> «Agregar calendario» › «Suscribirse desde la
              web», y pega el enlace.
            </li>
          </ul>
          <p className="mt-3 select-all break-all rounded-xl bg-paper-sunken px-3 py-2 font-mono text-xs text-ink-soft">
            {enlace}
          </p>
        </>
      )}
    </Sheet>
  )
}
