import { clsx } from 'clsx'
import { Link, NavLink } from 'react-router-dom'
import { IconComputadora, IconLapiz, IconTeclado, LogoAviControl } from './icons'
import { SECCIONES } from './secciones'
import { useAnotar } from './Anotar'
import { EstadoSincronia } from './Granja'
import { useConexion } from './useSincronia'
import { useSettings } from '../lib/hooks'

// La computadora: a la izquierda, siempre a mano, todo lo que en el teléfono
// está repartido entre la barra de abajo, Inicio y Reportes.

export function Tecla({ children, className }: { children: string; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={clsx(
        'inline-grid h-6 min-w-6 place-items-center rounded-md border border-line bg-paper-raised px-1.5 font-sans text-xs font-semibold not-italic text-ink-soft shadow-[0_1px_0_theme(colors.line)]',
        className,
      )}
    >
      {children}
    </kbd>
  )
}

export function BarraLateral({ onAtajos }: { onAtajos: () => void }) {
  const settings = useSettings()
  const conexion = useConexion()
  const { anotar, hoja } = useAnotar()

  return (
    <aside className="sticky top-0 flex h-dvh w-60 shrink-0 flex-col border-r border-line bg-paper-sunken/50 px-3 pb-4 pt-5 xl:w-64">
      <Link to="/" className="flex items-center gap-2.5 rounded-xl px-2 py-1">
        <LogoAviControl size={36} tile className="shrink-0 rounded-[8px] shadow-card" />
        <span className="min-w-0">
          <span className="block font-display text-lg font-semibold leading-tight">AviControl</span>
          <span className="block truncate text-xs text-ink-faint">{settings.granja}</span>
        </span>
      </Link>

      <button
        type="button"
        onClick={() => anotar('registro')}
        aria-keyshortcuts="R"
        className="mt-6 flex h-12 items-center gap-2.5 rounded-full bg-forest-600 pl-4 pr-2 font-semibold text-paper-raised shadow-card transition hover:bg-forest-700 active:scale-[0.98]"
      >
        <IconLapiz width={20} height={20} aria-hidden />
        <span className="flex-1 text-left">Anotar el día</span>
        <Tecla className="border-forest-500 bg-forest-700 text-forest-100 shadow-none dark:border-forest-200 dark:bg-forest-50 dark:text-forest-700">
          R
        </Tecla>
      </button>

      <nav aria-label="Secciones" className="mt-6 space-y-0.5">
        {SECCIONES.map(({ to, label, Icon, end }, i) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-keyshortcuts={String(i + 1)}
            className={({ isActive }) =>
              clsx(
                'group flex h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition',
                isActive
                  ? 'bg-paper-raised text-forest-700 shadow-card'
                  : 'text-ink-soft hover:bg-paper-raised/70 hover:text-ink',
              )
            }
          >
            <Icon width={20} height={20} aria-hidden className="shrink-0" />
            <span className="flex-1">{label}</span>
            <Tecla className="opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
              {String(i + 1)}
            </Tecla>
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-1 border-t border-line pt-3">
        {conexion ? (
          <Link to="/ajustes#sincronia" className="block rounded-xl px-3 py-2 transition hover:bg-paper-raised/70">
            <EstadoSincronia className="text-xs" />
          </Link>
        ) : (
          <Link
            to="/ajustes#sincronia"
            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-forest-600 transition hover:bg-paper-raised/70"
          >
            <IconComputadora width={18} height={18} aria-hidden className="shrink-0" />
            Conectar con el teléfono
          </Link>
        )}
        <button
          type="button"
          onClick={onAtajos}
          aria-keyshortcuts="?"
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-ink-soft transition hover:bg-paper-raised/70 hover:text-ink"
        >
          <IconTeclado width={18} height={18} aria-hidden className="shrink-0" />
          <span className="flex-1">Teclas</span>
          <Tecla>?</Tecla>
        </button>
      </div>
      {hoja}
    </aside>
  )
}
