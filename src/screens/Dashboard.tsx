import { useEffect, useState } from 'react'
import { clsx } from 'clsx'
import { Link, useNavigate } from 'react-router-dom'
import { AlertaChip } from '../components/AlertaChip'
import { porGravedad } from '../lib/alerts'
import { AnimatedNumber } from '../components/AnimatedNumber'
import { LoteCard } from '../components/LoteCard'
import type { LoteConMetrics } from '../lib/hooks'
import { Button, EmptyState, Seccion } from '../components/ui'
import { IconCheck, IconPollito, LogoAviControl } from '../components/icons'
import { alimentoEn, desdeHace, diaLocal, fecha, fechaLarga, hoyISO, money, num, pct, plural, porLb } from '../lib/format'
import { precioMinimoConjunto } from '../lib/precios'
import { sinAves } from '../lib/lote'
import { nombreGalpon } from '../lib/galpones'
import { useCuentaCerrados, useModoVenta, usePorCobrar, useResumen, useSettings } from '../lib/hooks'
import { valorHoy } from '../lib/venta'
import { diasSinRespaldo, tocaRecordarRespaldo } from '../lib/respaldo'
import { useRespaldo } from '../components/useRespaldo'
import { GastosDelMes } from '../components/GastosRepetidos'
import { CalorQueViene, PreguntarUbicacion } from '../components/CalorQueViene'
import { ListaNovedades } from '../components/Novedades'
import { AvisoInstalar } from '../components/Instalar'
import { leerNovedadesVistas, marcarNovedadesVistas, NOVEDADES, tocaNovedades } from '../lib/novedades'
import { FacturaSheet } from '../components/hojas/Factura'
import { useFacturasPorRevisar, useLecturaEnCurso } from '../components/useFacturas'
import { IconFactura } from '../components/icons'
import type { Factura } from '../db/schema'
import { ERROR_DE_CUENTA } from '../lib/claude'
import { seLeeSola } from '../db/factura'
import { ConectarEstaComputadora } from '../components/Granja'
import { useConexion } from '../components/useSincronia'
import { usePantallaAncha } from '../components/usePantalla'
import { esteAparato } from '../lib/aparato'

