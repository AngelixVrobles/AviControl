import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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

const NO_PREGUNTAR = 'avicontrol.ubicacionNo'

// En Inicio, el calor que viene: el día antes, con lo que hay que preparar y
// las horas sin comida. Sin ubicación, se pregunta una vez dónde está la granja.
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

  if (!activos?.length) return null
  if (!ubicacion) return <PreguntarUbicacion />
  if (!pronostico || !registros) return null

  const dif = diferenciaDelGalpon(registros, pronostico.maximas)
  const c = calorQueViene(pronostico, activos, dif, { fecha: hoy, hora: new Date().getHours() })
  if (!c) return null

  const cuando = c.cuando === 'mañana' ? `Mañana, ${fechaLarga(c.fecha).replace(',', '')},` : 'Hoy'
  return (
    <section
      aria-label="Calor que viene"
      className="mt-7 rounded-xl2 border border-clay/30 border-l-4 border-l-clay bg-clay-tint p-4 text-clay-text"
    >
      <h2 className="font-display text-base font-semibold">{cuando} viene calor peligroso</h2>
      <p className="mt-1 text-sm leading-relaxed">
        Afuera llega a {num(c.afueraC)} °C a {horaEnPalabras(c.hora)}; en el galpón, unos {num(c.galponC)} °C.
      </p>
      {c.ciclos.map((x) => (
        <p key={x.lote.id} className="mt-2 text-sm leading-relaxed">
          {activos.length > 1 && <span className="font-semibold">{x.lote.nombre}, día {num(x.juicio.dia)}: </span>}
          {queHacer(x, c.cuando)}
        </p>
      ))}
      <p className="mt-2 text-xs leading-relaxed opacity-80">
        {dif.dias
          ? `Tu galpón anda ${num(dif.grados, 1)} °C por encima de afuera, según ${num(dif.dias)} días anotados.`
          : `Se cuenta el galpón ${DIFERENCIA_SUPUESTA} °C por encima de afuera; anota la máxima del galpón y la app aprende la del tuyo.`}{' '}
        Pronóstico de Open-Meteo{ubicacion.nombre ? ` para ${ubicacion.nombre}` : ''}.
      </p>
    </section>
  )
}

function PreguntarUbicacion() {
  const [no, setNo] = useState(() => {
    try {
      return Number(localStorage.getItem(NO_PREGUNTAR) ?? 0) > Date.now()
    } catch {
      return false
    }
  })
  if (no) return null
  return (
    <section aria-label="Dónde está la granja" className="mt-7 rounded-xl2 border border-line bg-paper-raised p-4">
      <h2 className="font-display text-base font-semibold">¿Dónde está la granja?</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">
        Dímelo una vez y te aviso un día antes si viene calor peligroso para tus pollos, con lo que hay que preparar.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to="/ajustes#ubicacion">
          <Button variant="soft">Decirlo</Button>
        </Link>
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
  )
}
