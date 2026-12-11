import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { fechaLarga, num, sumarDias } from '../lib/format'
import { useHoy, useLotes, useSettings } from '../lib/hooks'
import { pronosticoDe } from '../lib/clima'
import {
  calorQueViene,
  DIFERENCIA_SUPUESTA,
  diferenciaDelGalpon,
  horaEnPalabras,
  queHacer,
  type Pronostico,
} from '../lib/pronostico'
import { Button } from './ui'
import { IconAlerta } from './icons'
import { UbicacionSheet } from './Ubicacion'

const NO_PREGUNTAR = 'avicontrol.ubicacionNo'

// En Inicio, el calor que viene: el día antes, con lo que hay que preparar y
// las horas sin comida. Va arriba de las alertas: es lo más urgente del día.
export function CalorQueViene() {
  const { ubicacion } = useSettings()
  const activos = useLotes('activo')
  const hoy = useHoy()
  const [pronostico, setPronostico] = useState<Pronostico>()
  const lat = ubicacion?.lat
  const lon = ubicacion?.lon

  useEffect(() => {
    if (lat == null || lon == null) return
    let vivo = true
    const cargar = () => pronosticoDe({ lat, lon }).then((p) => vivo && setPronostico(p))
    cargar()
    // Al volver a la app se mira otra vez: lo guardado vale tres horas.
    const alVolver = () => document.visibilityState === 'visible' && cargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vivo = false
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [lat, lon, hoy])

  const desde = sumarDias(hoy, -31)
  const registros = useLiveQuery(
    () => db.registros.where('fecha').aboveOrEqual(desde).filter((r) => (r.tempMaxC ?? 0) > 0).toArray(),
    [desde],
  )

  if (!activos?.length || !ubicacion || !pronostico || !registros) return null

  const dif = diferenciaDelGalpon(registros, pronostico.maximas)
  const c = calorQueViene(pronostico, activos, dif, { fecha: hoy, hora: new Date().getHours() })
  if (!c) return null

  const cuando = c.cuando === 'mañana' ? `Mañana, ${fechaLarga(c.fecha).replace(',', '')},` : 'Hoy'
  return (
    <section
      aria-label="Calor que viene"
      className="mt-7 rounded-xl2 border border-clay/30 border-l-4 border-l-clay bg-clay-tint p-4 text-clay-text"
    >
      {/* El mismo triángulo de las alertas: se reconoce como algo que hay que atender. */}
      <h2 className="flex items-start gap-2 text-balance font-display text-base font-semibold">
        <IconAlerta width={18} height={18} aria-hidden className="mt-0.5 shrink-0" />
        <span>{cuando} viene calor peligroso</span>
      </h2>
      <p className="mt-1 text-sm leading-relaxed">
        Afuera llega a {num(c.afueraC)}&nbsp;°C a {horaEnPalabras(c.hora)}; en el galpón, unos {num(c.galponC)}&nbsp;°C.
      </p>
      {c.ciclos.map((x) => (
        <p key={x.lote.id} className="mt-2 text-sm leading-relaxed">
          {activos.length > 1 && <span className="font-semibold">{x.lote.nombre}, día {num(x.juicio.dia)}: </span>}
          {queHacer(x, c.cuando)}
        </p>
      ))}
      <p className="mt-2 text-xs leading-relaxed">
        {dif.dias
          ? `Tu galpón anda ${num(dif.grados, 1)}\u00a0°C por encima de afuera, según ${num(dif.dias)} días anotados.`
          : `Por ahora la app cuenta el galpón ${DIFERENCIA_SUPUESTA}\u00a0°C más caliente que afuera; si anotas la máxima del galpón, aprende cuánto sube el tuyo.`}{' '}
        Pronóstico de Open-Meteo{ubicacion.nombre ? ` para ${ubicacion.nombre}` : ''}.
      </p>
    </section>
  )
}

/**
 * Sin ubicación, se pregunta una vez dónde está la granja. Va debajo de las
 * alertas: es para el futuro y no debe tapar lo de hoy. La hoja se abre aquí
 * mismo, sin ir a Ajustes.
 */
export function PreguntarUbicacion() {
  const { ubicacion } = useSettings()
  const activos = useLotes('activo')
  const [abierta, setAbierta] = useState(false)
  const [no, setNo] = useState(() => {
    try {
      return Number(localStorage.getItem(NO_PREGUNTAR) ?? 0) > Date.now()
    } catch {
      return false
    }
  })
  // La hoja queda fuera de la pregunta: al guardar, la pregunta se va y la hoja
  // se cierra con su animación, no de golpe.
  const hoja = <UbicacionSheet open={abierta} onClose={() => setAbierta(false)} />
  if (no || ubicacion || !activos?.length) return hoja
  return (
    <>
      <section aria-label="Dónde está la granja" className="mt-7 rounded-xl2 border border-line bg-paper-raised p-4">
        <h2 className="text-balance font-display text-base font-semibold">¿Dónde está la granja?</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
          Dilo una vez y la app te avisa un día antes si viene calor peligroso para tus pollos, con lo que hay que
          preparar.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="soft" onClick={() => setAbierta(true)}>
            Decir dónde está
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              try {
                localStorage.setItem(NO_PREGUNTAR, String(Date.now() + 30 * 86_400_000))
              } catch {
                // Sin dónde guardarlo, vuelve a preguntar la próxima vez.
              }
              setNo(true)
            }}
          >
            Ahora no
          </Button>
        </div>
      </section>
      {hoja}
    </>
  )
}
