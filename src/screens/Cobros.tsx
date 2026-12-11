import { useState } from 'react'
import { clsx } from 'clsx'
import type { Ingreso } from '../db/schema'
import { useLoteData, usePorCobrar } from '../lib/hooks'
import { desdeHace, fecha, money, num, plural } from '../lib/format'
import type { CompradorQueDebe, VentaPorCobrar } from '../lib/cobros'
import { mensajeCobro } from '../lib/whatsapp'
import { claveNombre } from '../lib/rd'
import { Banda, EmptyState, Seccion } from '../components/ui'
import { IconBack, IconMoney } from '../components/icons'
import { CobroSheet, IngresoSheet, WhatsAppSheet } from '../components/sheets'
import { useVolver } from '../components/useVolver'

// Lo que te deben de las ventas a crédito: por comprador, el que más debe
// primero, y en cada uno la venta más vieja primero, que es la que hay que ir
// a cobrar. Tocar una venta abre el cobro, y desde ahí se corrige la venta.
export function Cobros() {
  const volver = useVolver('/')
  const resumen = usePorCobrar()
  // La venta queda elegida mientras la hoja se cierra, para que no se vacíe.
  const [venta, setVenta] = useState<VentaPorCobrar>()
  const [hoja, setHoja] = useState<'cobro' | 'venta' | 'whatsapp' | null>(null)
  // El comprador al que se le escribe, por nombre: su cuenta se lee de la
  // lista de ahora, que cambia si paga mientras tanto.
  const [aQuien, setAQuien] = useState<string>()

  if (!resumen) return <div className="pt-10 text-center text-ink-faint">Cargando…</div>

  // La venta como está ahora: al corregirle el precio cambia lo que falta, y
  // la hoja del cobro tiene que decir lo nuevo. Si con la corrección quedó
  // pagada, ya no está en la lista y se queda la de antes.
  const actual =
    resumen.compradores.flatMap((c) => c.ventas).find((v) => v.ingreso.id === venta?.ingreso.id) ?? venta
  const comprador = resumen.compradores.find((c) => c.comprador === aQuien)

  return (
    <div className="animate-rise">
      <header className="flex items-center gap-3 py-4">
        <button
          onClick={volver}
          className="grid h-11 w-11 place-items-center rounded-full bg-paper-sunken"
          aria-label="Volver"
        >
          <IconBack width={22} height={22} />
        </button>
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold leading-tight">Te deben</h1>
          <p className="text-sm text-ink-soft tnum">
            {resumen.total >= 1
              ? `${money(resumen.total)} · ${num(resumen.ventas)} ${plural(resumen.ventas, 'venta', 'ventas')} a crédito`
              : 'Ventas a crédito'}
          </p>
        </div>
      </header>

      {resumen.compradores.length === 0 ? (
        <EmptyState
          icon={<IconMoney width={28} height={28} />}
          title="Nadie te debe"
          text="Cuando vendas a crédito, aquí verás quién te debe y desde cuándo."
        />
      ) : (
        resumen.compradores.map((c) => (
          <div key={c.comprador}>
            <Seccion
              className="mb-3 mt-6"
              etiqueta={c.comprador}
              titulo={money(c.total)}
              nota={`Te debe ${desdeHace(c.masVieja)}.`}
              accion={
                <button
                  type="button"
                  onClick={() => {
                    setAQuien(c.comprador)
                    setHoja('whatsapp')
                  }}
                  className="-mx-2 -my-3 shrink-0 px-2 py-3 text-sm font-semibold text-forest-600 hover:underline"
                >
                  Cobrar por WhatsApp
                </button>
              }
            />
            <Banda className="divide-y divide-line">
              {c.ventas.map((v) => (
                <button
                  key={v.ingreso.id}
                  onClick={() => {
                    setVenta(v)
                    setHoja('cobro')
                  }}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm transition active:bg-paper-sunken"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{v.lote?.nombre ?? 'Venta'}</div>
                    <div className="text-xs text-ink-faint tnum">
                      {fecha(v.ingreso.fecha)} · vendido {money(v.ingreso.monto)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tnum">
                    <div className="font-display font-semibold">{money(v.pendiente)}</div>
                    <div
                      className={clsx(
                        'text-xs font-medium',
                        v.dias > 15 ? 'text-clay-text' : 'text-forest-600',
                      )}
                    >
                      Cobrar →
                    </div>
                  </div>
                </button>
              ))}
            </Banda>
          </div>
        ))
      )}

      <CobroSheet
        ingreso={actual?.ingreso}
        lote={actual?.lote}
        open={hoja === 'cobro'}
        onClose={() => setHoja(null)}
        onCorregir={
          actual?.ingreso.tipo === 'aves' && actual.lote ? () => setHoja('venta') : undefined
        }
      />
      {comprador && <CobrarPorWhatsApp comprador={comprador} open={hoja === 'whatsapp'} onClose={() => setHoja(null)} />}
      <CorregirVenta
        venta={actual?.ingreso}
        open={hoja === 'venta'}
        onClose={() => setHoja(null)}
        onCobrar={() => setHoja('cobro')}
      />
    </div>
  )
}

// La cuenta del comprador, escrita para mandársela. Su número se recuerda por
// su nombre; uno sin nombre no tiene dónde guardarse.
function CobrarPorWhatsApp({
  comprador: c,
  open,
  onClose,
}: {
  comprador: CompradorQueDebe
  open: boolean
  onClose: () => void
}) {
  const sinNombre = c.comprador === 'Sin nombre'
  return (
    <WhatsAppSheet
      open={open}
      onClose={onClose}
      titulo={sinNombre ? 'Cobrar por WhatsApp' : `Cobrarle a ${c.comprador}`}
      mensaje={mensajeCobro(c)}
      etiquetaTel={sinNombre ? 'WhatsApp del comprador' : `WhatsApp de ${c.comprador}`}
      recordar={sinNombre ? [] : [claveNombre(c.comprador)]}
    />
  )
}

// La venta se corrige aquí mismo, con las cuentas de su ciclo: las aves que
// hay, el retiro, los cobros que ya se hicieron.
function CorregirVenta({
  venta,
  open,
  onClose,
  onCobrar,
}: {
  venta?: Ingreso
  open: boolean
  onClose: () => void
  onCobrar: () => void
}) {
  const data = useLoteData(venta?.loteId)
  if (!data || !venta) return null
  return (
    <IngresoSheet
      lote={data.lote}
      metrics={data.metrics}
      registros={data.registros}
      gastos={data.gastos}
      ingresos={data.ingresos}
      aplicaciones={data.aplicaciones}
      open={open}
      onClose={onClose}
      editar={venta}
      onCobrar={onCobrar}
    />
  )
}
