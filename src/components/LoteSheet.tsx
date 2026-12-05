import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, type Lote, type Socio } from '../db/schema'
import { borrarCiclo } from '../db/ciclo'
import { diasEntre, enumerar, fecha, money, num, sumarDias } from '../lib/format'
import { useSettings } from '../lib/hooks'
import { galponDe, galponesOcupados, galponInicial, nombreDeGalpon, nombresGalpones } from '../lib/galpones'
import { repartido } from '../lib/reparto'
import { errorDiaVenta, errorNegativo, erroresLote, type LimitesLote } from '../lib/lote'
import { sociosParaGuardar } from '../lib/sociedad'
import { diaParaPeso } from '../lib/standards'
import { confirmar, toast } from './confirm'
import { EditorSocios } from './Socios'
import { DatosRecibo } from './Recibo'
import { reciboParaGuardar } from '../lib/arranque'
import { useEnvio } from './useEnvio'
import { Button, DangerButton, Field, Input, Select, Sheet } from './ui'

export interface ContenidoCiclo {
  registros: number
  gastos: number
  ventas: number
  pesajes: number
  aplicaciones: number
  entregas: number
}

// Corregir el ciclo después de crearlo —la fecha, los pollitos, lo que
// costaron, el peso al que se piensa vender— o borrarlo con todo lo suyo. Antes
// un error al crearlo obligaba a hacerlo de nuevo, y el ciclo malo se quedaba.
export function EditarLoteSheet({
  lote,
  limites,
  contenido,
  open,
  onClose,
}: {
  lote: Lote
  limites: LimitesLote
  contenido: ContenidoCiclo
  open: boolean
  onClose: () => void
}) {
  // Cada vez que se abre es un formulario nuevo, aunque se abra mientras la
  // hoja todavía se está cerrando: antes volvía lo que se había descartado, y
  // después de guardar el botón se quedaba apagado.
  const [vez, setVez] = useState(0)
  const [abierta, setAbierta] = useState(open)
  if (open !== abierta) {
    setAbierta(open)
    if (open) setVez((v) => v + 1)
  }
  return (
    <Sheet open={open} onClose={onClose} title="Corregir el ciclo">
      {/* El formulario nace al abrir la hoja: así toma el ciclo tal como está y
          no se reinicia si algo cambia en la base mientras se escribe. */}
      <FormLote key={vez} lote={lote} limites={limites} contenido={contenido} onClose={onClose} />
    </Sheet>
  )
}

const aTexto = (v: number | undefined) => (v != null && v > 0 ? String(v) : '')

