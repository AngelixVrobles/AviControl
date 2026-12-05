import { useLiveQuery } from 'dexie-react-hooks'
import { leerRespaldo } from '../db/respaldo'
import { hoyISO } from '../lib/format'
import { useSettings } from '../lib/hooks'
import { descargaSegura, entregarArchivo, type ComoSeGuardo } from '../lib/archivo'
import { nombreRespaldo } from '../lib/respaldo'
import { saveSettings } from '../lib/settings'
import { toast } from './confirm'
import { enComputadora } from '../lib/aparato'

// El respaldo se arma antes del toque y se mantiene al día con la base: Safari
// solo deja abrir el menú de compartir justo después de tocar, y leer todas las
// tablas en ese momento podía hacer que el permiso caducara.
export function useRespaldo() {
  const settings = useSettings()
  const json = useLiveQuery(() => leerRespaldo(settings), [settings])

  async function respaldar() {
    const texto = json ?? (await leerRespaldo(settings))
    const archivo = new File([texto], nombreRespaldo(), { type: 'application/json' })
    let como: ComoSeGuardo
    try {
      como = await entregarArchivo(archivo, { comoTexto: true })
    } catch {
      toast('No se pudo guardar el respaldo. Inténtalo de nuevo.')
      return
    }
    // Solo cuenta como respaldo lo que se guardó: antes se marcaba «hoy» aunque
    // el archivo no hubiera llegado a ninguna parte.
    if (como === 'cancelado') return
    // En el teléfono, si no se pudo compartir y se descargó, el respaldo se
    // quedó en el mismo teléfono: no se da por hecho, y el aviso sigue.
    if (como === 'descargado' && !descargaSegura()) {
      toast('Se quedó en el teléfono. Toca Respaldar otra vez y mándalo por WhatsApp, el correo o Drive.')
      return
    }
    saveSettings({ ultimoRespaldo: hoyISO() })
    toast(
      como === 'compartido'
        ? 'Respaldo guardado.'
        : enComputadora()
          ? 'Respaldo descargado: está en la carpeta de descargas.'
          : 'Respaldo descargado. Pásalo fuera del teléfono: WhatsApp, el correo o Drive.',
    )
  }

  return { respaldar, listo: json != null }
}
