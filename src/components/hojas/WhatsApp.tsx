import { useState, type MouseEvent } from 'react'
import { clsx } from 'clsx'
import { Button, Field, Input, Sheet, Textarea } from '../ui'
import { toast } from '../confirm'
import { useSettings } from '../../lib/hooks'
import { getSettings, saveSettings } from '../../lib/settings'
import { enlaceWhatsApp, numeroWhatsApp } from '../../lib/whatsapp'

// El mensaje de WhatsApp ya escrito, para leerlo y cambiarlo antes de
// mandarlo. El número de cada quien se escribe una vez: queda en los ajustes
// de la granja, también en la computadora, y la próxima vez ya está.
export function WhatsAppSheet({
  open,
  onClose,
  titulo,
  mensaje,
  etiquetaTel,
  recordar = [],
}: {
  open: boolean
  onClose: () => void
  titulo: string
  mensaje: string
  /** «WhatsApp de Juan», «WhatsApp del suplidor». */
  etiquetaTel: string
  /** Dónde se busca su número, el primero que tenga uno, y dónde se guarda. */
  recordar?: string[]
}) {
  const { telefonos } = useSettings()
  const guardado = recordar.map((k) => telefonos[k]).find(Boolean) ?? ''
  const [texto, setTexto] = useState(mensaje)
  const [tel, setTel] = useState(guardado)

  // Al abrirla, y si cambian con ella abierta, el mensaje y el número se ponen
  // a los de ahora. Se hace al dibujar y no en un efecto: así no se ve ni un
  // instante lo de la vez pasada.
  const deAhora = open ? `${mensaje}\u0000${guardado}` : undefined
  const [puesto, setPuesto] = useState(deAhora)
  if (deAhora !== puesto) {
    setPuesto(deAhora)
    if (deAhora !== undefined) {
      setTexto(mensaje)
      setTel(guardado)
    }
  }

  const numero = numeroWhatsApp(tel)
  const error = tel.trim() && !numero ? 'Falta el código de área: 809, 829 u 849.' : undefined

  // El número se guarda al abrir WhatsApp, que es cuando se sabe que está bien.
  // Si se borró, se olvida. Con un número a medias no se abre: el mensaje
  // saldría sin destinatario y no se sabría por qué.
  function alAbrir(e: MouseEvent<HTMLAnchorElement>) {
    if (error) {
      e.preventDefault()
      return
    }
    const limpio = tel.trim()
    const actuales = getSettings().telefonos
    if (recordar.some((k) => (actuales[k] ?? '') !== limpio)) {
      const nuevos = { ...actuales }
      for (const k of recordar) {
        if (limpio) nuevos[k] = limpio
        else delete nuevos[k]
      }
      saveSettings({ telefonos: nuevos })
    }
    onClose()
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      toast('Mensaje copiado')
    } catch {
      toast('No se pudo copiar: selecciónalo y cópialo a mano')
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={titulo}>
      <div className="space-y-4">
        <Field label="Mensaje" hint="Cámbialo si quieres: se manda como quede aquí.">
          <Textarea rows={renglones(texto)} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </Field>
        <Field
          label={etiquetaTel}
          error={error}
          hint={
            !numero
              ? 'Si lo dejas vacío, WhatsApp te deja elegir a quién mandarlo.'
              : recordar.length
                ? 'Se guarda para la próxima vez.'
                : undefined
          }
        >
          <Input
            type="tel"
            name="whatsapp"
            inputMode="tel"
            autoComplete="off"
            value={tel}
            onChange={(e) => setTel(e.target.value)}
            placeholder="809 555 1234"
            aria-invalid={!!error}
          />
        </Field>
        <a
          href={enlaceWhatsApp(texto, numero)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={alAbrir}
          aria-disabled={!!error || undefined}
          className={clsx(
            'flex h-14 w-full items-center justify-center rounded-full bg-forest-600 px-5 text-base font-semibold text-paper-raised shadow-card transition hover:bg-forest-700 active:scale-[0.97]',
            error && 'opacity-40',
          )}
        >
          Abrir WhatsApp
        </a>
        <Button variant="ghost" block onClick={copiar}>
          Copiar el mensaje
        </Button>
      </div>
    </Sheet>
  )
}

// Tan alto como el mensaje, sin pasarse: unas 36 letras caben en cada renglón
// del teléfono. Uno corto no deja media hoja vacía; uno largo corre por dentro.
const renglones = (texto: string) =>
  Math.min(10, Math.max(4, texto.split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 36)), 0)))
