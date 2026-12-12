import { clsx } from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useLocation } from 'react-router-dom'
import { db } from '../db/schema'
import { getSettings, reemplazarSettings, saveSettings, type Galpon, type Settings } from '../lib/settings'
import { useLotes, useOcupacion, useSettings } from '../lib/hooks'
import { diaLocal, enumerar, fecha, fechaCompleta, haceCuanto, num, plural } from '../lib/format'
import { galponDe, galponInicial, nuevoGalpon } from '../lib/galpones'
import { repartido } from '../lib/reparto'
import { borrarTodo as borrarTodoDeLaBase } from '../db/ciclo'
import { borrarBorradoresDe } from '../lib/borrador'
import { DIAS_PARA_RECORDAR, diasSinRespaldo, fechaDelRespaldo, validarRespaldo, type Respaldo } from '../lib/respaldo'
import { leerRespaldo, VERSION_RESPALDO } from '../db/respaldo'
import { useRespaldo } from '../components/useRespaldo'
import { useAbrirCiclo } from '../components/useCicloCompartido'
import { esArchivoDeCiclo } from '../lib/compartido'
import { elegirArchivo } from '../lib/archivo'
import type { HitoSanitario } from '../lib/standards'
import { RAZA } from '../lib/labels'
import { rindeValido } from '../lib/venta'
import { errorDiaVenta } from '../lib/lote'
import { Banda, Button, DangerButton, Field, Input, Segmentado, Seccion, Sheet } from '../components/ui'
import { ListaNovedades } from '../components/Novedades'
import { NOVEDADES } from '../lib/novedades'
import { buscarActualizacion } from '../lib/actualizacion'
import { MedidasGalpon } from './fichas/Galpon'
import { IconClose } from '../components/icons'
import { confirmar, toast } from '../components/confirm'
import { ClaveApi, ElegirModelo } from '../components/ClaveApi'
import { useClaveApi } from '../lib/claveApi'
import { SeccionGranja } from '../components/Granja'
import { SeccionAvisos } from '../components/Avisos'
import { SeccionUbicacion } from '../components/Ubicacion'
import { SeccionPantalla } from '../components/Pantalla'
import { useConexion } from '../components/useSincronia'
import { elOtro, enComputadora, esteAparato } from '../lib/aparato'

// El respaldo y el ciclo del socio son texto: en Android salen como .txt.
const TIPOS_RESPALDO = 'application/json,.json,text/plain,.txt'

