import { useEffect, useState } from 'react'
import { useSettings } from '../lib/hooks'
import { saveSettings } from '../lib/settings'
import { buscarLugar, coordenadas, redondearCoord, type LugarEncontrado } from '../lib/clima'
import { enComputadora } from '../lib/aparato'
import { Banda, Button, DangerButton, Field, Input, Seccion, Sheet } from './ui'
import { toast } from './confirm'

// Dónde está la granja: se dice una vez, y con eso la app baja el pronóstico
// de la zona y avisa el día antes si viene calor peligroso.
export function SeccionUbicacion() {
  const { ubicacion } = useSettings()
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <Seccion
        className="mb-3 mt-8 scroll-mt-6"
        id="ubicacion"
        etiqueta="Dónde está la granja"
        nota="Con esto la app baja el pronóstico de tu zona y te avisa un día antes si viene calor peligroso para la edad de tus pollos."
      />
      <Banda className="px-5 py-4">
        {ubicacion ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate font-medium">{ubicacion.nombre ?? 'Donde estaba el teléfono'}</div>
              <div className="text-xs text-ink-faint tnum">{coordenadas(ubicacion)}</div>
            </div>
            <button
              type="button"
              onClick={() => setAbierta(true)}
              aria-label="Cambiar dónde está la granja"
              className="-my-2 shrink-0 px-2 py-3 text-sm font-semibold text-forest-600 hover:text-forest-700 hover:underline"
            >
              Cambiar
            </button>
          </div>
        ) : (
          <Button variant="soft" onClick={() => setAbierta(true)}>
            Decir dónde está
          </Button>
        )}
      </Banda>
      <UbicacionSheet open={abierta} onClose={() => setAbierta(false)} />
    </>
  )
}

export function UbicacionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ubicacion } = useSettings()
  const [texto, setTexto] = useState('')
  const [lugares, setLugares] = useState<LugarEncontrado[]>()
  const [error, setError] = useState<string>()
  const [aqui, setAqui] = useState(false)

  // Cada vez que se abre, la búsqueda empieza en blanco. Se borra al dibujar y
  // no en un efecto: así no se ve ni un instante la búsqueda de la vez pasada.
  const [abiertaAntes, setAbiertaAntes] = useState(open)
  if (open !== abiertaAntes) {
    setAbiertaAntes(open)
    if (open) {
      setTexto('')
      setLugares(undefined)
      setError(undefined)
    }
  }

  // Se busca cuando se deja de escribir, no con cada letra.
  useEffect(() => {
    const q = texto.trim()
    if (q.length < 2) {
      setLugares(undefined)
      return
    }
    let vivo = true
    const t = window.setTimeout(() => {
      buscarLugar(q)
        .then((l) => vivo && (setLugares(l), setError(undefined)))
        .catch(() => vivo && setError('No se pudo buscar: revisa el internet.'))
    }, 400)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [texto])

  function guardar(lugar: { lat: number; lon: number; nombre?: string }) {
    saveSettings({ ubicacion: { lat: redondearCoord(lugar.lat), lon: redondearCoord(lugar.lon), nombre: lugar.nombre } })
    toast(lugar.nombre ? `La granja está en ${lugar.nombre}` : 'Ubicación guardada')
    onClose()
  }

  function dondeEstoy() {
    if (!('geolocation' in navigator)) {
      setError('Este teléfono no dice dónde está: busca el pueblo.')
      return
    }
    setAqui(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setAqui(false)
        guardar({ lat: pos.coords.latitude, lon: pos.coords.longitude })
      },
      () => {
        setAqui(false)
        setError('No se pudo saber dónde estás. Busca el pueblo por su nombre.')
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title="Dónde está la granja">
      <div className="space-y-4">
        <div>
          <Button variant="soft" block onClick={dondeEstoy} disabled={aqui}>
            {aqui ? 'Buscando dónde estás…' : 'Usar dónde estoy ahora'}
          </Button>
          <p className="mt-1.5 text-xs text-ink-faint">
            Si estás en la granja. {enComputadora() ? 'La computadora' : 'El teléfono'} te pide permiso una vez.
          </p>
        </div>
        <Field label="O busca el pueblo o el paraje" error={error}>
          <Input
            type="search"
            name="lugar"
            spellCheck={false}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Moca, Licey, Villa González…"
            autoComplete="off"
          />
        </Field>
        {/* Quien no ve la lista se entera de cuántos salieron sin que le lean todos. */}
        <p role="status" className="sr-only">
          {lugares
            ? lugares.length
              ? `${lugares.length === 1 ? 'Salió un lugar' : `Salieron ${lugares.length} lugares`}, debajo de la búsqueda.`
              : 'No aparece ese lugar.'
            : ''}
        </p>
        {lugares &&
          (lugares.length === 0 ? (
            <p className="rounded-xl border border-line px-4 py-3 text-sm text-ink-faint">
              No aparece. Prueba con el pueblo más cerca.
            </p>
          ) : (
            <ul aria-label="Lugares encontrados" className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {lugares.map((l) => (
                <li key={`${l.lat},${l.lon},${l.nombre}`}>
                  <button
                    type="button"
                    onClick={() => guardar(l)}
                    className="block w-full px-4 py-3 text-left text-sm transition hover:bg-paper-sunken/60 active:bg-paper-sunken dark:hover:bg-ink/5 dark:active:bg-ink/10"
                  >
                    <span className="block font-medium">{l.nombre}</span>
                    {l.donde && <span className="block text-xs text-ink-faint">{l.donde}</span>}
                  </button>
                </li>
              ))}
            </ul>
          ))}
        <p className="text-xs leading-relaxed text-ink-faint">
          El pronóstico es de Open-Meteo. Solo se le manda el punto en el mapa, con un kilómetro de margen.
        </p>
        {ubicacion && (
          <DangerButton
            onClick={() => {
              saveSettings({ ubicacion: undefined })
              toast('Sin ubicación: no hay aviso del calor que viene')
              onClose()
            }}
          >
            Quitar la ubicación
          </DangerButton>
        )}
      </div>
    </Sheet>
  )
}
