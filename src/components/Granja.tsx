import { clsx } from 'clsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { FalloSync, MENSAJE_SYNC, crearGranja, desconectar, programar, sincronizar, unirse } from '../db/sincronia'
import { codigoDelEnlace, codigoValido, enlaceGranja, mostrarCodigo, normalizarCodigo } from '../lib/codigoGranja'
import { num, plural } from '../lib/format'
import { textoEstado } from '../lib/estadoSync'
import { leerConexion } from '../lib/conexion'
import { elOtro, enComputadora, esteAparato } from '../lib/aparato'
import { Banda, Button, Field, Input, Seccion, Sheet } from './ui'
import { confirmar, toast } from './confirm'
import { useConexion, useSincronia } from './useSincronia'
import { IconCamara, IconComputadora, IconSincronizar } from './icons'

// Teléfono y computadora con los mismos datos. El teléfono crea el código de
// la granja; la computadora lo escribe, lo escanea o abre el enlace.

/** El puntito y la línea de estado: en Ajustes y en la barra de la PC. */
export function EstadoSincronia({ className }: { className?: string }) {
  const s = useSincronia()
  if (!s.conexion) return null
  const { texto, tono } = textoEstado({ ...s, ultima: s.conexion.ultima })
  return (
    <p role="status" className={clsx('flex items-start gap-2 text-sm leading-snug', className)}>
      <span
        aria-hidden
        className={clsx(
          'mt-1.5 h-2 w-2 shrink-0 rounded-full',
          tono === 'ok' && 'bg-forest-600',
          tono === 'espera' && 'bg-amber-500',
          tono === 'mal' && 'bg-clay',
        )}
      />
      <span className={clsx(tono === 'mal' ? 'text-clay-text' : 'text-ink-soft')}>{texto}</span>
    </p>
  )
}

/** La sección de Ajustes. */
export function SeccionGranja() {
  const s = useSincronia()
  const [codigo, setCodigo] = useState(false)
  const [conectar, setConectar] = useState(false)
  const [creando, setCreando] = useState(false)

  async function crear() {
    setCreando(true)
    try {
      await crearGranja()
      setCodigo(true)
    } finally {
      setCreando(false)
    }
  }

  async function quitar() {
    const falta =
      s.pendientes > 0
        ? ` ${num(s.pendientes)} ${plural(s.pendientes, 'cambio que no se ha mandado no llega', 'cambios que no se han mandado no llegan')} a ${elOtro()}.`
        : ''
    const ok = await confirmar({
      titulo: `Desconectar ${esteAparato()}`,
      mensaje: `Deja de sincronizar con la granja. Los datos se quedan aquí, y en ${elOtro()} siguen los suyos.${falta}`,
      confirmar: 'Desconectar',
      peligro: true,
    })
    if (!ok) return
    await desconectar()
    toast('Desconectada. Para volver a sincronizar, usa el código de la granja.')
  }

  return (
    <>
      <Seccion
        className="mb-3 mt-8 scroll-mt-6"
        id="sincronia"
        etiqueta="Teléfono y computadora"
        nota={
          s.conexion
            ? `Lo que anotas aquí aparece en ${elOtro()}, y lo de ${elOtro()} aquí, cuando los dos tienen internet.`
            : 'Usa la app también en la computadora, con los mismos datos: lo que anotes en uno aparece en el otro.'
        }
      />
      <Banda className="space-y-3 px-5 py-4">
        {s.conexion ? (
          <>
            <EstadoSincronia />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="soft" onClick={() => void sincronizar()} disabled={s.corriendo}>
                <IconSincronizar width={18} height={18} aria-hidden />
                Sincronizar
              </Button>
              <Button variant="soft" onClick={() => setCodigo(true)}>
                Ver el código
              </Button>
            </div>
            <button
              type="button"
              onClick={() => void quitar()}
              className="-mb-1 w-full py-2 text-center text-sm font-medium text-ink-soft"
            >
              Desconectar {esteAparato()}
            </button>
          </>
        ) : (
          <>
            <Button id="crear-codigo" block onClick={() => void crear()} disabled={creando}>
              <IconComputadora width={19} height={19} aria-hidden />
              Crear el código de la granja
            </Button>
            <p className="text-xs leading-relaxed text-ink-faint">
              Créalo en el teléfono donde están tus datos. En la computadora, haz clic en «Tengo un código».
            </p>
            <Button variant="soft" block onClick={() => setConectar(true)}>
              Tengo un código
            </Button>
          </>
        )}
      </Banda>
      <HojaCodigo open={codigo} onClose={() => setCodigo(false)} />
      <HojaConectar open={conectar} onClose={() => setConectar(false)} />
    </>
  )
}

