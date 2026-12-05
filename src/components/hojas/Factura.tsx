import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { esteAparato, toca } from '../../lib/aparato'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type CategoriaGasto, type Factura, type FotoFactura, type Gasto, type Lote } from '../../db/schema'
import {
  MAX_PAGINAS,
  agregarPagina,
  cancelarLectura,
  crearFactura,
  descartarFactura,
  guardarFactura,
  leerFactura,
} from '../../db/factura'
import {
  alimentosConocidos,
  avisosFiscales,
  avisosLectura,
  avisosQr,
  buscarDuplicada,
  cambioDePrecio,
  centavos,
  ciclosPosibles,
  detalleAlimento,
  precioAnterior,
  revisarFactura,
  tolerancia,
  type Aviso,
  type LecturaFactura,
  type Propuesta,
} from '../../lib/factura'
import { prepararFoto } from '../../lib/fotoFactura'
import { MODELOS, nombreModelo, useClaveApi } from '../../lib/claveApi'
import { ERROR_DE_CUENTA, MENSAJE_ERROR, type CodigoError } from '../../lib/claude'
import { claveNombre, fmtRnc, infoNcf, leerMonto } from '../../lib/rd'
import { fecha as fechaCorta, money, plural } from '../../lib/format'
import { CATEGORIAS, categoriaLabel } from '../../lib/labels'
import { FASES, faseDeNombre, nombreFase } from '../../lib/alimentos'
import { errorFechaFutura } from '../../lib/lote'
import { nombreSocio } from '../../lib/sociedad'
import { elegirArchivo } from '../../lib/archivo'
import { useHoy, useLotes } from '../../lib/hooks'
import type { FaseId } from '../../lib/standards'
import { Button, DangerButton, Field, Input, Select, Sheet } from '../ui'
import { confirmar, toast } from '../confirm'
import { useEnvio } from '../useEnvio'
import { ClaveApi, ElegirModelo } from '../ClaveApi'
import { useLecturaEnCurso, useSegundos, useUrlsDeFotos } from '../useFacturas'
import { IconAlerta, IconCamara, IconCheck, IconFactura } from '../icons'

// Leer una factura con una foto: se toma, se lee con la API de Claude y se
// revisa antes de anotar. El alimento sale renglón por renglón con su tipo, sus
// quintales y el ciclo que en esa fecha lo da; lo demás, junto por categoría.
// La lectura sigue aunque se cierre la hoja: la factura espera en Inicio.

type Paso = 'clave' | 'elegir' | 'preparando' | 'cargando' | 'leyendo' | 'revisar' | 'error' | 'sinLeer' | 'guardada'

const TITULO: Record<Paso, string> = {
  clave: 'Leer una factura',
  elegir: 'Leer una factura',
  preparando: 'Leer una factura',
  cargando: 'Leer una factura',
  leyendo: 'Leyendo la factura',
  revisar: 'Revisa antes de anotar',
  error: 'No se pudo leer',
  sinLeer: 'Factura sin leer',
  guardada: 'Factura anotada',
}

