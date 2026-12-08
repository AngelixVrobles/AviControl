import { clsx } from 'clsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  MODELOS,
  claveOculta,
  getClave,
  limpiarClave,
  nombreModelo,
  pareceClave,
  setClave,
  setModelo,
  useClaveApi,
} from '../lib/claveApi'
import { CLAVE_ACEPTADA, ErrorLectura, MENSAJE_ERROR, probarClave, type CodigoError } from '../lib/claude'
import { Button, Field, Input } from './ui'
import { confirmar, toast } from './confirm'
import { elOtro, esteAparato } from '../lib/aparato'

// La clave de la API con que se leen las facturas: se pega, se prueba con una
// llamada de menos de un centavo y se guarda en este teléfono. Va en Ajustes y,
// la primera vez, dentro de la hoja de la factura, para no mandar al productor
// a buscarla a otra pantalla con la factura en la mano.

const SIN_SENAL: ReadonlySet<CodigoError> = new Set(['sin_internet', 'conexion', 'lenta'])

type Resultado = { tono: 'error' | 'aviso'; texto: string; guardarSinProbar?: boolean }

export function ClaveApi({
  compacta = false,
  editar = false,
  onLista,
}: {
  compacta?: boolean
  /** Abre con la casilla para pegar otra, aunque ya haya una: la que hay no sirvió. */
  editar?: boolean
  onLista?: () => void
}) {
  const { hay } = useClaveApi()
  const [editando, setEditando] = useState(!hay || editar)
  const [valor, setValor] = useState('')
  const [probando, setProbando] = useState(false)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const control = useRef<AbortController | null>(null)

  // Si la quitan o la ponen en otra pestaña, se sigue.
  useEffect(() => {
    if (!hay) setEditando(true)
  }, [hay])
  useEffect(() => () => control.current?.abort(), [])

  function guardar(c: string, aviso?: string) {
    setClave(c)
    setValor('')
    setEditando(false)
    setResultado(aviso ? { tono: 'aviso', texto: aviso } : null)
    if (!aviso) toast('Clave guardada: ya puedes leer facturas, dictar el día y revisar el ciclo.')
    onLista?.()
  }

  async function probar() {
    const c = limpiarClave(valor)
    if (!pareceClave(c)) {
      setResultado({ tono: 'error', texto: 'Eso no parece una clave de la API: empieza con «sk-ant-». Cópiala completa.' })
      return
    }
    setProbando(true)
    setResultado(null)
    control.current?.abort()
    control.current = new AbortController()
    try {
      await probarClave({ clave: c, senal: control.current.signal })
      guardar(c)
    } catch (e) {
      const codigo: CodigoError = e instanceof ErrorLectura ? e.codigo : 'fallo'
      if (codigo === 'cancelada') return
      if (CLAVE_ACEPTADA.has(codigo)) guardar(c, `La clave quedó guardada. ${MENSAJE_ERROR[codigo]}`)
      else if (SIN_SENAL.has(codigo))
        setResultado({
          tono: 'error',
          texto: 'Sin buena señal no se puede probar la clave. Puedes guardarla así y se prueba con la primera factura.',
          guardarSinProbar: true,
        })
      else setResultado({ tono: 'error', texto: MENSAJE_ERROR[codigo] })
    } finally {
      setProbando(false)
    }
  }

  async function quitar() {
    const ok = await confirmar({
      titulo: 'Quitar la clave',
      mensaje: 'Sin la clave no se pueden leer facturas con una foto, dictar el día ni revisar el ciclo. Lo que ya está anotado no cambia.',
      confirmar: 'Quitar',
      peligro: true,
    })
    if (!ok) return
    setClave('')
    setResultado(null)
  }

  if (hay && !editando)
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium">Clave de la API</div>
            <div className="truncate font-mono text-xs text-ink-faint">{claveOculta(getClave())}</div>
          </div>
          <div className="-mr-3 flex shrink-0">
            <button type="button" onClick={() => setEditando(true)} className="h-11 px-3 text-sm font-semibold text-forest-600">
              Cambiar
            </button>
            {!compacta && (
              <button type="button" onClick={quitar} className="h-11 px-3 text-sm font-semibold text-clay-text">
                Quitar
              </button>
            )}
          </div>
        </div>
        {resultado && <Mensaje {...resultado} />}
      </div>
    )

  return (
    <div className="space-y-3">
      <Field
        label="Clave de la API de Claude"
        hint={
          compacta
            ? undefined
            : 'La misma de tu app de Facturas. Si no la tienes a mano, crea otra en la consola de Claude, en «API keys».'
        }
      >
        <Input
          type="password"
          value={valor}
          onChange={(e) => {
            setValor(e.target.value)
            setResultado(null)
          }}
          placeholder="sk-ant-…"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !valor.trim() || probando) return
            e.preventDefault()
            probar()
          }}
        />
      </Field>
      {resultado && (
        <Mensaje {...resultado}>
          {resultado.guardarSinProbar && (
            <button
              type="button"
              className="mt-1 block font-semibold text-forest-600"
              onClick={() => guardar(limpiarClave(valor))}
            >
              Guardarla sin probar
            </button>
          )}
        </Mensaje>
      )}
      <div className="flex gap-2">
        {hay && (
          <Button
            variant="ghost"
            onClick={() => {
              control.current?.abort()
              setEditando(false)
              setValor('')
              setResultado(null)
            }}
          >
            Cancelar
          </Button>
        )}
        <Button block className="flex-1" disabled={!valor.trim() || probando} onClick={probar}>
          {probando ? 'Probando la clave…' : 'Probar y guardar'}
        </Button>
      </div>
      {!compacta && (
        <p className="text-xs leading-relaxed text-ink-faint">
          Se queda solo en {esteAparato()}: no va en el respaldo, ni en el ciclo que le mandas a tu socio, ni a{' '}
          {elOtro()}. Las fotos van directo de aquí a la API de Claude, y cada lectura la cobra la API a tu cuenta.
        </p>
      )}
    </div>
  )
}

function Mensaje({ tono, texto, children }: Resultado & { children?: ReactNode }) {
  return (
    <div
      role={tono === 'error' ? 'alert' : 'status'}
      className={clsx(
        'rounded-xl border-l-4 px-4 py-3 text-sm leading-relaxed',
        tono === 'error' ? 'border-clay bg-clay-tint text-clay-text' : 'border-amber-400 bg-amber-tint text-amber-text',
      )}
    >
      {texto}
      {children}
    </div>
  )
}

/** Con qué modelo se leen: el más preciso, el de en medio o el más barato. */
export function ElegirModelo({ onCambio }: { onCambio?: () => void }) {
  const { modelo } = useClaveApi()
  return (
    <div role="radiogroup" aria-label="Modelo para leer las facturas" className="space-y-2">
      {MODELOS.map((m) => {
        const marcado = modelo === m.id
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={marcado}
            onClick={() => {
              setModelo(m.id)
              onCambio?.()
            }}
            className={clsx(
              'block w-full rounded-xl border px-4 py-3 text-left transition',
              marcado ? 'border-2 border-forest-500 bg-forest-50' : 'border-line bg-paper-raised',
            )}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-ink">{m.label}</span>
              <span className="text-xs text-ink-faint">{nombreModelo(m.id)}</span>
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{m.detalle}</span>
          </button>
        )
      })}
    </div>
  )
}