// El dibujo del código QR, en SVG: se ve nítido a cualquier tamaño.
function Qr({ texto, className }: { texto: string; className?: string }) {
  const { data, size } = useMemo(() => encode(texto, { ecc: 'M', border: 2 }), [texto])
  const d = useMemo(() => {
    let p = ''
    data.forEach((fila, y) =>
      fila.forEach((negro, x) => {
        if (negro) p += `M${x} ${y}h1v1h-1z`
      }),
    )
    return p
  }, [data])
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Código QR de la granja"
      className={className}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}

/** El código de la granja para conectar la computadora: QR, letras y enlace. */
export function HojaCodigo({ open, onClose }: { open: boolean; onClose: () => void }) {
  const conexion = useConexion()
  const pendientes = useLiveQuery(() => db.cambios.count(), [], 0)
  if (!conexion) return null
  const enlace = enlaceGranja(location.origin, conexion.codigo)

  async function mandar() {
    const texto = 'Abre este enlace en la computadora para ver los datos de la granja en AviControl:'
    try {
      if (navigator.share) {
        await navigator.share({ title: 'AviControl', text: texto, url: enlace })
        return
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return
    }
    await copiar(enlace, 'Enlace copiado: pégalo en WhatsApp o en un correo para abrirlo en la computadora.')
  }

  return (
    <Sheet open={open} onClose={onClose} title="El código de la granja">
      <p className="text-sm leading-relaxed text-ink-soft">
        En la computadora, abre la app, ve a Ajustes y haz clic en «Tengo un código». Escanea este QR con su cámara,
        escribe las letras o abre el enlace.
      </p>
      <div className="mx-auto mt-4 w-full max-w-[16rem] overflow-hidden rounded-xl border border-line">
        <Qr texto={enlace} className="block h-auto w-full" />
      </div>
      <p
        className="mt-4 select-all text-center font-mono text-lg font-semibold tracking-wider text-ink"
        aria-label={`Código: ${conexion.codigo.split('').join(' ')}`}
      >
        {mostrarCodigo(conexion.codigo)}
      </p>
      {pendientes > 0 && (
        <p className="mt-2 text-center text-xs text-amber-text">
          Todavía faltan {num(pendientes)} {plural(pendientes, 'cambio', 'cambios')} por subir: deja la app abierta con
          internet.
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="soft" onClick={() => void mandar()}>
          Mandar el enlace
        </Button>
        <Button variant="soft" onClick={() => void copiar(conexion.codigo, 'Código copiado.')}>
          Copiar el código
        </Button>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        Quien tenga este código ve y cambia los datos de la granja: no se lo des a nadie más.
      </p>
    </Sheet>
  )
}

async function copiar(texto: string, aviso: string) {
  try {
    await navigator.clipboard.writeText(texto)
    toast(aviso)
  } catch {
    toast('No se pudo copiar. Escríbelo a mano.')
  }
}

/** Conectar esta computadora a la granja: escribir el código o escanearlo. */
export function HojaConectar({
  open,
  onClose,
  codigoInicial = '',
}: {
  open: boolean
  onClose: () => void
  codigoInicial?: string
}) {
  const [texto, setTexto] = useState(codigoInicial)
  const [escaneando, setEscaneando] = useState(false)
  const [bajando, setBajando] = useState(false)
  const [error, setError] = useState<string>()
  const conteo = useLiveQuery(
    async () => ({ ciclos: await db.lotes.count(), registros: await db.registros.count() }),
    [],
  )

  useEffect(() => {
    if (!open) return
    setTexto(codigoInicial)
    setError(undefined)
    setEscaneando(false)
  }, [open, codigoInicial])

  const codigo = normalizarCodigo(texto)
  const completo = codigoValido(codigo)
  const conCamara = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

  async function conectar(c = codigo) {
    if (!codigoValido(c)) {
      setError(MENSAJE_SYNC.codigo)
      return
    }
    setError(undefined)
    setBajando(true)
    try {
      const resultado = await unirse(c)
      onClose()
      toast(
        resultado === 'subio'
          ? 'Conectada. Lo que había aquí se está subiendo a la granja.'
          : 'Conectada. Ya tienes aquí los datos de la granja.',
      )
    } catch (e) {
      setError(e instanceof FalloSync ? e.message : MENSAJE_SYNC.servidor)
    } finally {
      setBajando(false)
    }
  }

  const hay = (conteo?.ciclos ?? 0) + (conteo?.registros ?? 0) > 0

  return (
    <Sheet open={open} onClose={onClose} title="Conectar con la granja">
      {escaneando ? (
        <EscanerQr
          onCodigo={(c) => {
            setEscaneando(false)
            setTexto(c)
            void conectar(c)
          }}
          onCancelar={() => setEscaneando(false)}
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void conectar()
          }}
          className="space-y-4"
        >
          <Field
            label="Código de la granja"
            hint="Está en el teléfono: Ajustes → Teléfono y computadora → Ver el código."
            error={error}
          >
            <Input
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value)
                setError(undefined)
              }}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              className="font-mono uppercase tracking-wider"
            />
          </Field>
          {conCamara && (
            <Button type="button" variant="soft" block onClick={() => setEscaneando(true)}>
              <IconCamara width={19} height={19} aria-hidden />
              Escanear el QR
            </Button>
          )}
          {hay && (
            <p className="text-sm leading-relaxed text-ink-soft">
              Lo que hay aquí ({num(conteo!.ciclos)} {plural(conteo!.ciclos, 'ciclo', 'ciclos')}) se reemplaza con los
              datos de la granja. Queda una copia en Ajustes, por si hacía falta.
            </p>
          )}
          <Button type="submit" block disabled={!completo || bajando}>
            {bajando ? 'Bajando los datos…' : 'Conectar'}
          </Button>
        </form>
      )}
    </Sheet>
  )
}