export function Ajustes() {
  const s = useSettings()
  const [restauraciones, setRestauraciones] = useState(0)
  const [novedades, setNovedades] = useState(false)
  const { respaldar } = useRespaldo()
  const abrirCiclo = useAbrirCiclo()
  const api = useClaveApi()
  const conectada = !!useConexion()
  // Desde la barra de la computadora se llega directo a una sección (…/ajustes#sincronia).
  const { hash } = useLocation()
  useEffect(() => {
    if (!/^#[\w-]+$/.test(hash)) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])
  // Lo que había antes de la última restauración, si se quiere volver a eso.
  const copia = useLiveQuery(() => db.copias.orderBy('creado').last(), [])
  const conteos = useLiveQuery(async () => {
    const [ciclos, registros, gastos, ventas, pesajes, aplicaciones, entregas, deudas, abonos] =
      await Promise.all([
        db.lotes.count(),
        db.registros.count(),
        db.gastos.count(),
        db.ingresos.count(),
        db.pesajes.count(),
        db.aplicaciones.count(),
        db.entregas.count(),
        db.deudas.count(),
        db.abonos.count(),
      ])
    return { ciclos, registros, gastos, ventas, pesajes, aplicaciones, entregas, deudas, abonos }
  }, [])

  async function importar(file: File) {
    let crudo: unknown
    try {
      crudo = JSON.parse(await file.text())
    } catch {
      toast('El archivo no se pudo leer. ¿Es el .json que exportó AviControl?')
      return
    }
    // Un ciclo que mandó un socio no es un respaldo: se abre como copia y no
    // reemplaza nada.
    if (esArchivoDeCiclo(crudo)) {
      await abrirCiclo(crudo)
      return
    }
    const lectura = validarRespaldo(crudo, VERSION_RESPALDO)
    if (!lectura.ok) {
      toast(lectura.error)
      return
    }
    const data = lectura.respaldo

    // La fecha del respaldo con su año, lo que trae y lo que se reemplaza. Antes
    // decía la fecha del ciclo más viejo, sin el año, como si fuera la del
    // respaldo, y no había vuelta atrás.
    const de = fechaDelRespaldo(data)
    const cuando = de ? (de.exacta ? `del ${fechaCompleta(de.fecha)}` : `con datos hasta el ${fechaCompleta(de.fecha)}`) : ''
    const trae = cuantos(data.lotes.length, data.registros.length)
    const hay = cuantos(conteos?.ciclos, conteos?.registros)
    if (
      !(await confirmar({
        titulo: 'Restaurar respaldo',
        mensaje: `El respaldo ${cuando} trae ${trae}. Reemplaza lo que hay ahora (${hay}); lo de ahora se guarda aquí y puedes volver a ello desde Ajustes.${conectada ? ` También cambia en ${elOtro()}.` : ''}`,
        confirmar: 'Restaurar',
        peligro: true,
      }))
    )
      return
    if (await restaurar(data, hay)) toast('Respaldo restaurado. Si no era ese, vuelve a lo de antes aquí en Ajustes.')
  }

  // Reemplaza todo con lo del respaldo y guarda lo que había, para poder volver.
  async function restaurar(data: Respaldo, hay: string): Promise<boolean> {
    try {
      const antes = await leerRespaldo(getSettings())
      await db.transaction(
        'rw',
        [
          db.lotes,
          db.registros,
          db.gastos,
          db.ingresos,
          db.pesajes,
          db.aplicaciones,
          db.deudas,
          db.abonos,
          db.entregas,
          db.copias,
        ],
        async () => {
          await db.copias.clear()
          await db.copias.add({ creado: Date.now(), json: antes, resumen: hay })
          await Promise.all([
            db.lotes.clear(),
            db.registros.clear(),
            db.gastos.clear(),
            db.ingresos.clear(),
            db.pesajes.clear(),
            db.aplicaciones.clear(),
            db.deudas.clear(),
            db.abonos.clear(),
            db.entregas.clear(),
          ])
          await db.lotes.bulkAdd(data.lotes)
          await db.registros.bulkAdd(data.registros)
          await db.gastos.bulkAdd(data.gastos)
          await db.ingresos.bulkAdd(data.ingresos)
          await db.pesajes.bulkAdd(data.pesajes)
          await db.aplicaciones.bulkAdd(data.aplicaciones)
          await db.deudas.bulkAdd(data.deudas)
          await db.abonos.bulkAdd(data.abonos)
          await db.entregas.bulkAdd(data.entregas)
        },
      )
    } catch {
      toast('No se pudo restaurar. Tus datos actuales no cambiaron.')
      return false
    }
    // Los pesajes a medias eran de los ciclos de antes: con los del respaldo
    // aparecerían como si fueran suyos.
    borrarBorradoresDe()
    // Un respaldo de antes de los galpones trae las medidas sueltas: pasan a
    // ser las del primer galpón en vez de perderse.
    if (data.settings) reemplazarSettings(data.settings)
    // Las casillas de Ajustes se vuelven a llenar con lo restaurado: antes
    // seguían mostrando lo de antes y, al tocarlas, lo volvían a guardar.
    setRestauraciones((n) => n + 1)
    return true
  }

  // Volver a lo que había antes de la última restauración. Lo que hay ahora
  // pasa a ser la copia: si era el bueno, se vuelve otra vez.
  async function volverALoDeAntes() {
    if (!copia) return
    const lectura = validarRespaldo(JSON.parse(copia.json), VERSION_RESPALDO)
    if (!lectura.ok) {
      toast(lectura.error)
      return
    }
    const hay = cuantos(conteos?.ciclos, conteos?.registros)
    const ok = await confirmar({
      titulo: 'Volver a lo de antes',
      mensaje: `Vuelve lo que había antes de restaurar (${copia.resumen}). Lo de ahora (${hay}) se guarda en su lugar.`,
      confirmar: 'Volver',
      peligro: true,
    })
    if (ok && (await restaurar(lectura.respaldo, hay))) toast('Volvió lo de antes.')
  }

  const pickFile = () => elegirArchivo(TIPOS_RESPALDO, importar)

  async function abrirArchivoDeCiclo(file: File) {
    let data: unknown
    try {
      data = JSON.parse(await file.text())
    } catch {
      toast('El archivo no se pudo leer. ¿Es el .json que te mandó tu socio?')
      return
    }
    await abrirCiclo(data)
  }

  async function borrarTodo() {
    if (
      !(await confirmar({
        titulo: 'Borrar todos los datos',
        mensaje: queSeBorra(conteos, conectada),
        confirmar: 'Borrar todo',
        peligro: true,
      }))
    )
      return
    try {
      await borrarTodoDeLaBase()
    } catch {
      toast('No se pudo borrar. Tus datos siguen como estaban.')
      return
    }
    toast('Datos borrados.')
  }

  return (
    <div className="animate-rise pt-3">
      <h1 className="font-display text-2xl font-semibold">Ajustes</h1>

      <AvisoRespaldo ultimo={s.ultimoRespaldo} conectada={conectada} onRespaldar={respaldar} onRestaurar={pickFile} />
      {copia && (
        <button
          type="button"
          onClick={volverALoDeAntes}
          className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl2 border border-line bg-paper-raised px-4 py-3 text-left text-sm"
        >
          <span className="text-ink-soft">
            Antes de restaurar había {copia.resumen} ({fecha(diaLocal(new Date(copia.creado)))}).
          </span>
          <span className="shrink-0 font-semibold text-forest-600">Volver a eso</span>
        </button>
      )}

      <SeccionGranja />
      <SeccionAvisos />

      <Seccion className="mb-3 mt-8" etiqueta="Producción" />
      <Banda className="divide-y divide-line">
        <FilaEstatica label="Raza que usas" valor={RAZA} sub="Define pesos y consumo esperados" />
        <FilaNumero
          label="Peso objetivo de venta"
          sub="El de cada ciclo nuevo y el de los que no tienen el suyo"
          unidad="lb"
          value={s.pesoObjetivoLb}
          onSave={(v) => saveSettings({ pesoObjetivoLb: v || 5.5 })}
        />
        <FilaNumero
          label="Día de venta"
          sub="Vacío: cuando lleguen al peso de venta. Cada ciclo lo puede cambiar"
          unidad="días"
          value={s.diaVenta}
          onSave={(v) => {
            if (!v) saveSettings({ diaVenta: undefined })
            else if (errorDiaVenta(Math.round(v))) toast('El día de venta va del 1 al 90.')
            else saveSettings({ diaVenta: Math.round(v) })
          }}
        />
        <FilaNumero
          label="Precio en pie"
          sub="Lo que paga el pollero por la libra viva"
          unidad={`${s.moneda}/lb`}
          value={s.precioMercadoLb}
          onSave={(v) => saveSettings({ precioMercadoLb: v || undefined })}
        />
        <FilaNumero
          label="Aves por metro²"
          sub="Cuántas caben en tu galpón"
          value={s.avesPorM2}
          onSave={(v) => saveSettings({ avesPorM2: v || 11 })}
        />
      </Banda>

      <ComoVendes settings={s} />

      <PlanSanitario key={restauraciones} plan={s.planSanitario} />

      <Seccion className="mb-3 mt-8" etiqueta="Granja" />
      <Banda className="space-y-4 px-5 py-4">
        <Field label="Nombre de la granja">
          <Input
            key={s.granja}
            defaultValue={s.granja}
            onBlur={(e) => saveSettings({ granja: e.target.value.trim() || 'Mi granja' })}
          />
        </Field>
        <Field label="Moneda" hint="Símbolo que verás en los montos (ej. RD$, $, Q, S/).">
          <Input
            key={s.moneda}
            defaultValue={s.moneda}
            onBlur={(e) => saveSettings({ moneda: e.target.value.trim() || 'RD$' })}
          />
        </Field>
      </Banda>

      <SeccionUbicacion />

      <Seccion
        className="mb-3 mt-8"
        etiqueta="La IA de Claude"
        nota="Con tu clave de la API de Claude, la app lee las facturas con una foto —el alimento con su tipo y sus quintales, y a qué ciclo va cada cosa—, llena el registro del día diciéndolo con tus palabras y revisa cada ciclo: te dice qué cambió y qué haría."
      />
      <Banda className="space-y-4 px-5 py-4">
        <ClaveApi />
        {api.hay && (
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink-soft">Cómo se leen</span>
            <ElegirModelo />
          </div>
        )}
      </Banda>

      <Seccion
        className="mb-3 mt-8"
        etiqueta={s.galpones.length > 1 ? 'Galpones y equipo' : 'Galpón y equipo'}
        nota="Con esto la app dice cuántos bebederos y comederos hacen falta, cuántas aves caben y cómo repartirlos. Si tienes más de un galpón, cada ciclo dice en cuál está."
      />
      <Banda className="space-y-4 px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Medidas en</span>
          <Segmentado
            etiqueta="Unidad de las medidas"
            valor={s.unidadMedida}
            onCambio={(v) => saveSettings({ unidadMedida: v })}
            opciones={[
              { id: 'm', label: 'Metros' },
              { id: 'pies', label: 'Pies' },
            ]}
            className="w-48"
          />
        </div>
        <Galpones settings={s} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Bebederos</span>
          <Segmentado
            etiqueta="Tipo de bebedero"
            valor={s.bebedero}
            onCambio={(v) => saveSettings({ bebedero: v })}
            opciones={[
              { id: 'plasson', label: 'Plasson' },
              { id: 'niple', label: 'Niples' },
            ]}
            className="w-48"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Comederos</span>
          <Segmentado
            etiqueta="Tipo de comedero"
            valor={s.comedero}
            onCambio={(v) => saveSettings({ comedero: v })}
            opciones={[
              { id: 'tolva', label: 'Tolva' },
              { id: 'plato', label: 'Platos' },
            ]}
            className="w-48"
          />
        </div>
      </Banda>

      <SeccionPantalla />

      <Seccion
        className="mb-3 mt-8"
        etiqueta="Ciclos de un socio"
        nota="Si tu socio lleva el ciclo en su teléfono, que te lo mande desde la pestaña Dinero del ciclo. Aquí lo abres: lo ves todo, sin poder cambiarlo, y no se mezcla con tus ciclos."
      />
      <Banda className="px-5 py-4">
        <Button variant="soft" block onClick={() => elegirArchivo(TIPOS_RESPALDO, abrirArchivoDeCiclo)}>
          Abrir un ciclo que te mandaron
        </Button>
      </Banda>

      <Seccion className="mb-3 mt-8 text-clay-text" etiqueta="Zona de peligro" />
      <Banda className="space-y-3 px-5 py-4">
        <p className="text-sm leading-relaxed text-ink-soft">{queSeBorra(conteos, conectada)}</p>
        <DangerButton onClick={borrarTodo}>Borrar todo</DangerButton>
      </Banda>

      <p className="mt-8 text-center text-sm text-ink-soft">
        AviControl · v{__APP_VERSION__} · {conectada ? 'sincronizada' : 'datos locales'} ·{' '}
        <button type="button" onClick={() => setNovedades(true)} className="-my-3 py-3 font-medium text-forest-600">
          Qué hay de nuevo
        </button>
      </p>
      <div className="mt-1 flex justify-center">
        <button
          type="button"
          onClick={async () => {
            const r = await buscarActualizacion()
            toast(
              r === 'nueva'
                ? 'Hay una versión nueva: en un momento sale el botón para ponerla.'
                : r === 'sin-conexion'
                  ? 'Sin internet no se puede buscar. Inténtalo con señal.'
                  : `Ya tienes la última versión, la ${__APP_VERSION__}.`,
            )
          }}
          className="h-11 px-3 text-sm font-medium text-forest-600"
        >
          Buscar actualización
        </button>
      </div>
      <Sheet open={novedades} onClose={() => setNovedades(false)} title={`Lo nuevo de la ${NOVEDADES.version}`}>
        <ListaNovedades />
      </Sheet>
    </div>
  )
}

// Lo que se va con «Borrar todo», con su cuenta y sin lo que está en cero: el
// mismo texto encima del botón y en la confirmación. Antes los dos nombraban
// solo ciclos, registros, gastos y ventas.
function queSeBorra(
  c?: Record<
    'ciclos' | 'registros' | 'gastos' | 'ventas' | 'pesajes' | 'aplicaciones' | 'entregas' | 'deudas' | 'abonos',
    number
  >,
  conectada = false,
): string {
  const aviso = conectada
    ? `Los ajustes de la granja se quedan. También se borra en ${elOtro()}, y no se puede deshacer.`
    : 'Los ajustes de la granja se quedan. No se puede deshacer y no hay copia en internet.'
  // Mientras se cuentan los datos no se sabe qué hay: el aviso general.
  if (!c) return `Borra todos los ciclos con lo anotado en ellos y las deudas de la granja. ${aviso}`
  const lista = enumerar([
    [c.ciclos, 'ciclo', 'ciclos'],
    [c.registros, 'registro diario', 'registros diarios'],
    [c.gastos, 'gasto', 'gastos'],
    [c.ventas, 'venta', 'ventas'],
    [c.pesajes, 'pesaje', 'pesajes'],
    [c.aplicaciones, 'vacuna o medicina', 'vacunas y medicinas'],
    [c.entregas, 'entrega entre socios', 'entregas entre socios'],
    [c.deudas, 'deuda de la granja', 'deudas de la granja'],
    [c.abonos, 'abono', 'abonos'],
  ])
  return lista ? `Borra ${lista}. ${aviso}` : 'Todavía no hay nada anotado.'
}

// «2 ciclos y 40 registros», «1 ciclo y 0 registros»: lo que trae un respaldo
// o lo que hay en el teléfono.
function cuantos(ciclos = 0, registros = 0) {
  return `${num(ciclos)} ${plural(ciclos, 'ciclo', 'ciclos')} y ${num(registros)} ${plural(registros, 'registro', 'registros')}`
}

function AvisoRespaldo({
  ultimo,
  conectada,
  onRespaldar,
  onRestaurar,
}: {
  ultimo: string | null
  conectada: boolean
  onRespaldar: () => void
  onRestaurar: () => void
}) {
  const dias = diasSinRespaldo(ultimo)
  // Con un respaldo de esta semana no hay nada que avisar: el ámbar siempre
  // encendido dejaba de verse cuando de verdad tocaba. Con la granja conectada,
  // el servidor ya tiene una copia: el respaldo es una más.
  const toca = !conectada && (dias == null || dias >= DIAS_PARA_RECORDAR)
  const pc = enComputadora()
  const texto = toca ? 'text-amber-text' : 'text-ink-soft'
  return (
    <div
      className={clsx(
        'mt-5 rounded-xl2 border p-4',
        toca ? 'border-amber-line border-l-4 border-l-amber-400 bg-amber-tint' : 'border-line bg-paper-raised',
      )}
    >
      <div className={clsx('font-display text-base font-semibold', toca ? 'text-amber-text' : 'text-ink')}>
        {conectada ? 'Tus datos están también en la granja' : `Tus datos viven solo en ${esteAparato()}`}
      </div>
      <p className={clsx('mt-1 text-sm leading-relaxed', texto)}>
        {conectada
          ? `El teléfono y la computadora se pasan todo por internet. El respaldo es una copia más, por si acaso.`
          : `${pc ? 'Si se daña o la cambias' : 'Si lo pierdes o lo cambias'}, se pierde todo. No hay copia en internet: guarda el respaldo fuera de ${pc ? 'ella' : 'él'}, en WhatsApp, el correo o Drive.`}
      </p>
      <p className={clsx('mt-2 text-sm font-medium', texto)}>
        {ultimo
          ? `Último respaldo: ${haceCuanto(dias!)} · ${fecha(ultimo)}`
          : 'Nunca has hecho un respaldo.'}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button
          onClick={onRespaldar}
          className="rounded-full bg-forest-600 py-3 text-center text-sm font-semibold text-paper-raised transition active:scale-95"
        >
          Respaldar ahora
        </button>
        <button
          onClick={onRestaurar}
          className={clsx(
            'rounded-full border bg-paper-raised py-3 text-center text-sm font-semibold transition active:scale-95',
            toca ? 'border-amber-line text-amber-text' : 'border-borde text-ink',
          )}
        >
          Restaurar
        </button>
      </div>
    </div>
  )
}

// Los galpones de la granja con sus medidas. Con uno solo no hace falta
// nombrarlo y se ve como antes; con varios, cada uno con su nombre, que es el
// que aparece en el ciclo.
function Galpones({ settings: s }: { settings: Settings }) {
  const todos = useLotes()
  const ocupacion = useOcupacion()
  const activos = todos?.filter((l) => l.estado === 'activo')
  const varios = s.galpones.length > 1

  function renombrar(g: Galpon, nombre: string) {
    const limpio = nombre.trim()
    if (!limpio || limpio === g.nombre) return
    saveSettings({ galpones: s.galpones.map((x) => (x.id === g.id ? { ...x, nombre: limpio } : x)) })
  }

  async function quitar(g: Galpon) {
    // Una pollada repartida que tiene aves ahí hoy, o que llegó ahí, no se
    // puede pasar a otro galpón de un golpe: sus movimientos quedarían sin
    // sentido. Un galpón que se vació con una venta sí se puede quitar.
    const conAves = new Set((ocupacion?.porGalpon.get(g.id) ?? []).map((c) => c.lote.id))
    const repartidos = (activos ?? [])
      .filter((l) => repartido(l) && (galponInicial(l, s) === g.id || conAves.has(l.id)))
      .map((l) => `«${l.nombre}»`)
    if (repartidos.length) {
      await confirmar({
        titulo: `${g.nombre} tiene aves`,
        mensaje: `${repartidos.length === 1 ? `El ciclo ${repartidos[0]} tiene` : `Los ciclos ${repartidos.slice(0, -1).join(', ')} y ${repartidos[repartidos.length - 1]} tienen`} aves repartidas en este galpón. Pásalas a otro en la ficha Galpón del ciclo y después lo quitas.`,
        confirmar: 'Entendido',
      })
      return
    }
    const resto = s.galpones.filter((x) => x.id !== g.id)
    const ciclosEnEl = (activos ?? []).filter((l) => !repartido(l) && galponDe(l, s)?.id === g.id)
    const enEl = ciclosEnEl.map((l) => l.nombre)
    const lista = enEl.length > 1 ? `${enEl.slice(0, -1).join(', ')} y ${enEl[enEl.length - 1]}` : enEl[0]
    const ok = await confirmar({
      titulo: `Quitar ${g.nombre}`,
      mensaje:
        enEl.length === 0
          ? 'Se quitan su nombre y sus medidas.'
          : enEl.length === 1
            ? `El ciclo ${lista}, que está en este galpón, pasa a ${resto[0].nombre}.`
            : `Los ciclos ${lista}, que están en este galpón, pasan a ${resto[0].nombre}.`,
      confirmar: 'Quitar',
      peligro: true,
    })
    if (!ok) return
    // Los ciclos en curso que estaban ahí pasan al primero que queda. Los
    // cerrados se quedan donde estuvieron: el galpón se guarda como quitado, y
    // Reportes por galpón no los junta con los de otro.
    const cerrados = (todos ?? []).filter(
      (l) => l.estado === 'cerrado' && !l.compartido && galponDe(l, s)?.id === g.id,
    )
    await db.transaction('rw', db.lotes, async () => {
      for (const l of ciclosEnEl) await db.lotes.update(l.id, { galponId: resto[0].id })
      for (const l of cerrados) if (!l.galponId) await db.lotes.update(l.id, { galponId: g.id })
    })
    const loNombran = (todos ?? []).some(
      (l) =>
        !ciclosEnEl.includes(l) &&
        (galponDe(l, s)?.id === g.id || l.movimientos?.some((m) => m.de === g.id || m.a === g.id)),
    )
    saveSettings({
      galpones: resto,
      galponesQuitados: loNombran ? [...s.galponesQuitados, g] : s.galponesQuitados,
    })
  }

  return (
    <>
      {s.galpones.map((g) => (
        <div key={g.id} className={varios ? 'space-y-3 rounded-xl border border-line p-3' : undefined}>
          {varios && (
            <div className="flex items-center gap-2">
              <Input
                key={`${g.id}-${g.nombre}`}
                defaultValue={g.nombre}
                onBlur={(e) => renombrar(g, e.target.value)}
                aria-label="Nombre del galpón"
                className="flex-1"
              />
              <button
                onClick={() => quitar(g)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft active:bg-paper-sunken"
                aria-label={`Quitar ${g.nombre}`}
              >
                <IconClose width={18} height={18} />
              </button>
            </div>
          )}
          <MedidasGalpon settings={s} galpon={g} />
        </div>
      ))}
      <button
        onClick={() =>
          saveSettings({ galpones: [...s.galpones, nuevoGalpon([...s.galpones, ...s.galponesQuitados])] })
        }
        className="-mx-2 -my-3 block px-2 py-3 text-sm font-medium text-forest-600"
      >
        + Agregar galpón
      </button>
    </>
  )
}

function PlanSanitario({ plan }: { plan: HitoSanitario[] }) {
  const [items, setItems] = useState<HitoSanitario[]>(plan)
  // Se guarda al salir de la casilla, no con cada letra: cada cambio de los
  // ajustes vuelve a armar el respaldo, y escribir «Gumboro» leía la base
  // entera siete veces. Si la pantalla se cierra antes, se guarda al salir.
  const pendiente = useRef<HitoSanitario[] | null>(null)

  function guardar(next: HitoSanitario[]) {
    pendiente.current = null
    saveSettings({ planSanitario: limpiarPlan(next) })
  }
  function cambiar(i: number, cambio: Partial<HitoSanitario>) {
    const next = items.map((x, j) => (j === i ? { ...x, ...cambio } : x))
    setItems(next)
    pendiente.current = next
  }
  const soltar = () => pendiente.current && guardar(pendiente.current)
  useEffect(
    () => () => {
      if (pendiente.current) saveSettings({ planSanitario: limpiarPlan(pendiente.current) })
    },
    [],
  )

  return (
    <>
      <Seccion
        className="mb-3 mt-8"
        etiqueta="Plan sanitario"
        nota="Lo que aparece como hito en la barra del ciclo. Ajústalo al plan de tu veterinario."
      />
      <Banda className="space-y-3 px-5 py-4">
        {items.map((h, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              value={h.nombre}
              onChange={(e) => cambiar(i, { nombre: e.target.value })}
              onBlur={soltar}
              placeholder="Vacuna"
              aria-label={`Vacuna ${i + 1} del plan`}
              className="flex-1"
            />
            <div className="relative w-28">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={h.dia || ''}
                onChange={(e) => cambiar(i, { dia: Math.max(0, Math.round(Number(e.target.value))) || 0 })}
                onBlur={soltar}
                aria-label={`Día de la vacuna ${i + 1}`}
                className="pr-10 text-center"
                placeholder="día"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-soft">
                día
              </span>
            </div>
            <button
              onClick={() => {
                const next = items.filter((_, j) => j !== i)
                setItems(next)
                guardar(next)
              }}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft active:bg-paper-sunken"
              aria-label={`Quitar ${h.nombre.trim() || `la vacuna ${i + 1}`} del plan`}
            >
              <IconClose width={18} height={18} />
            </button>
          </div>
        ))}
        <button
          onClick={() => setItems([...items, { nombre: '', dia: 0 }])}
          className="-mx-2 -my-3 px-2 py-3 text-sm font-medium text-forest-600"
        >
          + Agregar al plan
        </button>
      </Banda>
    </>
  )
}

const limpiarPlan = (plan: HitoSanitario[]) => plan.filter((h) => h.nombre.trim() && h.dia > 0)

// Cómo se vende el pollo: en pie, al pollero, o arreglado, a cada quien su
// precio por libra limpia. Con eso salen la ganancia estimada, el precio mínimo
// y el mejor día para vender.
function ComoVendes({ settings: s }: { settings: Settings }) {
  const arreglado = s.venta === 'arreglado'
  return (
    <>
      <Seccion
        className="mb-3 mt-8"
        etiqueta="Cómo vendes el pollo"
        nota={
          arreglado
            ? 'Arreglado: se cobra la libra limpia, y de cada 100 lb en pie sale el rinde.'
            : 'En pie: se cobra la libra viva.'
        }
      />
      <Banda className="divide-y divide-line">
        <div className="px-5 py-3">
          <Segmentado
            etiqueta="Cómo vendes el pollo"
            valor={s.venta}
            opciones={[
              { id: 'pie', label: 'En pie' },
              { id: 'arreglado', label: 'Arreglado' },
            ]}
            onCambio={(v) => saveSettings({ venta: v })}
          />
        </div>
        {arreglado && (
          <>
            <FilaNumero
              label="Rinde"
              sub="De 100 lb en pie, las que quedan limpias"
              unidad="%"
              value={s.rindePct}
              onSave={(v) => {
                if (rindeValido(v)) saveSettings({ rindePct: v })
                else toast('El rinde va de 50 a 95 %.')
              }}
            />
            <FilaNumero
              label="Arreglar cada pollo"
              sub="Gas, fundas, hielo; sin tu trabajo"
              unidad={s.moneda}
              value={s.costoArregloAve || undefined}
              onSave={(v) => saveSettings({ costoArregloAve: v })}
            />
          </>
        )}
      </Banda>
    </>
  )
}

function FilaEstatica({ label, valor, sub }: { label: string; valor: string; sub: string }) {
  return (
    <div className="flex items-center justify-between px-5 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-sm text-ink-soft">{sub}</div>
      </div>
      <span className="shrink-0 pl-3 font-display text-base font-semibold tnum">{valor}</span>
    </div>
  )
}

function FilaNumero({
  label,
  sub,
  unidad,
  value,
  onSave,
}: {
  label: string
  sub: string
  unidad?: string
  value?: number
  onSave: (v: number) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-sm text-ink-soft">{sub}</div>
      </div>
      <div className="flex shrink-0 items-baseline gap-1">
        <input
          type="number"
          inputMode="decimal"
          key={String(value ?? '')}
          defaultValue={value ?? ''}
          min={0}
          aria-label={unidad ? `${label}, en ${unidad}` : label}
          // Sin negativos: un menos en el teclado de Android dejaba el peso de
          // venta o el precio de mercado por debajo de cero.
          onBlur={(e) => onSave(Math.max(0, Number(e.target.value) || 0))}
          placeholder="—"
          className="h-11 w-20 rounded-xl border border-borde bg-paper-raised px-2 text-right font-display text-base font-semibold text-ink tnum outline-none transition focus:border-forest-600 focus:ring-2 focus:ring-forest-200"
        />
        {unidad && <span className="text-sm text-ink-soft">{unidad}</span>}
      </div>
    </div>
  )
}
