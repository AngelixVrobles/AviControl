import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LoteCard } from '../components/LoteCard'
import { Button, EmptyState, Pestanas, Seccion } from '../components/ui'
import { IconPlus, IconPollito } from '../components/icons'
import { useResumen } from '../lib/hooks'

type Filtro = 'activo' | 'cerrado' | 'todos'

export function Lotes() {
  const [filtro, setFiltro] = useState<Filtro>('activo')
  const resumen = useResumen(filtro, { compartidos: true })
  const todos = resumen ?? []
  const lista = todos.filter((d) => !d.lote.compartido)
  const compartidos = todos.filter((d) => d.lote.compartido)

  return (
    <div className="animate-rise pt-3">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold">Ciclos</h1>
        <Link
          to="/lotes/nuevo"
          className="inline-flex items-center gap-1.5 rounded-full bg-forest-600 px-4 py-2.5 text-sm font-semibold text-paper-raised transition active:scale-95"
        >
          <IconPlus width={18} height={18} strokeWidth={2.2} />
          Nuevo
        </Link>
      </div>

      <Pestanas
        className="mt-4 lg:max-w-md"
        etiqueta="Qué ciclos ver"
        valor={filtro}
        onCambio={setFiltro}
        opciones={[
          { id: 'activo', label: 'Activos' },
          { id: 'cerrado', label: 'Cerrados' },
          { id: 'todos', label: 'Todos' },
        ]}
      />

      {/* En la computadora, en cuadrícula: a lo ancho, una tarjeta tenía las cifras a un palmo del nombre. */}
      <div className="mt-4 space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 2xl:grid-cols-3">
        {/* Mientras carga, el hueco de la tarjeta: «Sin ciclos» por un instante asustaba. */}
        {resumen == null ? (
          <div role="status" aria-label="Cargando" className="h-36 animate-pulse rounded-xl2 bg-paper-sunken" />
        ) : lista.length === 0 && compartidos.length === 0 ? (
          <EmptyState
            className="lg:col-span-full"
            icon={<IconPollito width={28} height={28} />}
            title="Sin ciclos en esta vista"
            text="Cambia el filtro o crea un ciclo nuevo para empezar."
            action={
              <Link to="/lotes/nuevo">
                <Button>Nuevo ciclo</Button>
              </Link>
            }
          />
        ) : (
          lista.map((d, i) => (
            <div key={d.lote.id} className="animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
              <LoteCard data={d} />
            </div>
          ))
        )}
      </div>

      {compartidos.length > 0 && (
        <>
          <Seccion
            className="mb-3 mt-8"
            etiqueta="Compartidos contigo"
            nota="Ciclos que te mandó un socio: los ves, no los cambias, y no entran en tus cuentas."
          />
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 2xl:grid-cols-3">
            {compartidos.map((d) => (
              <LoteCard key={d.lote.id} data={d} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