export function Dashboard() {
  const activos = useResumen('activo')
  const cerrados = useCuentaCerrados()
  const compartidos = useResumen('activo', { compartidos: 'solo' })
  const settings = useSettings()
  const conexion = useConexion()
  const ancha = usePantallaAncha()
  const [novedadesVistas, setNovedadesVistas] = useState(leerNovedadesVistas)
  const sinDatos = activos != null && cerrados === 0 && activos.length === 0

  // Quien estrena la app empieza con esta versión: lo nuevo no le dice nada.
  useEffect(() => {
    if (sinDatos && novedadesVistas == null) marcarNovedadesVistas()
  }, [sinDatos, novedadesVistas])

  if (!activos || cerrados == null) return <SkeletonHeader />

  const hoy = capitalizar(fechaLarga(hoyISO()))
  const novedades = tocaNovedades(novedadesVistas, activos.length + cerrados > 0) && (
    <section className="mt-6 rounded-xl2 border border-forest-200 bg-forest-50 p-4">
      <h2 className="mb-2 font-display text-base font-semibold text-forest-700">
        Lo nuevo de la versión {NOVEDADES.version}
      </h2>
      <ListaNovedades corta />
      <button
        type="button"
        onClick={() => {
          marcarNovedadesVistas()
          setNovedadesVistas(NOVEDADES.version)
        }}
        className="mt-2 block h-11 rounded-full bg-forest-600 px-5 text-sm font-semibold text-paper-raised transition active:scale-95"
      >
        Entendido
      </button>
    </section>
  )

  // Con la granja sincronizada esta semana, el servidor ya tiene una copia.
  const recordar =
    tocaRecordarRespaldo(settings.ultimoRespaldo, activos.length + cerrados > 0) &&
    !(conexion?.ultima && Date.now() - conexion.ultima < 7 * 86_400_000)

  const ciclosEnCurso = (
    <>
      <Seccion
        className="mt-8"
        etiqueta="Ciclos en curso"
        accion={
          <Link to="/lotes" className="-mx-2 -my-3 px-2 py-3 text-sm font-medium text-forest-600">
            Ver todos
          </Link>
        }
      />
      <div className="mt-3 space-y-3 2xl:grid 2xl:grid-cols-2 2xl:gap-3 2xl:space-y-0">
        {activos.map((d, i) => (
          <div key={d.lote.id} className="animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
            <LoteCard data={d} />
          </div>
        ))}
      </div>
    </>
  )

  return (
    // Sin ciclos en curso no hay columnas que llenar: en la computadora, al centro.
    <div className={clsx('animate-rise', activos.length === 0 && 'lg:mx-auto lg:max-w-2xl')}>
      <header className="flex items-center justify-between gap-4 pt-3">
        <div className="min-w-0">
          <p className="text-sm text-ink-soft">{settings.granja}</p>
          <h1 className="font-display text-xl font-semibold leading-tight">{hoy}</h1>
        </div>
        <LogoAviControl size={40} tile className="shrink-0 rounded-[9px] shadow-card lg:hidden" />
      </header>

      {activos.length === 0 ? (
        <div className="mt-6">
          {novedades}
          <FacturasEnEspera />
          <AvisoInstalar hayDatos={cerrados > 0} />
          <Compartidos lista={compartidos} />
          <EmptyState
            icon={<IconPollito width={28} height={28} />}
            title={cerrados ? 'No tienes ciclos en curso' : 'Aún no tienes ciclos'}
            text={
              cerrados
                ? `Cerraste ${cerrados === 1 ? 'tu último ciclo' : `${num(cerrados)} ciclos`}. El resultado está en Reportes; cuando recibas los pollitos, abre el siguiente.`
                : 'Crea tu primer ciclo de engorde para empezar a llevar el control.'
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/lotes/nuevo">
                  <Button>Crear ciclo</Button>
                </Link>
                {cerrados > 0 && (
                  <Link to="/reportes">
                    <Button variant="soft">Ver el resultado</Button>
                  </Link>
                )}
              </div>
            }
          />
          {sinDatos && <ConectarEstaComputadora />}
          <TeDeben />
          {recordar && <RecordarRespaldo ultimo={settings.ultimoRespaldo} />}
        </div>
      ) : ancha ? (
        // La computadora: lo del día y los ciclos a la izquierda; el dinero y
        // los avisos a la derecha, sin bajar a buscarlos.
        <div className="grid grid-cols-[minmax(0,1fr)_22rem] items-start gap-10 xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div className="min-w-0">
            <RegistroDeHoy activos={activos} />
            <CalorQueViene />
            <Alertas activos={activos} />
            <FacturasEnEspera />
            <GastosDelMes />
            <PreguntarUbicacion />
            {ciclosEnCurso}
            <Compartidos lista={compartidos} />
          </div>
          <aside className="min-w-0" aria-label="Dinero y avisos">
            <BloqueFinanciero activos={activos} precioMercado={settings.precioMercadoLb} arriba />
            <TeDeben />
            {recordar && <RecordarRespaldo ultimo={settings.ultimoRespaldo} />}
            <AvisoInstalar hayDatos />
            {/* A la derecha, donde sobra espacio: a la izquierda empujaba los ciclos hacia abajo. */}
            {novedades}
          </aside>
        </div>
      ) : (
        <>
          <RegistroDeHoy activos={activos} />

          <CalorQueViene />

          <Alertas activos={activos} />

          <FacturasEnEspera />

          <GastosDelMes />

          {/* Debajo de las alertas: arriba empujaba «no alcanza para mañana» bajo la barra. */}
          <PreguntarUbicacion />

          {/* Lo nuevo va después del día: arriba, a 320 px tapaba el registro de hoy. */}
          {novedades}

          <TeDeben />

          {recordar && <RecordarRespaldo ultimo={settings.ultimoRespaldo} />}

          <AvisoInstalar hayDatos />

          {ciclosEnCurso}

          <BloqueFinanciero activos={activos} precioMercado={settings.precioMercadoLb} />

          <Compartidos lista={compartidos} />
        </>
      )}
    </div>
  )
}

