import { useEffect, useRef, useState } from 'react'
import { useClaveApi } from '../lib/claveApi'
import { enComputadora } from '../lib/aparato'
import { ErrorLectura } from '../lib/claude'
import {
  diasParaDictar,
  dictarElDia,
  hayAlgo,
  mensajeErrorDictado,
  resumenDictado,
  type ContextoDictado,
  type Dictado,
} from '../lib/dictado'
import { num } from '../lib/format'
import { IconCheck, IconMicrofono, IconTeclado } from './icons'
import { Button, Textarea } from './ui'

const EJEMPLO = 'Murieron 3 de calor, se dieron 9 sacos, 600 litros de agua, 34 grados'

// Arriba del registro del día: lo que pasó, dicho con palabras, y cada número
// va a su casilla para revisarlo antes de guardar. Solo con la clave de la
// API, la misma de las facturas.
export function DictarElDia({
  contexto,
  alDictar,
}: {
  contexto: ContextoDictado
  /** Pone lo entendido en la hoja y devuelve lo que de verdad se puso. */
  alDictar: (d: Dictado) => Dictado
}) {
  const { hay } = useClaveApi()
  const pc = enComputadora()
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState<string>()
  const [puesto, setPuesto] = useState<string>()
  const pedido = useRef<AbortController | null>(null)
  // Lo que se cierra se lleva el foco: se pasa al aviso de lo puesto o al botón,
  // para que el teclado y el lector sigan desde ahí y no desde arriba de la hoja.
  const caja = useRef<HTMLDivElement>(null)
  const aviso = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const enfocar = useRef<'aviso' | 'boton' | null>(null)
  useEffect(() => {
    const a = enfocar.current
    enfocar.current = null
    if (a === 'aviso') aviso.current?.focus()
    else if (a === 'boton') boton.current?.focus()
  })
  // Lo entendido llega segundos después: se pone con la hoja como esté entonces.
  const alDictarAhora = useRef(alDictar)
  useEffect(() => {
    alDictarAhora.current = alDictar
  })

  // Si la hoja se cierra mientras entiende, la llamada se corta.
  useEffect(() => () => pedido.current?.abort(), [])

  if (!hay) return null

  async function llenar() {
    const t = texto.trim()
    if (leyendo) return
    // El botón no se apaga con la casilla vacía: un botón gris no dice qué falta.
    if (!t) {
      setError(pc ? 'Escribe primero cómo fue el día.' : 'Escribe o dicta primero cómo fue el día.')
      caja.current?.querySelector('textarea')?.focus()
      return
    }
    const ctrl = new AbortController()
    pedido.current = ctrl
    setLeyendo(true)
    setError(undefined)
    try {
      const d = await dictarElDia(t, contexto, ctrl.signal)
      if (ctrl.signal.aborted) return
      if (!hayAlgo(d)) {
        setError(`No se entendió nada del día. Prueba así: «${EJEMPLO}».`)
        return
      }
      const aplicado = alDictarAhora.current(d)
      if (!hayAlgo(aplicado)) {
        setError(`No se entendió nada del día. Prueba así: «${EJEMPLO}».`)
        return
      }
      const dia = aplicado.fecha ? diasParaDictar(contexto).find((x) => x.fecha === aplicado.fecha) : undefined
      const resumen = resumenDictado(aplicado, contexto.unidad)
      // Si mientras entendía se fue a otra casilla, el foco se queda donde está.
      const foco = document.activeElement
      if (!foco || foco === document.body || caja.current?.contains(foco)) enfocar.current = 'aviso'
      setPuesto(
        dia && !resumen
          ? `Pasó al día ${num(dia.dia)}.`
          : `${dia ? `En el día ${num(dia.dia)}: ` : ''}${resumen}.`,
      )
      setAbierto(false)
    } catch (e) {
      if (!(e instanceof ErrorLectura && e.codigo === 'cancelada')) setError(mensajeErrorDictado(e))
    } finally {
      if (pedido.current === ctrl) pedido.current = null
      setLeyendo(false)
    }
  }

  function cancelar() {
    pedido.current?.abort()
    enfocar.current = 'boton'
    setAbierto(false)
    setError(undefined)
  }

  if (abierto)
    return (
      <div ref={caja} className="rounded-xl border border-line bg-paper-sunken/60 p-3">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-ink-soft">Cómo fue el día</span>
          <Textarea
            rows={3}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value)
              if (error) setError(undefined)
            }}
            onKeyDown={(e) => {
              // Control + Enter llena: guardar el día sin ver lo que se puso, no.
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void llenar()
              }
            }}
            placeholder={`${EJEMPLO}…`}
            maxLength={600}
            // Se abrió con el toque en «Dictar el día»: lo único que falta es escribir.
            autoFocus
            disabled={leyendo}
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
          {pc ? 'Control + Enter para llenarlo.' : 'Escribe o dicta con el micrófono del teclado.'} Cada número va a su
          casilla para que lo revises antes de guardar.
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm font-medium leading-relaxed text-clay-text">
            {error}
          </p>
        )}
        <div className="mt-3 flex gap-2">
          <Button variant="soft" className="flex-1" onClick={llenar} disabled={leyendo}>
            {leyendo ? 'Entendiendo…' : 'Llenar el registro'}
          </Button>
          <Button variant="ghost" onClick={cancelar}>
            Cancelar
          </Button>
        </div>
      </div>
    )

  if (puesto)
    return (
      <div
        ref={aviso}
        tabIndex={-1}
        role="status"
        className="flex items-start gap-3 rounded-xl bg-forest-50 px-4 py-3 text-sm text-forest-700"
      >
        <IconCheck width={18} height={18} aria-hidden className="mt-0.5 shrink-0" />
        {/* El botón va debajo: al lado le quitaba el ancho a lo puesto, que en el teléfono quedaba en cinco renglones. */}
        <div className="min-w-0 flex-1">
          <p className="leading-relaxed">
            <span className="font-semibold">Listo. </span>
            {puesto} Revísalo y guarda.
          </p>
          <button
            type="button"
            onClick={() => {
              setPuesto(undefined)
              setAbierto(true)
            }}
            className="-mx-2 -mb-3 -mt-1.5 px-2 py-3 font-semibold hover:underline"
          >
            {pc ? 'Escribir otra vez' : 'Dictar otra vez'}
          </button>
        </div>
      </div>
    )

  return (
    <button
      ref={boton}
      type="button"
      onClick={() => setAbierto(true)}
      className="flex w-full items-center gap-3 rounded-xl border border-line bg-paper-raised px-4 py-3 text-left transition hover:bg-paper-sunken/60 active:bg-paper-sunken dark:hover:bg-ink/5 dark:active:bg-ink/10"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-forest-50 text-forest-700">
        {/* En la computadora se escribe: el micrófono haría pensar que hay que hablarle. */}
        {pc ? <IconTeclado width={18} height={18} aria-hidden /> : <IconMicrofono width={18} height={18} aria-hidden />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{pc ? 'Escribir el día con tus palabras' : 'Dictar el día'}</span>
        <span className="block truncate text-xs text-ink-faint">«{EJEMPLO}»</span>
      </span>
    </button>
  )
}