export function FacturaSheet({
  open,
  onClose,
  lote,
  facturaId,
}: {
  open: boolean
  onClose: () => void
  /** El ciclo desde donde se abrió: lo que no es alimento va a él. */
  lote?: Lote
  /** Una factura que ya espera, desde Inicio. */
  facturaId?: string
}) {
  const api = useClaveApi()
  const [id, setId] = useState<string | undefined>(facturaId)
  const [preparando, setPreparando] = useState(false)
  const [errorFoto, setErrorFoto] = useState<string>()
  const [verFotos, setVerFotos] = useState(false)
  // Las que ya se mandaron a leer con la hoja abierta: no se vuelven a mandar solas.
  const yaLeidas = useRef(new Set<string>())
  const abierta = useRef(open)
  useEffect(() => {
    abierta.current = open
  }, [open])

  useEffect(() => {
    if (!open) return
    setId(facturaId)
    setPreparando(false)
    setErrorFoto(undefined)
    setVerFotos(false)
  }, [open, facturaId])

  const encontrada = useLiveQuery(async () => (id ? ((await db.facturas.get(id)) ?? null) : null), [id])
  const factura = encontrada && encontrada.id === id ? encontrada : encontrada === null ? null : undefined
  const leyendoDesde = useLecturaEnCurso(id)

  let paso: Paso
  if (preparando) paso = 'preparando'
  else if (!id || factura === null) paso = api.hay ? 'elegir' : 'clave'
  else if (factura === undefined) paso = 'cargando'
  else if (leyendoDesde != null) paso = 'leyendo'
  else if (factura.estado === 'guardada') paso = 'guardada'
  else if (factura.estado === 'leida' && factura.lectura) paso = 'revisar'
  else if (factura.error) paso = 'error'
  else paso = 'sinLeer'

  function leer(fid: string) {
    yaLeidas.current.add(fid)
    leerFactura(fid).then(
      (l) => {
        if (!abierta.current) toast(`Se leyó la factura${l.proveedor ? ` de ${l.proveedor}` : ''}: revísala en Inicio.`)
      },
      // El error queda en la factura y la hoja lo dice.
      () => {},
    )
  }

  // Una factura que espera sin leer —se cerró la app leyéndola— se lee al abrirla.
  useEffect(() => {
    if (open && paso === 'sinLeer' && id && api.hay && !yaLeidas.current.has(id)) leer(id)
  })

  async function usarFoto(archivo: File, pagina: boolean) {
    setPreparando(true)
    setErrorFoto(undefined)
    try {
      const { foto, qr } = await prepararFoto(archivo)
      let fid = id
      if (pagina && fid) await agregarPagina(fid, foto, qr)
      else {
        fid = await crearFactura({ foto, qr, loteId: lote?.id })
        setId(fid)
      }
      setVerFotos(false)
      leer(fid)
    } catch (e) {
      setErrorFoto(e instanceof Error ? e.message : 'No se pudo usar esa foto. Prueba con otra.')
    } finally {
      setPreparando(false)
    }
  }

  const tomar = (camara: boolean, pagina = false) =>
    elegirArchivo('image/*', (archivo) => void usarFoto(archivo, pagina), { camara })

  async function cancelar() {
    if (!id) return
    cancelarLectura(id)
    const f = await db.facturas.get(id)
    // Una foto sola que no se ha leído no tiene nada que guardar.
    if (f && !f.lectura && f.fotos.length <= 1) {
      await descartarFactura(id)
      setId(undefined)
    }
  }

  async function descartar() {
    if (!id) return
    const ok = await confirmar({
      titulo: 'Descartar la factura',
      mensaje: 'Se borran la foto y lo que se leyó. No se anota nada.',
      confirmar: 'Descartar',
      peligro: true,
    })
    if (!ok) return
    await descartarFactura(id)
    setId(undefined)
    if (facturaId) onClose()
  }

  function alGuardar(n: number, total: number, proveedor: string) {
    toast(`Anotado: ${n} ${plural(n, 'gasto', 'gastos')} por ${money(total)}${proveedor ? ` de ${proveedor}` : ''}.`)
    setId(undefined)
    onClose()
  }

  const titulo = verFotos && factura ? (factura.fotos.length > 1 ? 'Las páginas' : 'La foto') : TITULO[paso]

  return (
    <Sheet open={open} onClose={onClose} title={titulo}>
      {verFotos && factura ? (
        <div className="space-y-4">
          <FotosDeFactura fotos={factura.fotos} clave={`${factura.id}:${factura.fotos.length}`} />
          <Button block variant="soft" onClick={() => setVerFotos(false)}>
            Volver
          </Button>
        </div>
      ) : paso === 'clave' ? (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-ink-soft">
            Para leer facturas con una foto, la app usa la API de Claude con tu clave: la misma de tu app de Facturas. Se pone
            una sola vez y se queda en {esteAparato()}.
          </p>
          <ClaveApi compacta />
        </div>
      ) : paso === 'elegir' ? (
        <PasoElegir error={errorFoto} onTomar={() => tomar(true)} onGaleria={() => tomar(false)} />
      ) : paso === 'preparando' || paso === 'cargando' ? (
        <div role="status" className="py-10 text-center text-sm text-ink-soft">
          {paso === 'preparando' ? 'Preparando la foto…' : 'Cargando…'}
        </div>
      ) : paso === 'leyendo' && factura ? (
        <PasoLeyendo factura={factura} desde={leyendoDesde} onCancelar={cancelar} />
      ) : paso === 'revisar' && factura?.lectura ? (
        <Revisar
          key={`${factura.id}|${JSON.stringify(factura.lectura)}`}
          factura={factura}
          lectura={factura.lectura}
          desde={lote?.id ?? factura.loteId}
          error={errorFoto}
          onGuardado={alGuardar}
          onVerFotos={() => setVerFotos(true)}
          onOtraPagina={() => tomar(false, true)}
          onLeerOtraVez={() => leer(factura.id)}
          onDescartar={descartar}
        />
      ) : paso === 'error' && factura?.error ? (
        <PasoError
          factura={factura}
          codigo={factura.error}
          onReintentar={() => leer(factura.id)}
          onOtraFoto={async () => {
            await descartarFactura(factura.id)
            setId(undefined)
            tomar(true)
          }}
          onVerFotos={() => setVerFotos(true)}
          onDescartar={descartar}
        />
      ) : paso === 'sinLeer' && factura ? (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-ink-soft">
            {api.hay
              ? 'Esta factura todavía no se ha leído.'
              : 'Esta factura todavía no se ha leído. Para leerla, pon tu clave de la API de Claude.'}
          </p>
          {!api.hay && <ClaveApi compacta />}
          {api.hay && (
            <Button block onClick={() => leer(factura.id)}>
              Leerla ahora
            </Button>
          )}
          <Button block variant="soft" onClick={() => setVerFotos(true)}>
            Ver la foto
          </Button>
          <DangerButton onClick={descartar}>Descartar la factura</DangerButton>
        </div>
      ) : paso === 'guardada' && factura ? (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-ink-soft">
            Esta factura ya está anotada{factura.proveedor ? `: ${factura.proveedor}` : ''}
            {factura.total != null ? `, por ${money(factura.total, { decimales: 2 })}` : ''}.
          </p>
          <FotosDeFactura fotos={factura.fotos} clave={`${factura.id}:${factura.fotos.length}`} />
        </div>
      ) : null}
    </Sheet>
  )
}