// Los ciclos que mandó un socio: para quien no lleva los datos, es lo que viene
// a ver. Van aparte y no entran en las cuentas de la granja.
function Compartidos({ lista }: { lista?: LoteConMetrics[] }) {
  if (!lista?.length) return null
  return (
    <section className="mb-6 mt-8 first:mt-0">
      <Seccion className="mb-3" etiqueta="Compartidos contigo" />
      <div className="space-y-3">
        {lista.map((d) => (
          <LoteCard key={d.lote.id} data={d} />
        ))}
      </div>
    </section>
  )
}

// Las facturas que esperan: leídas y sin revisar, o sin leer todavía porque no
// había señal. Se revisan aquí mismo; la hoja queda montada aunque la lista se
// vacíe al guardar, para que se cierre con su animación.
function FacturasEnEspera() {
  const facturas = useFacturasPorRevisar()
  const [abierta, setAbierta] = useState<string>()
  return (
    <>
      {!!facturas?.length && (
        <section className="mt-7">
          <Seccion
            className="mb-3"
            etiqueta={facturas.length === 1 ? 'Factura por revisar' : `${facturas.length} facturas por revisar`}
          />
          <div className="divide-y divide-line overflow-hidden rounded-xl2 border border-line bg-paper-raised">
            {facturas.map((f) => (
              <FilaFactura key={f.id} factura={f} onAbrir={() => setAbierta(f.id)} />
            ))}
          </div>
        </section>
      )}
      <FacturaSheet open={abierta != null} facturaId={abierta} onClose={() => setAbierta(undefined)} />
    </>
  )
}

