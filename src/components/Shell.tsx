import { useEffect, useState, useSyncExternalStore } from 'react'
import { clsx } from 'clsx'
import { Outlet, useBlocker, useLocation } from 'react-router-dom'
import { BottomNav } from './BottomNav'
import { BarraLateral } from './BarraLateral'
import { AtajosDeLaApp, HojaAtajos } from './Teclado'
import { useEscucharAtajos } from './atajos'
import { usePantallaAncha } from './usePantalla'
import { ConfirmHost, ToastHost } from './confirm'
import { cerrarHojaDeArriba, hayHojaAbierta, suscribirHojas } from './hojasAbiertas'
import { ponerVersionNueva, suscribirVersionNueva, versionNueva } from '../lib/actualizacion'
import { useLeerPendientes } from './useFacturas'
import { EnlaceDeGranja } from './Granja'

export function Shell() {
  const { pathname } = useLocation()
  // En la computadora: la barra a la izquierda en vez de la de abajo.
  const ancha = usePantallaAncha()
  const [teclas, setTeclas] = useState(false)
  // Las facturas que se tomaron sin señal se leen solas cuando vuelve.
  useLeerPendientes()
  useEscucharAtajos()
  return (
    <div className="lg:flex">
      {ancha && <BarraLateral onAtajos={() => setTeclas(true)} />}
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper sm:border-x sm:border-line lg:mx-0 lg:min-w-0 lg:max-w-none lg:flex-1 lg:border-x-0">
        <main
          key={pathname}
          className="flex-1 px-5 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-[calc(7rem+env(safe-area-inset-bottom))] lg:px-10 lg:pb-16 lg:pt-6"
        >
          <div className={clsx('lg:mx-auto', anchoDe(pathname))}>
            <Outlet />
          </div>
        </main>
        {!ancha && <BottomNav />}
        <AtajosDeLaApp onAyuda={() => setTeclas(true)} />
        <HojaAtajos open={teclas} onClose={() => setTeclas(false)} />
        <ConfirmHost />
        <ToastHost />
        <AtrasCierraLaHoja />
        <AvisoVersionNueva />
        <EnlaceDeGranja />
      </div>
    </div>
  )
}

// En la computadora, lo que se mira de un vistazo va a lo ancho; lo que se
// llena o se lee de arriba abajo, en una columna cómoda: a lo ancho de la
// pantalla, un renglón de una casilla quedaba con el número a un metro del nombre.
function anchoDe(pathname: string): string {
  if (pathname === '/' || pathname === '/lotes' || pathname === '/reportes' || pathname === '/tablas')
    return 'lg:max-w-6xl'
  return 'lg:max-w-2xl'
}

// Llegó una versión nueva y todavía no hubo un momento para ponerla sola —se
// pone al salir de la app o al abrirla, nunca con una hoja abierta—: mientras,
// se pone con un toque.
function AvisoVersionNueva() {
  const hay = useSyncExternalStore(suscribirVersionNueva, versionNueva)
  if (!hay) return null
  return (
    <div
      className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:bottom-6 lg:left-60 xl:left-64"
    >
      <div
        role="status"
        className="flex w-full max-w-md items-center justify-between gap-3 rounded-2xl bg-ink py-2 pl-4 pr-2 text-sm text-paper-raised shadow-pop"
      >
        <span>Hay una versión nueva de la app.</span>
        <button
          type="button"
          onClick={ponerVersionNueva}
          className="h-11 shrink-0 rounded-full bg-forest-600 px-4 font-semibold text-paper-raised"
        >
          Actualizar
        </button>
      </div>
    </div>
  )
}

// Con una hoja abierta, el botón Atrás del teléfono la cierra y se queda en la
// pantalla, como en cualquier app. Antes salía de la pantalla con la hoja.
function AtrasCierraLaHoja() {
  const abierta = useSyncExternalStore(suscribirHojas, hayHojaAbierta)
  const blocker = useBlocker(({ historyAction }) => abierta && historyAction === 'POP')
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    cerrarHojaDeArriba()
    blocker.reset()
  }, [blocker])
  return null
}
