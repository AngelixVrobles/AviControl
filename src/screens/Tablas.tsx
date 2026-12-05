import { useMemo, useState } from 'react'
import { clsx } from 'clsx'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router-dom'
import { db, type Gasto, type Ingreso, type Lote, type Registro } from '../db/schema'
import { useLoteData, useSettings } from '../lib/hooks'
import { alimentoPorTipo } from '../lib/alimentos'
import { hojasDelCiclo } from '../lib/exportar'
import { crearXlsx, TIPO_XLSX } from '../lib/xlsx'
import { entregarArchivo, nombreArchivo } from '../lib/archivo'
import { num, plural } from '../lib/format'
import {
  TIPOS_TABLA,
  celda,
  columnasDias,
  columnasGastos,
  columnasVentas,
  esTipoTabla,
  ordenar,
  totalDe,
  type Columna,
  type TipoTabla,
} from '../lib/tablas'
import { Button, EmptyState, Pestanas, Select } from '../components/ui'
import { GastoSheet, IngresoSheet, RegistroSheet } from '../components/sheets'
import { useAtajos } from '../components/atajos'
import { toast } from '../components/confirm'
import { IconPlus, IconTabla } from '../components/icons'

// Para revisar en la computadora lo que se anotó en el teléfono: un ciclo (o
// todos) en renglones, con los totales abajo. Un clic en un renglón lo corrige.

type Fila = Registro | Gasto | Ingreso
type Hoja = 'registro' | 'gasto' | 'ingreso'
const HOJA_DE: Record<TipoTabla, Hoja> = { dias: 'registro', gastos: 'gasto', ventas: 'ingreso' }
const NUEVO: Record<TipoTabla, string> = { dias: 'Anotar día', gastos: 'Anotar gasto', ventas: 'Anotar venta' }
const QUE: Record<TipoTabla, [string, string]> = {
  dias: ['día anotado', 'días anotados'],
  gastos: ['gasto', 'gastos'],
  ventas: ['venta', 'ventas'],
}

/** El ciclo que se abre sin elegir: el último en curso, o el último que hubo. */
function cicloInicial(lotes: Lote[]): number | 'todos' {
  const propios = lotes.filter((l) => !l.compartido)
  const enOrden = (xs: Lote[]) => [...xs].sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio))
  return enOrden(propios.filter((l) => l.estado === 'activo'))[0]?.id ?? enOrden(propios)[0]?.id ?? 'todos'
}

