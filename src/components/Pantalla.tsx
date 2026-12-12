import { useState } from 'react'
import { esteAparato } from '../lib/aparato'
import { elegirTema, leerTema, type Tema } from '../lib/tema'
import { Banda, Seccion, Segmentado } from './ui'

const OPCIONES: { id: Tema; label: string }[] = [
  { id: 'auto', label: 'Automático' },
  { id: 'claro', label: 'Claro' },
  { id: 'oscuro', label: 'Oscuro' },
]

// De día, al sol, el claro se lee mejor; de noche en el galpón, el oscuro no
// encandila. Por eso lo normal es que siga al aparato, que suele cambiar solo
// al caer la tarde.
export function SeccionPantalla() {
  const [tema, setTema] = useState(leerTema)
  const aparato = esteAparato()

  return (
    <>
      <Seccion
        className="mb-3 mt-8"
        etiqueta="Pantalla"
        nota={`En automático, la app se pone oscura cuando ${aparato} lo está, por ejemplo de noche. Claro u oscuro la dejan siempre así en ${aparato}.`}
      />
      <Banda className="px-5 py-4">
        <Segmentado
          etiqueta="Cómo se ve la pantalla"
          valor={tema}
          onCambio={(t) => {
            setTema(t)
            elegirTema(t)
          }}
          opciones={OPCIONES}
          className="w-full"
        />
      </Banda>
    </>
  )
}