// La cámara de la computadora mira el QR que muestra el teléfono.
function EscanerQr({ onCodigo, onCancelar }: { onCodigo: (c: string) => void; onCancelar: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [problema, setProblema] = useState<string>()
  const listo = useRef(onCodigo)
  useEffect(() => {
    listo.current = onCodigo
  })

  useEffect(() => {
    let vivo = true
    let flujo: MediaStream | undefined
    let cuadro = 0
    ;(async () => {
      try {
        const jsQR = (await import('jsqr')).default
        flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (!vivo || !video.current) return
        video.current.srcObject = flujo
        await video.current.play()
        const lienzo = document.createElement('canvas')
        const ctx = lienzo.getContext('2d', { willReadFrequently: true })!
        const mirar = () => {
          if (!vivo || !video.current) return
          const v = video.current
          if (v.videoWidth) {
            const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight))
            lienzo.width = Math.round(v.videoWidth * k)
            lienzo.height = Math.round(v.videoHeight * k)
            ctx.drawImage(v, 0, 0, lienzo.width, lienzo.height)
            const img = ctx.getImageData(0, 0, lienzo.width, lienzo.height)
            const qr = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
            const c = qr?.data ? (codigoDelEnlace(qr.data) ?? normalizarCodigo(qr.data)) : undefined
            if (c && codigoValido(c)) {
              listo.current(c)
              return
            }
          }
          cuadro = requestAnimationFrame(mirar)
        }
        cuadro = requestAnimationFrame(mirar)
      } catch (e) {
        if (!vivo) return
        setProblema(
          (e as Error)?.name === 'NotAllowedError'
            ? 'La cámara no tiene permiso. Permítela en el navegador, o escribe el código.'
            : 'No se pudo abrir la cámara. Escribe el código.',
        )
      }
    })()
    return () => {
      vivo = false
      cancelAnimationFrame(cuadro)
      flujo?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <div className="space-y-3">
      {problema ? (
        <p role="alert" className="text-sm text-clay-text">
          {problema}
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl bg-ink dark:bg-black">
            <video ref={video} muted playsInline className="block aspect-[4/3] w-full object-cover" />
          </div>
          <p className="text-sm text-ink-soft">Apunta la cámara al QR que muestra el teléfono.</p>
        </>
      )}
      <Button type="button" variant="ghost" block onClick={onCancelar}>
        Escribir el código
      </Button>
    </div>
  )
}

/**
 * Al abrir la app con un enlace de la granja (…/#granja=…): se pregunta antes
 * de conectar. El código sale de la dirección enseguida, para que no quede en
 * el historial.
 */
export function EnlaceDeGranja() {
  const [codigo] = useState(() => (typeof location !== 'undefined' ? codigoDelEnlace(location.hash) : undefined))
  const [abierta, setAbierta] = useState(false)

  useEffect(() => {
    if (!codigo) return
    history.replaceState(history.state, '', location.pathname + location.search)
    if (leerConexion()?.codigo === codigo) {
      toast(enComputadora() ? 'Esta computadora ya está conectada a la granja.' : 'Este teléfono ya está conectado a la granja.')
      programar(0)
      return
    }
    setAbierta(true)
  }, [codigo])

  if (!codigo) return null
  return <HojaConectar open={abierta} onClose={() => setAbierta(false)} codigoInicial={codigo} />
}

/** En Inicio, sin datos: quien ya usa la app en el teléfono conecta esta computadora. */
export function ConectarEstaComputadora() {
  const conexion = useConexion()
  const [abierta, setAbierta] = useState(false)
  if (conexion) return null
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierta(true)}
        className="mx-auto mt-2 flex items-center gap-2 px-3 py-3 text-sm font-medium text-forest-600"
      >
        <IconComputadora width={18} height={18} aria-hidden />
        ¿Ya usas AviControl en el teléfono? Conéctala aquí
      </button>
      <HojaConectar open={abierta} onClose={() => setAbierta(false)} />
    </>
  )
}
