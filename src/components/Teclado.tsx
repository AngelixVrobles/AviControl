import { clsx } from 'clsx'
import { useNavigate } from 'react-router-dom'
import { useAnotar } from './Anotar'
import { useAtajos } from './atajos'
import { Tecla } from './BarraLateral'
import { SECCIONES } from './secciones'
import { Sheet } from './ui'

// Las teclas de toda la app. En un ciclo, las de anotar las toma el ciclo.
export function AtajosDeLaApp({ onAyuda }: { onAyuda: () => void }) {
  const nav = useNavigate()
  const { anotar, hoja } = useAnotar()
  useAtajos(
    {
      r: () => anotar('registro'),
      p: () => anotar('pesaje'),
      g: () => anotar('gasto'),
      v: () => anotar('ingreso'),
      n: () => nav('/lotes/nuevo'),
      '?': onAyuda,
      ...Object.fromEntries(SECCIONES.map((s, i) => [String(i + 1), () => nav(s.to)])),
    },
    { pantalla: false },
  )
  return hoja
}

const ANOTAR: [string, string][] = [
  ['R', 'El día: bajas, alimento y peso'],
  ['P', 'Un pesaje'],
  ['G', 'Un gasto'],
  ['V', 'Una venta'],
  ['N', 'Un ciclo nuevo'],
]

const EN_LA_VENTANA: [string, string][] = [
  ['Tab', 'Pasar a la casilla siguiente'],
  ['Enter', 'Guardar'],
  ['Esc', 'Cerrar sin guardar'],
]

export function HojaAtajos({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Teclas de la computadora">
      <p className="text-sm leading-relaxed text-ink-soft">
        Una letra, sin nada más, cuando no estás escribiendo en una casilla. Dentro de un ciclo, anotan en ese
        ciclo; fuera, preguntan en cuál.
      </p>
      <Grupo titulo="Anotar" filas={ANOTAR} />
      <Grupo titulo="Ir a" filas={SECCIONES.map((s, i) => [String(i + 1), s.label])} columnas />
      <Grupo titulo="En una ventana" filas={EN_LA_VENTANA} />
      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        La tecla <span className="font-semibold">?</span> abre esta lista.
      </p>
    </Sheet>
  )
}

function Grupo({ titulo, filas, columnas }: { titulo: string; filas: [string, string][]; columnas?: boolean }) {
  return (
    <section className="mt-5">
      <h3 className="text-xs font-semibold uppercase tracking-widest text-ink-faint">{titulo}</h3>
      <dl
        className={clsx(
          'mt-2 rounded-xl2 border border-line bg-paper-raised',
          columnas ? 'grid grid-cols-2 gap-x-2 py-1' : 'divide-y divide-line',
        )}
      >
        {filas.map(([tecla, que]) => (
          <div key={tecla} className={clsx('flex items-center gap-3 px-4', columnas ? 'py-1.5' : 'py-2.5')}>
            <dt className={clsx('shrink-0', columnas ? 'w-8' : 'w-14')}>
              <Tecla>{tecla}</Tecla>
              <span className="sr-only">{tecla}</span>
            </dt>
            <dd className="text-sm">{que}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
