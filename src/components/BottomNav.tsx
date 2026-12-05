import { clsx } from 'clsx'
import { NavLink } from 'react-router-dom'
import { IconChart, IconGear, IconHome, IconLapiz, IconPollito } from './icons'
import { useAnotar } from './Anotar'

const items = [
  { to: '/', label: 'Inicio', Icon: IconHome, end: true },
  { to: '/lotes', label: 'Ciclos', Icon: IconPollito, end: false },
  { to: '/reportes', label: 'Reportes', Icon: IconChart, end: false },
  { to: '/ajustes', label: 'Ajustes', Icon: IconGear, end: false },
]

// En la computadora no va: ahí está la barra de la izquierda.
export function BottomNav() {
  const { anotar, hoja } = useAnotar()

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper safe-b lg:hidden">
      <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2 pb-1 pt-1.5">
        {items.slice(0, 2).map((it) => (
          <Tab key={it.to} {...it} />
        ))}
        <div className="flex flex-col items-center">
          <button
            onClick={() => anotar('registro')}
            className="grid h-14 w-14 -translate-y-3 place-items-center rounded-full bg-forest-600 text-paper-raised shadow-pop transition active:scale-90"
            aria-label="Registrar día"
          >
            <IconLapiz width={24} height={24} />
          </button>
          <span className="-mt-1.5 text-xs font-semibold text-forest-600">Registrar</span>
        </div>
        {items.slice(2).map((it) => (
          <Tab key={it.to} {...it} />
        ))}
      </div>
      {hoja}
    </nav>
  )
}

function Tab({
  to,
  label,
  Icon,
  end,
}: {
  to: string
  label: string
  Icon: typeof IconHome
  end: boolean
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        clsx(
          'flex flex-col items-center gap-1 py-2 text-xs font-medium transition',
          isActive ? 'text-forest-600' : 'text-ink-faint',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            width={23}
            height={23}
            strokeWidth={2}
            className={clsx('transition-transform', isActive && 'scale-110')}
          />
          {label}
        </>
      )}
    </NavLink>
  )
}