function FilaFactura({ factura: f, onAbrir }: { factura: Factura; onAbrir: () => void }) {
  const leyendo = useLecturaEnCurso(f.id) != null
  const l = f.lectura
  const total = l ? (l.totalCorregido ?? l.total) : undefined
  const dia = diaLocal(new Date(f.creado))
  const cuando = dia === hoyISO() ? 'Tomada hoy' : `Tomada el ${fecha(dia)}`
  let estado: string
  let accion: string
  if (leyendo) {
    estado = 'Leyendo…'
    accion = 'Ver'
  } else if (f.estado === 'leida' && l) {
    const n = l.lineas.filter((x) => !x.tachada).length
    estado = [total != null && money(total, { decimales: 2 }), n > 0 && `${n} ${plural(n, 'renglón', 'renglones')}`]
      .filter(Boolean)
      .join(' · ') || cuando
    accion = 'Revisar'
  } else if (f.error && ERROR_DE_CUENTA.has(f.error)) {
    estado = 'No se pudo leer: revisa tu clave de la API'
    accion = 'Ver'
  } else if (f.error && !seLeeSola(f.error)) {
    estado = 'No se pudo leer'
    accion = 'Ver'
  } else {
    estado = f.error ? 'Sin señal: se lee cuando vuelva' : cuando
    accion = 'Leer'
  }
  return (
    <button
      type="button"
      onClick={onAbrir}
      className="flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-paper-sunken"
    >
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-forest-50 text-forest-600">
        <IconFactura width={20} height={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{l?.proveedor || 'Factura sin leer'}</span>
        <span className="block text-xs leading-snug text-ink-faint tnum">{estado}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-forest-600">{accion}</span>
    </button>
  )
}

// Lo vendido a crédito que no ha entrado, de todos los ciclos, con quién debe
// más y desde cuándo.
function TeDeben() {
  const r = usePorCobrar()
  if (!r || r.total < 1) return null
  const masVieja = Math.max(...r.compradores.map((c) => c.masVieja))
  return (
    <Link
      to="/cobros"
      className="mt-7 block rounded-xl2 border border-line bg-paper-raised p-4 transition active:scale-[0.99]"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-ink-soft">Te deben</span>
        <span className="font-display text-xl font-semibold tnum">{money(r.total)}</span>
      </div>
      <p className="mt-1 text-sm text-ink-soft tnum">
        {r.compradores.length === 1
          ? `${r.compradores[0].comprador} te debe ${desdeHace(masVieja)}`
          : `${num(r.compradores.length)} compradores · ${r.compradores[0].comprador} debe más · lo más viejo, ${desdeHace(masVieja)}`}
      </p>
    </Link>
  )
}

// Todo vive en el teléfono: si pasa una semana sin respaldo, Inicio lo dice y
// deja hacerlo ahí mismo, sin ir a Ajustes.
function RecordarRespaldo({ ultimo }: { ultimo: string | null }) {
  const { respaldar } = useRespaldo()
  const dias = diasSinRespaldo(ultimo)
  return (
    <section className="mt-7 rounded-xl2 border border-amber-line border-l-4 border-l-amber-400 bg-amber-tint p-4">
      <h2 className="font-display text-base font-semibold text-amber-text">
        {dias == null ? 'Nunca has respaldado tus datos' : `Hace ${num(dias)} días del último respaldo`}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-amber-text">
        Viven solo en {esteAparato()}. Guarda el respaldo fuera: WhatsApp, el correo o Drive.
      </p>
      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={respaldar}
          className="rounded-full bg-forest-600 px-5 py-2.5 text-sm font-semibold text-paper-raised transition active:scale-95"
        >
          Respaldar ahora
        </button>
        <Link to="/ajustes" className="-mx-2 -my-3 px-2 py-3 text-sm font-medium text-amber-text">
          Ver Ajustes
        </Link>
      </div>
    </section>
  )
}

function Alertas({ activos }: { activos: LoteConMetrics[] }) {
  const [todas, setTodas] = useState(false)
  const items = activos
    .flatMap((r) => r.alertas.map((a) => ({ a, lote: r.lote })))
    .sort((x, y) => porGravedad(x.a, y.a))
  if (items.length === 0) return null
  const visibles = todas ? items : items.slice(0, 2)

  return (
    <section className="mt-7">
      <Seccion className="mb-3" etiqueta="Alertas" />
      <div className="space-y-2">
        {visibles.map(({ a, lote }, i) => (
          <AlertaChip key={`${lote.id}-${i}`} alerta={a} titulo={lote.nombre} to={`/lotes/${lote.id}`} />
        ))}
      </div>
      {!todas && items.length > 2 && (
        <button
          onClick={() => setTodas(true)}
          className="mt-2 w-full rounded-xl border border-dashed border-line py-2.5 text-center text-sm font-medium text-ink-soft"
        >
          Ver {items.length - 2} {plural(items.length - 2, 'aviso', 'avisos')} más
        </button>
      )}
    </section>
  )
}

function RegistroDeHoy({ activos: todos }: { activos: LoteConMetrics[] }) {
  const nav = useNavigate()
  const settings = useSettings()
  const { unidadAlimento } = settings
  // Con varios galpones, el nombre del ciclo no siempre dice dónde está.
  const donde = (r: LoteConMetrics) => {
    const g = nombreGalpon(r.lote, settings, r.galpones)
    return g ? `${g} · ` : ''
  }
  // El nombre en su renglón: al lado, el «·» quedaba colgando al partirse.
  const titulo = (r: LoteConMetrics) => (
    <>
      <div className="truncate text-sm font-semibold leading-tight">{r.lote.nombre}</div>
      <div className="text-sm text-ink-soft tnum">
        {donde(r)}día {r.metrics.dias}
      </div>
    </>
  )
  // El ciclo que ya no tiene aves no tiene día que anotar: su aviso es cerrarlo.
  const activos = todos.filter((r) => !sinAves(r.metrics))
  const listos = activos.filter((r) => r.metrics.registroHoy).length
  if (activos.length === 0) return null

  return (
    <section className="mt-6 rounded-xl2 bg-paper-sunken p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="font-display text-lg font-semibold">Registro de hoy</h2>
        <span className="text-sm font-medium text-ink-soft tnum">
          {listos} de {activos.length} {plural(activos.length, 'listo', 'listos')}
        </span>
      </div>
      <div className="space-y-2">
        {activos.map((r) => {
          const rh = r.metrics.registroHoy
          if (rh) {
            const resumen = [
              rh.pesoPromedio != null ? `${num(rh.pesoPromedio, 2)} lb` : null,
              rh.alimentoLb > 0 ? `${alimentoEn(rh.alimentoLb, unidadAlimento)} de alimento` : null,
              rh.mortalidad > 0 ? `${num(rh.mortalidad)} ${plural(rh.mortalidad, 'baja', 'bajas')}` : null,
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <Link
                key={r.lote.id}
                to={`/lotes/${r.lote.id}`}
                className="flex items-center gap-3 rounded-xl bg-paper px-3 py-2.5"
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-forest-600 text-paper">
                  <IconCheck width={15} height={15} strokeWidth={2.6} />
                </span>
                <div className="min-w-0 flex-1">
                  {titulo(r)}
                  {resumen && <div className="text-sm text-ink-soft tnum">{resumen}</div>}
                </div>
              </Link>
            )
          }
          return (
            // Lo que falta es lo normal de cada mañana, no una alarma: sin el
            // ámbar, que se queda para los avisos de verdad.
            <div key={r.lote.id} className="flex items-center gap-3 rounded-xl bg-paper px-3 py-2.5">
              <span
                className="h-7 w-7 shrink-0 rounded-full border-2 border-dashed border-borde"
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                {titulo(r)}
                <div className="text-sm font-medium text-ink">Falta el de hoy</div>
              </div>
              <button
                onClick={() => nav(`/lotes/${r.lote.id}?reg=1`)}
                className="shrink-0 rounded-full bg-forest-600 px-4 py-2.5 text-sm font-semibold text-paper-raised transition active:scale-95"
              >
                Registrar
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function BloqueFinanciero({
  activos,
  precioMercado,
  arriba,
}: {
  activos: LoteConMetrics[]
  precioMercado?: number
  /** Arriba de la columna de la derecha, a la altura del registro de hoy. */
  arriba?: boolean
}) {
  // El número grande es a cómo hay que vender para no perder, con lo que costará
  // el ciclo entero y las libras que saldrán. Antes era el costo por libra de
  // hoy: todo lo gastado entre aves todavía chiquitas, que al principio del
  // ciclo asustaba sin decir nada, y con varios ciclos un promedio simple.
  const modo = useModoVenta()
  const conPrecio = activos.filter((r) => r.precio)
  const minimo = precioMinimoConjunto(conPrecio.map((r) => r.precio!))
  const avesVivas = activos.reduce((a, r) => a + r.metrics.avesVivas, 0)
  const invertido = activos.reduce((a, r) => a + r.metrics.costos, 0)

  // Durante el ciclo no hay ganancia que mostrar: los costos entran desde el
  // día 1 y el ingreso llega al vender. Lo que sí se puede decir es cuánto se
  // lleva puesto, cuánto vale hoy lo que está en el galpón y lo que quedaría
  // al vender a tu precio, con lo que falta por pagar.
  const valorEnPie = activos.reduce(
    (a, r) =>
      a +
      valorHoy(
        r.metrics.avesVivas,
        r.metrics.pesoAlVenderLb ?? r.metrics.pesoEstimadoLb,
        r.lote.precioVentaLb,
        precioMercado,
        modo,
      ),
    0,
  )
  const estimadas = activos.map((r) => r.precio?.actual?.ganancia)
  const estimada = estimadas.every((g) => g != null) ? estimadas.reduce((a, g) => a! + g!, 0) : undefined
  // Arreglado, el mínimo es por libra arreglada y el mercado paga la libra en
  // pie: se compara lo que tendría que pagar el pollero, sin lo de arreglarlo.
  const minimoPie = modo.arreglado
    ? precioMinimoConjunto(conPrecio.map((r) => r.precio!), { enPie: true })
    : minimo
  const sobreMercado =
    minimoPie != null && minimoPie > 0 && precioMercado ? ((precioMercado - minimoPie) / minimoPie) * 100 : undefined

  return (
    <section className={clsx('overflow-hidden rounded-xl2 bg-destacada p-5 text-destacada-texto', arriba ? 'mt-6' : 'mt-8')}>
      <div className="text-sm font-medium text-destacada-tenue">
        {modo.arreglado ? 'Precio mínimo por libra arreglada' : 'Precio mínimo para no perder'}
        {activos.length > 1 &&
          (conPrecio.length === activos.length
            ? ` · tus ${num(activos.length)} ciclos juntos`
            : ` · ${num(conPrecio.length)} de ${num(activos.length)} ciclos, los que ya tienen pesaje`)}
      </div>
      <div className="mt-2 font-display text-hero font-semibold leading-none tracking-tight tnum">
        {minimo != null ? <AnimatedNumber value={minimo} format={porLb} /> : '—'}
        <span className="ml-1 align-baseline text-lg font-medium text-destacada-tenue">/ lb</span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-destacada-suave">
        {minimo == null
          ? 'Pesa una muestra de aves y te digo a cómo vender.'
          : modo.arreglado
            ? sobreMercado != null
              ? sobreMercado >= 0
                ? `En pie no perderías: el pollero paga ${porLb(precioMercado!)} y te bastan ${porLb(minimoPie!)}.`
                : `En pie el pollero paga ${porLb(precioMercado!)} y necesitas ${porLb(minimoPie!)}: arreglado es como no pierdes.`
              : 'Con lo que costará el ciclo entero y las libras arregladas que vas a sacar.'
            : sobreMercado != null
              ? sobreMercado >= 0
                ? `El mercado paga ${porLb(precioMercado!)}, ${pct(sobreMercado, 0)} por encima.`
                : `El mercado paga ${porLb(precioMercado!)}, ${pct(-sobreMercado, 0)} por debajo: a ese precio perderías.`
              : 'Con lo que costará el ciclo entero y las libras que vas a sacar.'}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
        <HeroStat label="Invertido" value={money(invertido, { compact: true })} />
        <HeroStat
          label={`${modo.arreglado ? 'Vale hoy' : 'Valor en pie'} · ${num(avesVivas)} aves`}
          value={valorEnPie > 0 ? money(valorEnPie, { compact: true }) : '—'}
        />
      </div>
      {estimada != null && activos.length > 0 && (
        <p className="mt-3 border-t border-white/10 pt-3 text-sm text-destacada-suave tnum">
          {estimada >= 0 ? 'Ganancia estimada' : 'Pérdida estimada'} al vender a tu precio:{' '}
          <span className="font-display text-lg font-semibold text-destacada-texto">{money(Math.abs(estimada))}</span>
        </p>
      )}
    </section>
  )
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-display text-xl font-semibold tnum leading-none">{value}</div>
      <div className="mt-1 text-xs text-destacada-tenue/80">{label}</div>
    </div>
  )
}

function capitalizar(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function SkeletonHeader() {
  return (
    <div role="status" aria-label="Cargando" className="animate-pulse pt-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="h-4 w-24 rounded bg-paper-sunken" />
          <div className="mt-2 h-8 w-52 rounded-lg bg-paper-sunken" />
        </div>
        <div className="h-10 w-10 rounded-xl bg-paper-sunken" />
      </div>
      <div className="mt-6 h-28 rounded-xl2 bg-paper-sunken" />
      <div className="mt-7 h-6 w-40 rounded bg-paper-sunken" />
      <div className="mt-3 h-44 rounded-xl2 bg-paper-sunken" />
    </div>
  )
}
