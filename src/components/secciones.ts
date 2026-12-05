import { IconChart, IconCobrar, IconGear, IconHome, IconLibreta, IconPollito, IconTabla } from './icons'

// Las partes de la app, en el orden de la barra de la computadora. Las teclas
// del 1 al 7 llevan a cada una.
export const SECCIONES = [
  { to: '/', label: 'Inicio', Icon: IconHome, end: true },
  { to: '/lotes', label: 'Ciclos', Icon: IconPollito, end: false },
  { to: '/tablas', label: 'Tablas', Icon: IconTabla, end: false },
  { to: '/reportes', label: 'Reportes', Icon: IconChart, end: false },
  { to: '/cobros', label: 'Te deben', Icon: IconCobrar, end: false },
  { to: '/deudas', label: 'Deudas', Icon: IconLibreta, end: false },
  { to: '/ajustes', label: 'Ajustes', Icon: IconGear, end: false },
] as const