export function Tablas() {
  const [params, setParams] = useSearchParams()
  const settings = useSettings()
  const tipoParam = params.get('t')
  const tipo: TipoTabla = esTipoTabla(tipoParam) ? tipoParam : 'dias'
  const lotes = useLiveQuery(() => db.lotes.toArray(), [])
  const c = params.get('c')
  const ciclo: number | 'todos' | undefined =
    lotes == null
      ? undefined
      : c === 'todos'
        ? 'todos'
        : c && lotes.some((l) => l.id === Number(c))
          ? Number(c)
          : cicloInicial(lotes)

  function cambiar(clave: 't' | 'c', valor: string) {
    const p = new URLSearchParams(params)
    p.set(clave, valor)
    setParams(p, { replace: true })
  }

  const filas = useLiveQuery(async (): Promise<Fila[] | undefined> => {
    if (ciclo === undefined) return undefined
    const tabla = tipo === 'dias' ? db.registros : tipo === 'gastos' ? db.gastos : db.ingresos
    return ciclo === 'todos' ? tabla.toArray() : tabla.where('loteId').equals(ciclo).toArray()
  }, [tipo, ciclo])

  const [orden, setOrden] = useState({ col: 'fecha', asc: true })
  const [hoja, setHoja] = useState<{ que: Hoja; loteId: number; editar?: Fila }>()
  const [abierta, setAbierta] = useState(false)

  const porId = useMemo(() => new Map((lotes ?? []).map((l) => [l.id, l])), [lotes])
  const contexto = { lotes: porId, unidad: settings.unidadAlimento, conCiclo: ciclo === 'todos' }
  const lista = filas ?? []
  const columnas = (
    tipo === 'dias'
      ? columnasDias(lista as Registro[], contexto)
      : tipo === 'gastos'
        ? columnasGastos(lista as Gasto[], contexto)
        : columnasVentas(lista as Ingreso[], contexto)
  ) as Columna<Fila>[]
  const colOrden = columnas.find((x) => x.id === orden.col) ?? columnas[0]
  const enOrden = ordenar(lista, colOrden, colOrden.id === orden.col ? orden.asc : true)

  const elegido = typeof ciclo === 'number' ? porId.get(ciclo) : undefined
  // Se anota en un ciclo en curso que es de la granja; lo de un socio se mira.
  const anotable = elegido && elegido.estado === 'activo' && !elegido.compartido
  const corregible = lista.some((f) => {
    const l = f.loteId != null ? porId.get(f.loteId) : undefined
    return l && !l.compartido
  })

  function abrir(que: Hoja, loteId: number, editar?: Fila) {
    setHoja({ que, loteId, editar })
    setAbierta(true)
  }
  function corregir(f: Fila) {
    const l = f.loteId != null ? porId.get(f.loteId) : undefined
    if (!l) return toast('Ese renglón no es de ningún ciclo.')
    if (l.compartido) return toast(`Es una copia de ${l.compartido.de}: se mira, no se cambia.`)
    abrir(HOJA_DE[tipo], l.id, f)
  }

  useAtajos(
    anotable
      ? {
          r: () => abrir('registro', elegido.id),
          g: () => abrir('gasto', elegido.id),
          v: () => abrir('ingreso', elegido.id),
        }
      : {},
  )

  if (!lotes) return <div role="status" aria-label="Cargando" className="mt-6 h-64 animate-pulse rounded-xl2 bg-paper-sunken" />

  return (
    <div className="animate-rise pt-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold">Tablas</h1>
        {typeof ciclo === 'number' && <DescargarExcel loteId={ciclo} />}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="w-full sm:w-72">
          <span className="sr-only">Ciclo</span>
          <Select value={String(ciclo ?? '')} onChange={(e) => cambiar('c', e.target.value)}>
            <option value="todos">Todos los ciclos</option>
            {[...lotes]
              .sort((a, b) => Number(b.estado === 'activo') - Number(a.estado === 'activo') || b.fechaInicio.localeCompare(a.fechaInicio))
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nombre}
                  {l.compartido ? ` · de ${l.compartido.de}` : l.estado === 'activo' ? ' · en curso' : ''}
                </option>
              ))}
          </Select>
        </label>
        <Pestanas
          className="w-full sm:w-80"
          etiqueta="Qué ver"
          valor={tipo}
          onCambio={(t) => cambiar('t', t)}
          opciones={TIPOS_TABLA}
        />
        {anotable && (
          <Button variant="soft" className="ml-auto h-11 py-0" onClick={() => abrir(HOJA_DE[tipo], elegido.id)}>
            <IconPlus width={18} height={18} aria-hidden />
            {NUEVO[tipo]}
          </Button>
        )}
      </div>

      {filas == null ? (
        <div className="mt-5 h-64 animate-pulse rounded-xl2 bg-paper-sunken" />
      ) : lista.length === 0 ? (
        <EmptyState
          className="mt-5"
          icon={<IconTabla width={28} height={28} />}
          title={`Sin ${QUE[tipo][1]}`}
          text={
            ciclo === 'todos'
              ? 'Todavía no se ha anotado nada de esto en ningún ciclo.'
              : 'En este ciclo todavía no se ha anotado nada de esto.'
          }
        />
      ) : (
        <>
          <p className="mt-4 text-sm text-ink-soft tnum">
            {num(lista.length)} {plural(lista.length, ...QUE[tipo])}
            {corregible ? '. Un clic en un renglón lo corrige.' : ''}
          </p>
          <TablaDeFilas
            filas={enOrden}
            columnas={columnas}
            orden={{ col: colOrden.id, asc: colOrden.id === orden.col ? orden.asc : true }}
            onOrden={(col) => setOrden((o) => ({ col, asc: o.col === col ? !o.asc : true }))}
            onFila={corregir}
            tipo={tipo}
          />
        </>
      )}

      <HojasDeLaTabla
        loteId={hoja?.loteId}
        que={hoja?.que}
        editar={hoja?.editar}
        abierta={abierta}
        onClose={() => setAbierta(false)}
      />
    </div>
  )
}

