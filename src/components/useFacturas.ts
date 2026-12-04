import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Factura, type FotoFactura } from '../db/schema'
import { leerPendientes, leyendoDesde, suscribirLecturas } from '../db/factura'
import { toast } from './confirm'

/** Desde cuándo se está leyendo esa factura, o nada si no se está leyendo. */
export function useLecturaEnCurso(id?: string): number | undefined {
  return useSyncExternalStore(suscribirLecturas, () => leyendoDesde(id))
}

/** Los segundos que van, al día cada segundo mientras `desde` exista. */
export function useSegundos(desde?: number): number {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (desde == null) return
    setAhora(Date.now())
    const t = window.setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [desde])
  return desde == null ? 0 : Math.max(0, Math.round((ahora - desde) / 1000))
}

/** Las facturas que esperan: sin leer, o leídas y sin revisar. La más vieja primero. */
export function useFacturasPorRevisar(): Factura[] | undefined {
  return useLiveQuery(async () => {
    const f = await db.facturas.where('estado').anyOf('pendiente', 'leida').toArray()
    return f.sort((a, b) => a.creado - b.creado)
  }, [])
}

/**
 * Las facturas que se tomaron sin señal se leen solas cuando vuelve, con la app
 * abierta: al abrirla y cada vez que el teléfono recupera la conexión.
 */
export function useLeerPendientes() {
  useEffect(() => {
    let vivo = true
    const leer = () => {
      leerPendientes()
        .then((leidas) => {
          if (!vivo || !leidas.length) return
          const de = leidas.length === 1 && leidas[0].proveedor ? ` de ${leidas[0].proveedor}` : ''
          toast(
            leidas.length === 1
              ? `Se leyó la factura${de}: revísala en Inicio.`
              : `Se leyeron ${leidas.length} facturas: revísalas en Inicio.`,
          )
        })
        .catch(() => {})
    }
    leer()
    window.addEventListener('online', leer)
    return () => {
      vivo = false
      window.removeEventListener('online', leer)
    }
  }, [])
}

/**
 * Las fotos como direcciones para <img>, soltadas al dejar de usarse. La base
 * de datos entrega otra copia de las fotos con cada cambio: la `clave` dice
 * cuándo son otras de verdad, para no recargar la imagen a cada rato.
 */
export function useUrlsDeFotos(fotos: FotoFactura[] | undefined, clave: string): string[] {
  const [urls, setUrls] = useState<string[]>([])
  const actuales = useRef(fotos)
  actuales.current = fotos
  useEffect(() => {
    const lista = actuales.current
    if (!lista?.length) {
      setUrls([])
      return
    }
    const nuevas = lista.map((f) => URL.createObjectURL(new Blob([f.datos], { type: f.tipo })))
    setUrls(nuevas)
    return () => nuevas.forEach((u) => URL.revokeObjectURL(u))
  }, [clave])
  return urls
}