function FormLote({
  lote,
  limites,
  contenido,
  onClose,
}: {
  lote: Lote
  limites: LimitesLote
  contenido: ContenidoCiclo
  onClose: () => void
}) {
  const nav = useNavigate()
  const settings = useSettings()
  // El formulario nace con la hoja abierta: un guardado por cada vez que se abre.
  const { ocupado, enviar } = useEnvio()
  const sociosAntes = lote.socios?.length ?? 0
  const [nombre, setNombre] = useState(lote.nombre)
  const [fechaInicio, setFechaInicio] = useState(lote.fechaInicio)
  // Cerrado, el día en que salió el último pollo también se corrige.
  const cerrado = lote.estado === 'cerrado'
  const [fechaCierre, setFechaCierre] = useState(lote.fechaCierre ?? '')
  const [cantidad, setCantidad] = useState(String(lote.cantidadInicial))
  const [costo, setCosto] = useState(aTexto(lote.costoInicial))
  const [precioQuintal, setPrecioQuintal] = useState(aTexto(lote.precioQuintal))
  const [precioLb, setPrecioLb] = useState(aTexto(lote.precioVentaLb))
  const [pesoVenta, setPesoVenta] = useState(aTexto(lote.pesoObjetivoLb))
  // El día de venta propio; vacío, el de Ajustes o cuando lleguen al peso.
  const [diaVenta, setDiaVenta] = useState(lote.diaVenta ? String(lote.diaVenta) : '')
  const [enSociedad, setEnSociedad] = useState(sociosAntes >= 2)
  const [socios, setSocios] = useState<Socio[]>(
    sociosAntes >= 2
      ? lote.socios!.map((s) => ({ ...s }))
      : [
          { nombre: 'Yo', pct: 50 },
          { nombre: 'Socio', pct: 50 },
        ],
  )
  const [pagoAves, setPagoAves] = useState(
    lote.costoInicialPagadoPor != null ? String(lote.costoInicialPagadoPor) : '',
  )
  const [notas, setNotas] = useState(lote.notas ?? '')
  const [incubadora, setIncubadora] = useState(lote.incubadora ?? '')
  const [pesoLlegada, setPesoLlegada] = useState(aTexto(lote.pesoLlegadaG))
  const [muertosLlegada, setMuertosLlegada] = useState(aTexto(lote.muertosLlegada))
  const varios = settings.galpones.length > 1
  const [galponId, setGalponId] = useState(() => galponDe(lote, settings)?.id ?? '')
  // Con la pollada repartida, el galpón donde llegaron no se cambia aquí: los
  // movimientos salen de él, y cambiarlo los dejaría sin aves que mover.
  const enVarios = repartido(lote)

  const cantidadNum = Number(cantidad) || 0
  const costoNum = Number(costo) || 0
  const pesoNum = Number(pesoVenta) || 0
  const errores = erroresLote(
    {
      fechaInicio,
      cantidad: cantidadNum,
      muertosLlegada: Number(muertosLlegada) || 0,
      ...(cerrado ? { fechaCierre } : {}),
    },
    limites,
  )
  const negativos = {
    costo: errorNegativo(costo),
    quintal: errorNegativo(precioQuintal),
    precio: errorNegativo(precioLb),
    peso: errorNegativo(pesoVenta),
    dia: diaVenta !== '' ? errorDiaVenta(Number(diaVenta)) : undefined,
  }
  const valido =
    !errores.fechaInicio &&
    !errores.fechaCierre &&
    !errores.cantidad &&
    !errores.muertosLlegada &&
    !Object.values(negativos).some(Boolean)
  const pesoQueRige = pesoNum > 0 ? pesoNum : settings.pesoObjetivoLb

  async function guardar() {
    const guardados = enSociedad
      ? sociosParaGuardar(socios, pagoAves !== '' ? Number(pagoAves) : undefined, sociosAntes)
      : null
    // Con menos de dos socios no hay sociedad que llevar.
    const reparto = guardados && guardados.socios.length >= 2 ? guardados : null

    // Quitar la sociedad borraba los socios sin avisar: las entregas se
    // quedaban guardadas pero sin pantalla donde verlas ni corregirlas, y los
    // gastos seguían a nombre de un socio que ya no existía. Ahora se avisa, y
    // las entregas se van y lo pagado o cobrado por cada uno pasa a ser común.
    const quitaSociedad = sociosAntes >= 2 && !reparto
    let limpiar: (() => Promise<void>) | undefined
    if (quitaSociedad) {
      const [entregas, gastos, ingresos] = await Promise.all([
        db.entregas.where('loteId').equals(lote.id).toArray(),
        db.gastos.where('loteId').equals(lote.id).toArray(),
        db.ingresos.where('loteId').equals(lote.id).toArray(),
      ])
      const aNombre =
        gastos.filter((g) => g.pagadoPor != null).length +
        ingresos.filter((i) => i.recibidoPor != null || (i.cobros ?? []).some((c) => c.recibidoPor != null))
          .length +
        (lote.costoInicialPagadoPor != null ? 1 : 0)
      if (entregas.length || aNombre) {
        const ok = await confirmar({
          titulo: 'Quitar la sociedad',
          mensaje: [
            entregas.length === 1
              ? 'Se borra la entrega entre socios.'
              : entregas.length > 1
                ? `Se borran las ${num(entregas.length)} entregas entre socios.`
                : '',
            aNombre ? 'Lo que pagó o cobró cada socio pasa a ser común.' : '',
          ]
            .filter(Boolean)
            .join(' '),
          confirmar: 'Quitar la sociedad',
          peligro: true,
        })
        if (!ok) return false
        limpiar = async () => {
          await db.entregas.bulkDelete(entregas.map((e) => e.id))
          for (const g of gastos) if (g.pagadoPor != null) await db.gastos.update(g.id, { pagadoPor: undefined })
          for (const i of ingresos)
            if (i.recibidoPor != null || (i.cobros ?? []).some((c) => c.recibidoPor != null))
              await db.ingresos.update(i.id, {
                recibidoPor: undefined,
                cobros: i.cobros?.map((c) => ({ ...c, recibidoPor: undefined })),
              })
        }
      }
    }

    await db.transaction('rw', [db.lotes, db.entregas, db.gastos, db.ingresos], async () => {
      await limpiar?.()
      await db.lotes.update(lote.id, {
        nombre: nombre.trim() || lote.nombre,
        fechaInicio,
        // Con el cierre corregido, lo que se guardó al cerrar dice el día de
        // venta que fue.
        ...(cerrado && fechaCierre
          ? {
              fechaCierre,
              cierre: lote.cierre
                ? { ...lote.cierre, diaVenta: diasEntre(fechaInicio, fechaCierre) }
                : undefined,
            }
          : {}),
        cantidadInicial: cantidadNum,
        costoInicial: costoNum,
        precioQuintal: Number(precioQuintal) > 0 ? Number(precioQuintal) : undefined,
        precioVentaLb: Number(precioLb) > 0 ? Number(precioLb) : undefined,
        pesoObjetivoLb: pesoNum > 0 ? pesoNum : undefined,
        // Vacío se queda como estaba si era «por peso» a propósito (0).
        diaVenta: diaVenta !== '' ? Number(diaVenta) : lote.diaVenta === 0 ? 0 : undefined,
        socios: reparto?.socios,
        costoInicialPagadoPor: reparto && costoNum > 0 ? reparto.pagador : undefined,
        galponId: varios && !enVarios ? galponId || undefined : lote.galponId,
        ...reciboParaGuardar(incubadora, pesoLlegada, muertosLlegada),
        notas: notas.trim() || undefined,
      })
    })
    toast('Ciclo corregido.')
    onClose()
  }

  async function borrar() {
    const partes = [
      [contenido.registros, 'día anotado', 'días anotados'],
      [contenido.gastos, 'gasto', 'gastos'],
      [contenido.ventas, 'venta', 'ventas'],
      [contenido.pesajes, 'pesaje', 'pesajes'],
      [contenido.aplicaciones, 'vacuna o medicina', 'vacunas y medicinas'],
      [contenido.entregas, 'entrega entre socios', 'entregas entre socios'],
    ] as const
    const lista = enumerar(partes)
    const con = lista ? ` con ${lista}` : ''
    const ok = await confirmar({
      titulo: `Borrar ${lote.nombre}`,
      mensaje: `Se borra el ciclo${con}. No se puede deshacer: si lo quieres guardar, haz antes un respaldo en Ajustes. Las deudas de la granja no se tocan.`,
      confirmar: 'Borrar el ciclo',
      peligro: true,
    })
    if (!ok) return
    try {
      await borrarCiclo(lote.id)
    } catch {
      toast('No se pudo borrar. El ciclo sigue como estaba.')
      return
    }
    toast('Ciclo borrado.')
    nav('/lotes', { replace: true })
  }

  return (
    <div className="space-y-5">
      <Field label="Nombre del ciclo">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={lote.nombre} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha de inicio" error={errores.fechaInicio}>
          <Input
            type="date"
            value={fechaInicio}
            onChange={(e) => setFechaInicio(e.target.value)}
            aria-invalid={!!errores.fechaInicio}
          />
        </Field>
        {cerrado && (
          <Field
            label="Fecha de cierre"
            error={errores.fechaCierre}
            hint={
              fechaInicio && fechaCierre && !errores.fechaCierre
                ? `Duró ${num(diasEntre(fechaInicio, fechaCierre))} días.`
                : 'El día en que salió el último pollo.'
            }
          >
            <Input
              type="date"
              value={fechaCierre}
              min={fechaInicio}
              onChange={(e) => setFechaCierre(e.target.value)}
              aria-invalid={!!errores.fechaCierre}
            />
          </Field>
        )}
        <Field label="Nº de pollitos" error={errores.cantidad}>
          <Input
            type="number"
            inputMode="numeric"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            aria-invalid={!!errores.cantidad}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Lo que costaron" error={negativos.costo}
          hint={
            costoNum > 0 && cantidadNum > 0
              ? `${money(costoNum / cantidadNum, { decimales: 2 })} por pollito`
              : `Todos los pollitos, en ${settings.moneda}.`
          }
        >
          <Input
            type="number"
            inputMode="decimal"
            value={costo}
            onChange={(e) => setCosto(e.target.value)}
          />
        </Field>
        <Field label="Precio del quintal" hint="Alimento, 100 lb." error={negativos.quintal}>
          <Input
            type="number"
            inputMode="decimal"
            value={precioQuintal}
            onChange={(e) => setPrecioQuintal(e.target.value)}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Peso de venta"
          hint={`Cobb lo alcanza hacia el día ${diaParaPeso(pesoQueRige)}.`}
          error={negativos.peso}
        >
          <div className="relative">
            <Input
              type="number"
              inputMode="decimal"
              value={pesoVenta}
              onChange={(e) => setPesoVenta(e.target.value)}
              placeholder={num(settings.pesoObjetivoLb, 1)}
              className="pr-10"
            />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-faint">
              lb
            </span>
          </div>
        </Field>
        <Field
          label={settings.venta === 'arreglado' ? 'Precio por libra arreglada' : 'Precio por libra'}
          hint="Al que piensas vender."
          error={negativos.precio}
        >
          <Input
            type="number"
            inputMode="decimal"
            value={precioLb}
            onChange={(e) => setPrecioLb(e.target.value)}
          />
        </Field>
      </div>
      {!(pesoNum > 0) && (
        <p className="-mt-3 text-xs text-ink-faint">
          Vacío, el ciclo usa el peso de Ajustes ({num(settings.pesoObjetivoLb, 1)} lb).
        </p>
      )}
      <Field
        label="Día de venta"
        error={negativos.dia}
        hint={
          Number(diaVenta) > 0 && !negativos.dia
            ? `El ${fecha(sumarDias(fechaInicio, Number(diaVenta)))}: hasta ese día se cuentan el alimento y el pago de los empleados.`
            : settings.diaVenta && lote.diaVenta !== 0
              ? `Vacío, el de Ajustes: el día ${num(settings.diaVenta)}.`
              : `Vacío, cuando lleguen a ${num(pesoQueRige, 1)} lb.`
        }
      >
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={90}
          value={diaVenta}
          onChange={(e) => setDiaVenta(e.target.value)}
          placeholder="Opcional"
          aria-invalid={!!negativos.dia}
        />
      </Field>

      <DatosRecibo
        incubadora={incubadora}
        onIncubadora={setIncubadora}
        pesoG={pesoLlegada}
        onPesoG={setPesoLlegada}
        muertos={muertosLlegada}
        onMuertos={setMuertosLlegada}
        errorMuertos={errores.muertosLlegada}
      />

      {varios && !enVarios && (
        <Field label="Galpón">
          <Select value={galponId} onChange={(e) => setGalponId(e.target.value)}>
            {settings.galpones.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre}
              </option>
            ))}
            {/* Un ciclo cerrado en un galpón que ya se quitó sigue diciendo dónde estuvo. */}
            {settings.galponesQuitados
              .filter((g) => g.id === galponId)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre} (quitado)
                </option>
              ))}
          </Select>
        </Field>
      )}
      {enVarios && (
        <p className="rounded-xl bg-paper-sunken px-4 py-3 text-sm leading-relaxed text-ink-soft">
          Llegaron a {nombreDeGalpon(galponInicial(lote, settings), settings)} y están repartidas en{' '}
          {nombresGalpones(galponesOcupados(lote, settings), settings)}. Lo que se pasó de un galpón a otro se
          corrige en la ficha Galpón.
        </p>
      )}

      <EditorSocios
        titulo="Llevar en sociedad"
        nota={
          sociosAntes >= 2
            ? 'Los socios que ya tienen gastos o ventas no se quitan; se les cambia el nombre o la parte.'
            : 'Reparte gastos y ganancias entre socios.'
        }
        activo={enSociedad}
        onActivo={setEnSociedad}
        socios={socios}
        onSocios={(s) => {
          // Al quitar una fila los de abajo suben: el que pagó ya no sería el mismo.
          if (s.length < socios.length) setPagoAves('')
          setSocios(s)
        }}
        fijas={sociosAntes}
      >
        {costoNum > 0 && (
          <Field label="¿Quién pagó las aves?">
            <Select value={pagoAves} onChange={(e) => setPagoAves(e.target.value)}>
              <option value="">Común (según %)</option>
              {socios.map((s, i) => (
                <option key={i} value={i}>
                  {s.nombre.trim() || `Socio ${i + 1}`}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </EditorSocios>

      <Field label="Notas">
        <Input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Proveedor, galpón…" />
      </Field>

      <div className="space-y-2 pt-1">
        <Button data-guardar
          block
          disabled={!valido || ocupado}
          motivo={
            errores.fechaInicio ??
            errores.fechaCierre ??
            errores.cantidad ??
            errores.muertosLlegada ??
            (!valido ? 'Hay un número negativo.' : undefined)
          }
          onClick={enviar(guardar)}
        >
          Guardar cambios
        </Button>
        <DangerButton onClick={borrar}>Borrar este ciclo</DangerButton>
      </div>
    </div>
  )
}
