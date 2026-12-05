import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { leerEstado, suscribir } from '../db/sincronia'
import { leerConexion, type Conexion } from '../lib/conexion'

/** Con qué granja está conectada esta computadora, al día con lo que se guarda. */
export function useConexion(): Conexion | null {
  const [c, setC] = useState(leerConexion)
  useEffect(() => {
    const f = () => setC(leerConexion())
    window.addEventListener('conexion-changed', f)
    // Otra pestaña con la app abierta la conectó o la desconectó.
    window.addEventListener('storage', f)
    return () => {
      window.removeEventListener('conexion-changed', f)
      window.removeEventListener('storage', f)
    }
  }, [])
  return c
}

export function useSincronia() {
  const estado = useSyncExternalStore(suscribir, leerEstado)
  const conexion = useConexion()
  const pendientes = useLiveQuery(() => db.cambios.count(), [], 0)
  return { ...estado, conexion, pendientes }
}