// ---------------------------------------------------------------------------
// Antes de leer

function PasoElegir({ error, onTomar, onGaleria }: { error?: string; onTomar: () => void; onGaleria: () => void }) {
  const { modelo } = useClaveApi()
  const m = MODELOS.find((x) => x.id === modelo)
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <div aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-forest-50 text-forest-600">
          <IconFactura width={28} height={28} />
        </div>
        <p className="text-sm leading-relaxed text-ink-soft">
          Tómale una foto y la app saca el alimento con su tipo y sus quintales, lo demás por categoría y a qué ciclo va
          cada cosa. Antes de anotar nada, lo revisas.
        </p>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink-soft">
        <li>Toda la factura en la foto, derecha y con buena luz.</li>
        <li>Si tiene varias páginas, después de leer la primera le agregas las otras.</li>
        <li>Sin señal, la foto se guarda y se lee cuando vuelva.</li>
      </ul>
      {error && <Nota tono="error">{error}</Nota>}
      <div className="space-y-2">
        <Button block onClick={onTomar}>
          <IconCamara width={20} height={20} aria-hidden />
          Tomar la foto
        </Button>
        <Button block variant="soft" onClick={onGaleria}>
          Elegir una foto guardada
        </Button>
      </div>
      {m && (
        <p className="text-center text-xs text-ink-faint">
          Se lee con la {m.label.toLowerCase()} ({m.nombre}). Se cambia en Ajustes.
        </p>
      )}
    </div>
  )
}

function PasoLeyendo({ factura, desde, onCancelar }: { factura: Factura; desde?: number; onCancelar: () => void }) {
  const { modelo } = useClaveApi()
  const segundos = useSegundos(desde)
  const urls = useUrlsDeFotos(factura.fotos, `${factura.id}:${factura.fotos.length}`)
  const paginas = factura.fotos.length
  return (
    <div className="space-y-5">
      <div className="relative mx-auto aspect-[3/4] w-44 overflow-hidden rounded-xl2 border border-line bg-paper-sunken shadow-card">
        {urls[0] && <img src={urls[0]} alt="" className="h-full w-full object-cover" />}
        <div
          aria-hidden
          className="animate-escanear absolute inset-x-0 top-0 h-1/3 border-b-2 border-forest-500/70 bg-gradient-to-b from-transparent to-forest-400/25"
        />
        {paginas > 1 && (
          <span className="absolute bottom-2 right-2 rounded-full bg-ink/70 px-2 py-0.5 text-xs font-semibold text-paper-raised">
            {paginas} páginas
          </span>
        )}
      </div>
      <div className="text-center" role="status" aria-label={`Leyendo, ${segundos} segundos`}>
        <div className="font-display text-2xl font-semibold tnum">{segundos} s</div>
        <div className="mt-0.5 text-xs text-ink-faint">Con {nombreModelo(modelo)}</div>
      </div>
      <p className="text-center text-sm leading-relaxed text-ink-soft">
        {segundos < 45
          ? 'Saca el alimento, su tipo y los quintales, y a qué ciclo va cada cosa.'
          : 'Está tardando más de lo normal: con poca señal puede tardar hasta dos minutos.'}
      </p>
      <p className="text-center text-xs leading-relaxed text-ink-faint">
        Puedes cerrar esta hoja: la lectura sigue y la factura te espera en Inicio.
      </p>
      <Button block variant="ghost" onClick={onCancelar}>
        Cancelar la lectura
      </Button>
    </div>
  )
}

const DE_LA_CLAVE: ReadonlySet<CodigoError> = new Set(['sin_clave', 'clave_mala', 'sin_workspace', 'bloqueada'])
const DE_LA_FOTO: ReadonlySet<CodigoError> = new Set(['rechazo', 'incompleta'])