function TablaDeFilas({
  filas,
  columnas,
  orden,
  onOrden,
  onFila,
  tipo,
}: {
  filas: Fila[]
  columnas: Columna<Fila>[]
  orden: { col: string; asc: boolean }
  onOrden: (col: string) => void
  onFila: (f: Fila) => void
  tipo: TipoTabla
}) {
  const totales = columnas.map((c) => totalDe(filas, c))
  const conTotales = totales.some((t) => t != null)
  return (
    // La tabla corre por dentro, con los títulos arriba y los totales abajo
    // siempre a la vista: en un ciclo de 45 días, al bajar se perdía qué era cada columna.
    <div className="mt-2 max-h-[calc(100dvh-13rem)] overflow-auto rounded-xl2 border border-line bg-paper-raised">
      <table className="w-full border-separate border-spacing-0 text-sm tnum">
        <thead>
          <tr>
            {columnas.map((c) => {
              const marcada = orden.col === c.id
              // En las de números la flecha va a la izquierda: así el título cae
              // justo encima de las cifras, que van pegadas a la derecha.
              const flecha = (
                <span aria-hidden className={clsx('w-3 shrink-0 text-xs', !marcada && 'invisible')}>
                  {orden.asc ? '▲' : '▼'}
                </span>
              )
              return (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={marcada ? (orden.asc ? 'ascending' : 'descending') : undefined}
                  className="sticky top-0 z-10 border-b border-line bg-paper-raised p-0 font-medium text-ink-soft"
                >
                  <button
                    type="button"
                    onClick={() => onOrden(c.id)}
                    className={clsx(
                      'flex h-11 w-full items-center gap-1 whitespace-nowrap px-3 transition hover:text-ink',
                      c.numero ? 'justify-end text-right' : 'text-left',
                      marcada && 'font-semibold text-ink',
                    )}
                  >
                    {c.numero && flecha}
                    {c.titulo}
                    {!c.numero && flecha}
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr
              key={`${tipo}-${f.id}`}
              onClick={() => onFila(f)}
              className="cursor-pointer transition hover:bg-forest-50/60"
            >
              {columnas.map((c, i) => (
                <td
                  key={c.id}
                  className={clsx(
                    'border-b border-line/70 px-3 py-2',
                    c.numero ? 'whitespace-nowrap text-right' : 'max-w-[18rem] truncate',
                    i === 0 && 'whitespace-nowrap font-medium',
                    c.id === 'nota' || c.id === 'descripcion' ? 'text-ink-soft' : undefined,
                  )}
                >
                  {i === 0 ? (
                    // El renglón se abre con el ratón; con el teclado, desde aquí.
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onFila(f)
                      }}
                      className="-mx-1 rounded px-1 text-left hover:underline"
                    >
                      {celda(f, c)}
                    </button>
                  ) : (
                    celda(f, c)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {conTotales && (
          <tfoot>
            <tr>
              {columnas.map((c, i) => (
                <td
                  key={c.id}
                  className={clsx(
                    'sticky bottom-0 border-t-2 border-line bg-paper-sunken px-3 py-2.5 font-semibold',
                    c.numero ? 'whitespace-nowrap text-right' : 'text-left',
                  )}
                >
                  {i === 0 ? 'Total' : (totales[i] ?? '')}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

/** Las hojas de siempre, con los datos del ciclo del renglón. */
function HojasDeLaTabla({
  loteId,
  que,
  editar,
  abierta,
  onClose,
}: {
  loteId?: number
  que?: Hoja
  editar?: Fila
  abierta: boolean
  onClose: () => void
}) {
  const data = useLoteData(loteId)
  if (!data) return null
  const { lote, registros, gastos, ingresos, aplicaciones, metrics } = data
  return (
    <>
      <RegistroSheet
        lote={lote}
        registros={registros}
        ingresos={ingresos}
        alimentos={alimentoPorTipo(lote, registros, gastos, metrics)}
        open={abierta && que === 'registro'}
        onClose={onClose}
        editar={que === 'registro' ? (editar as Registro | undefined) : undefined}
      />
      <GastoSheet
        lote={lote}
        open={abierta && que === 'gasto'}
        onClose={onClose}
        editar={que === 'gasto' ? (editar as Gasto | undefined) : undefined}
      />
      <IngresoSheet
        lote={lote}
        metrics={metrics}
        registros={registros}
        gastos={gastos}
        ingresos={ingresos}
        aplicaciones={aplicaciones}
        open={abierta && que === 'ingreso'}
        onClose={onClose}
        editar={que === 'ingreso' ? (editar as Ingreso | undefined) : undefined}
      />
    </>
  )
}

/** La hoja de cálculo del ciclo, la misma que se manda desde Dinero. */
function DescargarExcel({ loteId }: { loteId: number }) {
  const data = useLoteData(loteId)
  const settings = useSettings()
  if (!data) return null
  async function descargar() {
    const bytes = crearXlsx(hojasDelCiclo(data!, settings.granja, settings.galpones))
    try {
      const como = await entregarArchivo(new File([bytes], `${nombreArchivo(data!.lote.nombre)}.xlsx`, { type: TIPO_XLSX }))
      if (como === 'descargado') toast('Hoja descargada: la encuentras en Descargas.')
    } catch {
      toast('No se pudo armar la hoja. Inténtalo de nuevo.')
    }
  }
  return (
    <Button variant="ghost" className="h-11 py-0 text-sm" onClick={() => void descargar()}>
      Descargar en Excel
    </Button>
  )
}
