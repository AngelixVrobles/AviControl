import type { SVGProps } from 'react'
import { ANILLO, POLLITO, RADIO_TEJA, TINTA_MARCA } from '../lib/marca'

const base = (props: SVGProps<SVGSVGElement>) => ({
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  ...props,
})

export const IconHome = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 11.5 12 4l8 7.5" />
    <path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9" />
  </svg>
)

// Los ciclos son los pollos: el pulso de antes parecía cosa de hospital.
export const IconPollito = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="14" cy="7" r="3.2" />
    <path d="m17.2 6.6 2.8.9-2.6 1.1" />
    <path d="M11.2 9.3C7.3 9.6 4.5 12.2 4.5 15c0 2.6 2.4 4.5 6 4.5h1.5c3.3 0 5.5-2.3 5.5-5.2 0-1.5-.6-2.9-1.6-3.9" />
    <path d="M10 19.5v2M13 19.5v2" />
    <path d="M8.3 13.6c1.3 1.1 3.2 1.3 4.7.5" />
  </svg>
)

export const IconChart = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </svg>
)

export const IconGear = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" />
  </svg>
)

export const IconPlus = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)

export const IconChevron = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m9 6 6 6-6 6" />
  </svg>
)

export const IconBack = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m15 6-6 6 6 6" />
  </svg>
)

// La etiqueta de precio: la balanza de antes, de un solo plato, se leía como
// una copa de trofeo.
export const IconVenta = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
    <circle cx="7.5" cy="7.5" r="1.5" />
  </svg>
)

export const IconPesa = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6.5 8h11l2.2 11.5a1 1 0 0 1-1 1.2H5.3a1 1 0 0 1-1-1.2L6.5 8Z" />
    <path d="M9.2 8a2.8 2.8 0 0 1 5.6 0" />
  </svg>
)

export const IconMoney = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
  </svg>
)

export const IconTrend = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M3 17 9 11l4 4 8-8" />
    <path d="M21 12V7h-5" />
  </svg>
)

export const IconLapiz = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ strokeWidth: 2, ...p })}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
)

export const IconClose = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
)

export const IconAlerta = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 3.5 21.5 20h-19L12 3.5Z" />
    <path d="M12 10v4M12 17.2v.1" />
  </svg>
)

export const IconVacuna = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m19 5-8.5 8.5M14 3l7 7M17.5 6.5 19 5M5 19l3.5-3.5M10.5 8.5l5 5-4 4a2 2 0 0 1-2.8 0L6.5 15.3a2 2 0 0 1 0-2.8l4-4Z" />
    <path d="M3 21l2-2" />
  </svg>
)

export const IconTrofeo = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="9" r="5.5" />
    <path d="m9.5 13.5-2 7L12 18l4.5 2.5-2-7" />
  </svg>
)

export const IconCheck = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m4.5 12.5 5 5 10-11" />
  </svg>
)

// La factura: la hoja con el corte de abajo en dientes, como sale de la caja.
export const IconFactura = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M5.5 3h13v18l-2.6-1.6-2.6 1.6-2.6-1.6-2.6 1.6-2.6-1.6V3Z" />
    <path d="M9 8h6M9 11.5h6M9 15h3.5" />
  </svg>
)

export const IconCamara = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 8h3l1.6-2.4a1 1 0 0 1 .8-.6h5.2a1 1 0 0 1 .8.6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)

// La marca: el anillo del ciclo con el pollito de un día adentro. Las formas
// salen de lib/marca, las mismas de public/icon.svg.
export function LogoAviControl({
  size = 32,
  tile = false,
  ...props
}: { size?: number; tile?: boolean } & SVGProps<SVGSVGElement>) {
  // Por debajo de 40 px el ala, el ojo y las patas no se ven: el anillo se
  // engrosa y el pollito queda en silueta.
  const chico = size < 40
  const t = TINTA_MARCA
  const anillo = tile ? t.anillo : 'currentColor'
  const pollito = tile ? t.pollito : 'currentColor'
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="none" aria-hidden {...props}>
      {tile && <rect width="512" height="512" rx={RADIO_TEJA} fill={t.fondo} />}
      <path
        d={ANILLO}
        fill={anillo}
        {...(chico ? { stroke: anillo, strokeWidth: 16, strokeLinejoin: 'round' as const } : {})}
      />
      {!chico &&
        POLLITO.patas.map((p) => (
          <rect key={p.x} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.w / 2} fill={tile ? t.pico : 'currentColor'} />
        ))}
      <circle {...POLLITO.cuerpo} fill={pollito} />
      <circle {...POLLITO.cabeza} fill={pollito} />
      <path d={POLLITO.pico} fill={tile ? t.pico : 'currentColor'} />
      {tile && !chico && (
        <>
          <path d={POLLITO.ala} fill={t.ala} />
          <circle {...POLLITO.ojo} fill={t.fondo} />
        </>
      )}
    </svg>
  )
}

// La computadora de la granja: la que ve lo mismo que el teléfono.
export const IconComputadora = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3" y="4" width="18" height="12" rx="1.5" />
    <path d="M9 20h6M12 16v4" />
  </svg>
)

export const IconSincronizar = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M19.5 10A7.5 7.5 0 0 0 6 6.6L4.5 8" />
    <path d="M4.5 4v4h4" />
    <path d="M4.5 14A7.5 7.5 0 0 0 18 17.4l1.5-1.4" />
    <path d="M19.5 20v-4h-4" />
  </svg>
)

// La tabla: renglones y columnas, como la hoja de control.
export const IconTabla = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3" y="4" width="18" height="16" rx="1.5" />
    <path d="M3 9.5h18M3 14.8h18M9.5 9.5V20" />
  </svg>
)

// Lo que te deben: la mano que recibe.
export const IconCobrar = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="15" cy="7.5" r="3.5" />
    <path d="M3 14h3.5l2.6 1.8h4.4a1.5 1.5 0 0 1 0 3H9" />
    <path d="M3 20.5h9.6l7.3-3.7a1.6 1.6 0 0 0-1.5-2.8L14.5 15.8" />
  </svg>
)

// Lo que debe la granja: la libreta del colmado.
export const IconLibreta = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
    <path d="M9 3v18M12.5 8h3.5M12.5 12h3.5" />
  </svg>
)

export const IconTeclado = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="2.5" y="6" width="19" height="12" rx="1.5" />
    <path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M8 14h8" />
  </svg>
)

// Decir el día: el micrófono del teclado.
export const IconMicrofono = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
  </svg>
)

// Lo que dice la IA: un destello grande y uno chico.
export const IconChispas = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M10 3.5c.7 3.9 2.6 5.8 6.5 6.5-3.9.7-5.8 2.6-6.5 6.5-.7-3.9-2.6-5.8-6.5-6.5 3.9-.7 5.8-2.6 6.5-6.5Z" />
    <path d="M18 14.5c.35 1.75 1.25 2.65 3 3-1.75.35-2.65 1.25-3 3-.35-1.75-1.25-2.65-3-3 1.75-.35 2.65-1.25 3-3Z" />
  </svg>
)

export const IconCampana = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2Z" />
    <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
  </svg>
)

export const IconCalendario = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    <path d="M8 13.5h2M14 13.5h2M8 16.8h2" />
  </svg>
)

export const IconCorreo = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
    <path d="m4.5 7 7.5 6 7.5-6" />
  </svg>
)