function PasoError({
  factura,
  codigo,
  onReintentar,
  onOtraFoto,
  onVerFotos,
  onDescartar,
}: {
  factura: Factura
  codigo: CodigoError
  onReintentar: () => void
  onOtraFoto: () => void
  onVerFotos: () => void
  onDescartar: () => void
}) {
  const sinSenal = codigo === 'sin_internet' || codigo === 'conexion'
  return (
    <div className="space-y-4">
      <Nota tono={sinSenal ? 'aviso' : 'error'}>{MENSAJE_ERROR[codigo]}</Nota>
      {DE_LA_CLAVE.has(codigo) && <ClaveApi compacta editar={codigo !== 'sin_clave'} onLista={onReintentar} />}
      {codigo === 'modelo' && <ElegirModelo />}
      {sinSenal && (
        <p className="text-sm leading-relaxed text-ink-soft">
          Puedes cerrar esta hoja: con la app abierta, en cuanto vuelva la señal se lee sola y te espera en Inicio.
        </p>
      )}
      {!DE_LA_CLAVE.has(codigo) && (
        <Button block variant={DE_LA_FOTO.has(codigo) ? 'soft' : 'primary'} onClick={onReintentar}>
          Intentar otra vez
        </Button>
      )}
      {DE_LA_FOTO.has(codigo) && (
        <Button block onClick={onOtraFoto}>
          <IconCamara width={20} height={20} aria-hidden />
          Tomar otra foto
        </Button>
      )}
      <Button block variant="ghost" onClick={onVerFotos}>
        {factura.fotos.length > 1 ? 'Ver las páginas' : 'Ver la foto'}
      </Button>
      <DangerButton onClick={onDescartar}>Descartar la factura</DangerButton>
      {ERROR_DE_CUENTA.has(codigo) && (
        <p className="text-center text-xs leading-relaxed text-ink-faint">
          La foto queda guardada: cuando lo arregles, se lee sin tomarla otra vez.
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// La revisión

/** Lo que el productor cambió de una propuesta. Los números, como los escribe. */
interface Cambio {
  incluir?: boolean
  categoria?: CategoriaGasto
  descripcion?: string
  monto?: string
  qq?: string
  fase?: FaseId
  loteId?: number
}

interface Final extends Propuesta {
  /** El ciclo que propuso la app, para saber si se cambió a mano. */
  sugerido?: number
}

/** Los datos de la factura que se pueden corregir si se leyeron mal. */
interface Datos {
  proveedor?: string
  rnc?: string
  ncf?: string
}

const corto = (t: string, max = 28) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t)

function Revisar({
  factura,
  lectura: leida,
  desde,
  error,
  onGuardado,
  onVerFotos,
  onOtraPagina,
  onLeerOtraVez,
  onDescartar,
}: {
  factura: Factura
  lectura: LecturaFactura
  desde?: number
  error?: string
  onGuardado: (n: number, total: number, proveedor: string) => void
  onVerFotos: () => void
  onOtraPagina: () => void
  onLeerOtraVez: () => void
  onDescartar: () => void
}) {
  const hoy = useHoy()
  const lotes = useLotes()
  const gastos = useLiveQuery(() => db.gastos.toArray(), [])
  const { ocupado, enviar } = useEnvio(true)
  const [fechaTxt, setFechaTxt] = useState<string>()
  const [datos, setDatos] = useState<Datos>({})
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [cambios, setCambios] = useState<Record<string, Cambio>>({})
  const [abierta, setAbierta] = useState<string | null>(null)
  const [pagadoPor, setPagadoPor] = useState('')
  const [otraCompra, setOtraCompra] = useState(false)
  const [enPesos, setEnPesos] = useState(false)
  const urls = useUrlsDeFotos(factura.fotos, `${factura.id}:${factura.fotos.length}`)

  const lectura = useMemo<LecturaFactura>(
    () => ({
      ...leida,
      proveedor: datos.proveedor ?? leida.proveedor,
      rnc: datos.rnc != null ? datos.rnc.replace(/\D/g, '') || undefined : leida.rnc,
      ncf: datos.ncf != null ? datos.ncf.trim().toUpperCase() || undefined : leida.ncf,
      fecha: fechaTxt || leida.fecha,
    }),
    [leida, datos, fechaTxt],
  )
  const listaLotes = useMemo(() => lotes ?? [], [lotes])
  const revision = useMemo(() => revisarFactura(lectura, { lotes: listaLotes, desde, hoy }), [lectura, listaLotes, desde, hoy])
  const signo = revision.signo

  const propuestas: Final[] = revision.propuestas.map((p) => {
    const c = cambios[p.clave] ?? {}
    const categoria = c.categoria ?? p.categoria
    const descripcion = c.descripcion ?? p.descripcion
    const monto = c.monto != null ? (leerMonto(c.monto) ?? Number.NaN) : p.monto
    const qq = c.qq != null ? (c.qq.trim() === '' ? undefined : (leerMonto(c.qq) ?? Number.NaN)) : p.cantidadQq
    return {
      ...p,
      incluir: c.incluir ?? p.incluir,
      categoria,
      descripcion,
      monto,
      cantidadQq: qq,
      qqSupuesto: c.qq != null ? undefined : p.qqSupuesto,
      fase: categoria === 'alimento' ? (c.fase ?? p.fase ?? faseDeNombre(descripcion)) : undefined,
      loteId: c.loteId ?? p.loteId,
      sugerido: p.loteId,
    }
  })
  const cambiar = (clave: string, c: Cambio) => setCambios((x) => ({ ...x, [clave]: { ...x[clave], ...c } }))

  const incluidas = propuestas.filter((p) => p.incluir)
  const suma = centavos(incluidas.reduce((a, p) => a + (Number.isFinite(p.monto) ? p.monto : 0), 0))
  const fuera = centavos(revision.total - suma)

  const duplicada = useMemo(
    () =>
      gastos
        ? buscarDuplicada(
            { ncf: lectura.ncf, rnc: lectura.rnc, proveedor: lectura.proveedor, fecha: revision.fecha, total: revision.total },
            gastos,
            factura.id,
          )
        : undefined,
    [gastos, lectura, revision.fecha, revision.total, factura.id],
  )

  const avisos = useMemo(() => {
    const todos: Aviso[] = [
      ...avisosLectura(lectura, revision),
      ...avisosFiscales({ ncf: lectura.ncf, ncfVence: lectura.ncfVence, rnc: lectura.rnc, fecha: revision.fecha }),
      ...avisosQr(factura.qr, { ncf: lectura.ncf, total: revision.total, rnc: lectura.rnc }),
    ]
    const orden = { ojo: 0, info: 1, bien: 2 }
    return todos.sort((a, b) => orden[a.nivel] - orden[b.nivel])
  }, [lectura, revision, factura.qr])
  // El QR que cuadra se dice arriba, junto al proveedor.
  const qrCuadra = avisos.some((a) => a.clave === 'qr')
  const lista = avisos.filter((a) => a.clave !== 'qr')

  const conocidos = useMemo(() => (gastos ? alimentosConocidos(gastos) : []), [gastos])
  const posibles = useMemo(() => new Set(ciclosPosibles(listaLotes, revision.fecha).map((l) => l.id)), [listaLotes, revision.fecha])
  const opcionesCiclo = useMemo(
    () =>
      [...listaLotes].sort(
        (a, b) => Number(posibles.has(b.id)) - Number(posibles.has(a.id)) || b.fechaInicio.localeCompare(a.fechaInicio),
      ),
    [listaLotes, posibles],
  )

  // Quién pagó: los socios de los ciclos de lo que se anota, por su nombre.
  const socios = useMemo(() => {
    const vistos = new Map<string, string>()
    for (const p of incluidas) {
      const l = listaLotes.find((x) => x.id === p.loteId)
      if (!l?.socios || l.socios.length < 2) continue
      l.socios.forEach((s, i) => {
        const nombre = nombreSocio(s, i)
        const k = claveNombre(nombre)
        if (k && !vistos.has(k)) vistos.set(k, nombre)
      })
    }
    return [...vistos.values()]
  }, [incluidas, listaLotes])

  const errFecha = fechaTxt != null ? errorFechaFutura(fechaTxt, hoy) : undefined
  const problemas: string[] = []
  if (!incluidas.length) problemas.push('Marca al menos una cosa para anotar.')
  for (const p of incluidas) {
    const nombre = corto(p.descripcion || categoriaLabel(p.categoria))
    if (!(p.monto > 0)) problemas.push(`Falta el monto de «${nombre}».`)
    if (p.loteId == null || !listaLotes.some((l) => l.id === p.loteId))
      problemas.push(listaLotes.length ? `Elige el ciclo de «${nombre}».` : 'Primero crea el ciclo de esta compra.')
    if (p.categoria === 'alimento' && p.cantidadQq != null && !(p.cantidadQq > 0))
      problemas.push(`Revisa los quintales de «${nombre}».`)
  }
  if (errFecha) problemas.push(errFecha)
  if (duplicada && !otraCompra) problemas.push('Esta factura ya se anotó: confirma que es otra compra.')
  if (lectura.moneda === 'USD' && !enPesos) problemas.push('Confirma que los montos ya están en pesos.')

  async function guardar() {
    const ids = await guardarFactura(factura.id, {
      fecha: revision.fecha,
      signo,
      total: revision.total,
      gastos: incluidas.map((p) => ({
        loteId: p.loteId!,
        categoria: p.categoria,
        monto: p.monto,
        descripcion: p.descripcion,
        cantidadQq: p.categoria === 'alimento' ? p.cantidadQq : undefined,
        fase: p.categoria === 'alimento' ? p.fase : undefined,
      })),
      pagadoPor: pagadoPor || undefined,
      lectura,
    })
    onGuardado(ids.length, signo * suma, lectura.proveedor)
  }

  const nombreLotes = (ids: number[]) =>
    ids
      .map((i) => listaLotes.find((l) => l.id === i)?.nombre)
      .filter(Boolean)
      .join(', ')

  const ncf = infoNcf(lectura.ncf)
  const identidad = [
    lectura.rnc && `RNC ${fmtRnc(lectura.rnc)}`,
    lectura.ncf && (ncf.valido ? `${ncf.valor} · ${ncf.tipo}` : lectura.ncf),
    lectura.numero && `N.º ${lectura.numero}`,
  ].filter(Boolean)

  return (
    <div className="space-y-5">
      {/* La factura: quién la hizo, el total y la fecha. */}
      <div className="rounded-xl2 border border-line bg-paper-raised p-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onVerFotos}
            aria-label={factura.fotos.length > 1 ? 'Ver las páginas' : 'Ver la foto'}
            className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-paper-sunken"
          >
            {urls[0] && <img src={urls[0]} alt="" className="h-full w-full object-cover" />}
            {factura.fotos.length > 1 && (
              <span className="absolute bottom-1 right-1 rounded-full bg-ink/70 px-1.5 text-[11px] font-semibold text-paper-raised">
                {factura.fotos.length}
              </span>
            )}
          </button>
          <div className="min-w-0 flex-1">
            <div className="font-display text-lg font-semibold leading-tight">
              {lectura.proveedor || 'Proveedor sin nombre'}
            </div>
            {identidad.length > 0 && <div className="mt-0.5 text-xs leading-relaxed text-ink-faint tnum">{identidad.join(' · ')}</div>}
            {qrCuadra && (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-forest-50 px-2 py-0.5 text-xs font-semibold text-forest-600">
                <IconCheck width={14} height={14} aria-hidden />
                Cuadra con el QR de la DGII
              </span>
            )}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3">
          <div>
            <div className="text-sm font-medium text-ink-soft">{signo < 0 ? 'Nota de crédito' : 'Total'}</div>
            <div className="mt-1.5 font-display text-xl font-semibold leading-tight tnum">
              {money(signo * revision.total, { decimales: 2 })}
            </div>
            {lectura.condicion && (
              <div className="mt-0.5 text-xs text-ink-faint">{lectura.condicion === 'credito' ? 'A crédito' : 'De contado'}</div>
            )}
          </div>
          <Field label="Fecha" error={errFecha}>
            <Input
              type="date"
              value={fechaTxt ?? revision.fecha}
              max={hoy}
              onChange={(e) => setFechaTxt(e.target.value)}
              className="px-3"
            />
          </Field>
        </div>
        {corrigiendo ? (
          <div className="mt-3 space-y-3 border-t border-line pt-3">
            <Field label="Proveedor">
              <Input
                value={datos.proveedor ?? leida.proveedor}
                onChange={(e) => setDatos((d) => ({ ...d, proveedor: e.target.value }))}
                autoCapitalize="words"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="RNC o cédula">
                <Input
                  inputMode="numeric"
                  value={datos.rnc ?? leida.rnc ?? ''}
                  onChange={(e) => setDatos((d) => ({ ...d, rnc: e.target.value }))}
                />
              </Field>
              <Field label="NCF">
                <Input
                  value={datos.ncf ?? leida.ncf ?? ''}
                  onChange={(e) => setDatos((d) => ({ ...d, ncf: e.target.value }))}
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </Field>
            </div>
            <button type="button" onClick={() => setCorrigiendo(false)} className="-my-2 py-2 text-sm font-semibold text-forest-600">
              Listo
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCorrigiendo(true)}
            className="-mb-2 mt-1 py-2 text-sm font-semibold text-forest-600"
          >
            Corregir proveedor, RNC o NCF
          </button>
        )}
      </div>

      {lista.length > 0 && <ListaAvisos avisos={lista} />}

      {duplicada && (
        <div className="rounded-xl border-l-4 border-clay bg-clay-tint px-4 py-3 text-sm leading-relaxed text-clay-text">
          <p>
            Esta factura ya se anotó el {fechaCorta(duplicada.fecha)}
            {nombreLotes(duplicada.lotes) ? ` en ${nombreLotes(duplicada.lotes)}` : ''}, por{' '}
            {money(duplicada.monto, { decimales: 2 })}.
          </p>
          <label className="mt-2 flex items-center gap-2.5 font-semibold">
            <input
              type="checkbox"
              checked={otraCompra}
              onChange={(e) => setOtraCompra(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-[#A03A16]"
            />
            Es otra compra: anotarla también
          </label>
        </div>
      )}

      {lectura.moneda === 'USD' && (
        <label className="flex items-center gap-2.5 rounded-xl border-l-4 border-amber-400 bg-amber-tint px-4 py-3 text-sm font-semibold text-amber-text">
          <input
            type="checkbox"
            checked={enPesos}
            onChange={(e) => setEnPesos(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-[#8A5510]"
          />
          Ya puse los montos en pesos
        </label>
      )}

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-widest text-ink-faint">Lo que se anota</span>
          <span className="text-xs text-ink-faint">{toca()} «Cambiar» para corregir</span>
        </div>
        <div className="space-y-2.5">
          {propuestas.map((p) => (
            <Tarjeta
              key={p.clave}
              p={p}
              signo={signo}
              fecha={revision.fecha}
              lotes={opcionesCiclo}
              posibles={posibles}
              gastos={gastos ?? []}
              facturaId={factura.id}
              conocidos={conocidos}
              abierta={abierta === p.clave}
              onAbrir={() => setAbierta((a) => (a === p.clave ? null : p.clave))}
              onCambio={(c) => cambiar(p.clave, c)}
            />
          ))}
        </div>
      </div>

      <div className="rounded-xl2 bg-paper-sunken px-4 py-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-medium">
            {incluidas.length
              ? `Se ${incluidas.length === 1 ? 'anota 1 gasto' : `anotan ${incluidas.length} gastos`}`
              : 'No se anota nada'}
          </span>
          <span className="font-display text-lg font-semibold tnum">{money(signo * suma, { decimales: 2 })}</span>
        </div>
        {Math.abs(fuera) > tolerancia(revision.total) && (
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            {fuera > 0
              ? `${money(fuera, { decimales: 2 })} de la factura no se anota${revision.sinExplicar ? '' : ': es lo que quitaste'}.`
              : `Es ${money(-fuera, { decimales: 2 })} más que el total de la factura: revisa los montos.`}
          </p>
        )}
      </div>

      {socios.length > 0 && (
        <Field label="¿Quién pagó?">
          <Select value={pagadoPor} onChange={(e) => setPagadoPor(e.target.value)}>
            <option value="">Común (según %)</option>
            {socios.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {error && <Nota tono="error">{error}</Nota>}

      <div className="space-y-2">
        <Button block disabled={problemas.length > 0 || ocupado} motivo={problemas[0]} onClick={enviar(guardar)}>
          {incluidas.length > 1 ? `Anotar ${incluidas.length} gastos` : 'Anotar el gasto'}
        </Button>
        <div className={clsx('grid gap-2', factura.fotos.length < MAX_PAGINAS ? 'grid-cols-2' : 'grid-cols-1')}>
          {factura.fotos.length < MAX_PAGINAS && (
            <Button variant="soft" onClick={onOtraPagina}>
              Otra página
            </Button>
          )}
          <Button variant="soft" onClick={onLeerOtraVez}>
            Leer otra vez
          </Button>
        </div>
        <DangerButton onClick={onDescartar}>Descartar la factura</DangerButton>
      </div>
    </div>
  )
}

function Tarjeta({
  p,
  signo,
  fecha,
  lotes,
  posibles,
  gastos,
  facturaId,
  conocidos,
  abierta,
  onAbrir,
  onCambio,
}: {
  p: Final
  signo: 1 | -1
  fecha: string
  lotes: Lote[]
  posibles: Set<number>
  gastos: Gasto[]
  facturaId: string
  conocidos: string[]
  abierta: boolean
  onAbrir: () => void
  onCambio: (c: Cambio) => void
}) {
  const alimento = p.categoria === 'alimento'
  const lote = lotes.find((l) => l.id === p.loteId)
  const sugerido = p.loteId === p.sugerido
  const detalle = alimento && Number.isFinite(p.monto) ? detalleAlimento(p) : undefined
  // Lo que cambió el quintal desde la última compra de ese tipo.
  const cambio = useMemo(() => {
    if (!alimento || signo < 0 || !p.cantidadQq || !(p.monto > 0)) return undefined
    const texto = cambioDePrecio(p.monto / p.cantidadQq, precioAnterior(p.fase, fecha, gastos, facturaId))
    return texto ? { texto, subio: texto.startsWith('Subió') } : undefined
  }, [alimento, signo, p.cantidadQq, p.monto, p.fase, fecha, gastos, facturaId])
  const idLista = `alimentos-${p.clave}`

  return (
    <div
      className={clsx(
        'rounded-xl2 border bg-paper-raised transition',
        p.incluir ? 'border-line' : 'border-dashed border-borde/50 bg-paper',
      )}
    >
      <div className="flex items-start gap-3 p-4">
        <input
          type="checkbox"
          checked={p.incluir}
          onChange={(e) => onCambio({ incluir: e.target.checked })}
          aria-label={`Anotar ${p.descripcion || categoriaLabel(p.categoria)}`}
          className="mt-0.5 h-5 w-5 shrink-0 accent-[#175C31]"
        />
        <div className={clsx('min-w-0 flex-1', !p.incluir && 'opacity-60')}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
              {alimento && p.fase ? nombreFase(p.fase) : categoriaLabel(p.categoria)}
            </span>
            <span className="shrink-0 font-display text-lg font-semibold tnum">
              {Number.isFinite(p.monto) ? money(signo * p.monto, { decimales: 2 }) : '—'}
            </span>
          </div>
          <div className="mt-0.5 text-sm font-medium leading-snug">{p.descripcion || categoriaLabel(p.categoria)}</div>
          {detalle && <div className="mt-1 text-xs text-ink-soft tnum">{detalle}</div>}
          {cambio && (
            <div className={clsx('mt-1 text-xs font-medium tnum', cambio.subio ? 'text-amber-text' : 'text-forest-600')}>
              {cambio.subio ? '▲' : '▼'} {cambio.texto}
            </div>
          )}
          {p.qqSupuesto && (
            <div className="mt-1 text-xs leading-relaxed text-amber-text">
              Supuse sacos de 100 lb: la factura no dice lo que pesan.
            </div>
          )}
          {alimento && !p.fase && (
            <div className="mt-1 text-xs leading-relaxed text-amber-text">No dice qué alimento es: elige el tipo.</div>
          )}
          <div className="mt-2 text-xs leading-relaxed">
            <span className="text-ink-faint">Ciclo: </span>
            <span className={clsx('font-semibold', !lote && 'text-clay-text')}>{lote?.nombre ?? 'sin elegir'}</span>
            {sugerido && p.motivoLote && (
              <span className={clsx('block', p.loteDudoso ? 'text-amber-text' : 'text-ink-faint')}>{p.motivoLote}</span>
            )}
          </div>
          {p.nota && <div className="mt-1 text-xs leading-relaxed text-ink-faint">{p.nota}.</div>}
          {p.dudosa && (
            <div className="mt-1 text-xs leading-relaxed text-amber-text">No se leyó bien: compáralo con la foto.</div>
          )}
          <button
            type="button"
            onClick={onAbrir}
            aria-expanded={abierta}
            className="-mb-2 mt-1 py-2 text-sm font-semibold text-forest-600"
          >
            {abierta ? 'Listo' : 'Cambiar'}
          </button>
        </div>
      </div>
      {abierta && (
        <div className="space-y-3 border-t border-line px-4 pb-4 pt-3">
          <Field label="Categoría">
            <Select value={p.categoria} onChange={(e) => onCambio({ categoria: e.target.value as CategoriaGasto })}>
              {CATEGORIAS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={alimento ? 'Nombre del alimento' : 'Descripción'}>
            <Input
              value={p.descripcion}
              onChange={(e) => onCambio({ descripcion: e.target.value })}
              list={alimento ? idLista : undefined}
              autoCapitalize="words"
            />
            {alimento && (
              <datalist id={idLista}>
                {conocidos.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            )}
          </Field>
          {alimento && (
            <div>
              <span className="mb-1.5 block text-sm font-medium text-ink-soft">Tipo de alimento</span>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de alimento">
                {FASES.map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={p.fase === f}
                    onClick={() => onCambio({ fase: f })}
                    className={clsx(
                      'h-11 rounded-xl border px-3 text-sm font-semibold transition',
                      p.fase === f ? 'border-2 border-forest-500 bg-forest-50 text-ink' : 'border-line bg-paper-raised text-ink-soft',
                    )}
                  >
                    {nombreFase(f)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className={clsx('grid gap-3', alimento ? 'grid-cols-2' : 'grid-cols-1')}>
            {alimento && (
              <Field label="Quintales">
                <Input
                  inputMode="decimal"
                  value={p.cantidadQq != null && Number.isFinite(p.cantidadQq) ? String(p.cantidadQq) : ''}
                  onChange={(e) => onCambio({ qq: e.target.value })}
                />
              </Field>
            )}
            <Field label={signo < 0 ? 'Monto devuelto' : 'Monto'}>
              <Input
                inputMode="decimal"
                value={Number.isFinite(p.monto) ? String(p.monto) : ''}
                onChange={(e) => onCambio({ monto: e.target.value })}
              />
            </Field>
          </div>
          <Field
            label="Ciclo"
            hint={!sugerido && lote && !posibles.has(lote.id) ? 'La fecha de la factura no cae en este ciclo.' : undefined}
          >
            <Select
              value={p.loteId != null ? String(p.loteId) : ''}
              onChange={(e) => onCambio({ loteId: e.target.value ? Number(e.target.value) : undefined })}
            >
              <option value="">Elige el ciclo</option>
              {lotes.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nombre}
                  {l.estado === 'cerrado' ? ' (cerrado)' : ''}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
    </div>
  )
}

function ListaAvisos({ avisos }: { avisos: Aviso[] }) {
  return (
    <ul className="space-y-2">
      {avisos.map((a) => (
        <li
          key={`${a.clave}|${a.texto}`}
          className={clsx(
            'flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-sm leading-relaxed',
            a.nivel === 'ojo' && 'bg-amber-tint text-amber-text',
            a.nivel === 'info' && 'bg-paper-sunken text-ink-soft',
            a.nivel === 'bien' && 'bg-forest-50 text-forest-700',
          )}
        >
          {a.nivel === 'bien' ? (
            <IconCheck width={18} height={18} aria-hidden className="mt-0.5 shrink-0" />
          ) : a.nivel === 'ojo' ? (
            <IconAlerta width={18} height={18} aria-hidden className="mt-0.5 shrink-0" />
          ) : (
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-faint" />
          )}
          <span>{a.texto}</span>
        </li>
      ))}
    </ul>
  )
}

function Nota({ tono, children }: { tono: 'error' | 'aviso'; children: ReactNode }) {
  return (
    <div
      role={tono === 'error' ? 'alert' : 'status'}
      className={clsx(
        'rounded-xl border-l-4 px-4 py-3 text-sm leading-relaxed',
        tono === 'error' ? 'border-clay bg-clay-tint text-clay-text' : 'border-amber-400 bg-amber-tint text-amber-text',
      )}
    >
      {children}
    </div>
  )
}

/** Las páginas de la factura, a lo ancho: se agrandan con los dedos. */
export function FotosDeFactura({ fotos, clave }: { fotos: FotoFactura[]; clave: string }) {
  const urls = useUrlsDeFotos(fotos, clave)
  return (
    <div className="space-y-3">
      {urls.map((u, i) => (
        <img
          key={u}
          src={u}
          alt={urls.length > 1 ? `Página ${i + 1} de la factura` : 'La factura'}
          className="w-full rounded-xl border border-line bg-paper-sunken"
        />
      ))}
    </div>
  )
}
