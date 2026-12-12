// Los colores de la app, en claro y en oscuro. Cada uno es una variable CSS con
// su pareja oscura: las clases de siempre (bg-paper, text-ink-faint…) cambian
// solas y casi ninguna pantalla tiene que saber que existe el modo oscuro.
//
// El oscuro salió de las pantallas aprobadas en Figma, medidas píxel a píxel:
// verde casi negro y no negro puro, letra crema y no blanca, lo que sube del
// fondo más claro y lo hundido más oscuro, y los colores aclarados para que se
// vean sobre oscuro. Todo texto pasa AA en los dos temas: una prueba lo revisa.
export const PALETA = {
  claro: {
    paper: '#F7F5EF',
    'paper-raised': '#FFFEFA',
    'paper-sunken': '#EDE9DD',
    ink: '#14201A',
    'ink-soft': '#3A4840',
    // 4.9 sobre el fondo hundido: el de antes se quedaba en 4.48, debajo de AA.
    'ink-faint': '#5A675F',
    line: '#DCD6C7',
    // El borde de lo que se llena. `line` separa y no tiene que verse mucho,
    // pero una casilla con ese borde (1.4 de contraste) desaparecía al sol:
    // este pasa de 3, lo que pide un control para distinguirse.
    borde: '#8A8374',
    // Una sola familia. Antes convivían `forest` y `green` con los mismos
    // hexes bajo dos nombres: ocho colores repartidos en dieciocho tokens.
    //
    // El 600 es el verde de la app y hace dos trabajos —lo que se toca y lo
    // que va a favor—, porque no cabe un segundo: sobre este papel, los
    // únicos verdes que llegan a AA caen entre 5.4 y 7.4 de contraste, y el
    // primero más claro (400) se queda en 2.7 y no puede llevar texto. La
    // diferencia la marca la forma, no el color: los enlaces llevan verbo o
    // flecha, los valores llevan ✓ o ▲.
    'forest-50': '#E4EEE6',
    'forest-100': '#C5DACB',
    'forest-200': '#B9DCC3',
    'forest-400': '#4FA968',
    'forest-500': '#1E7340',
    'forest-600': '#175C31',
    'forest-700': '#153F27',
    'amber-400': '#E9A93C',
    // Para lo que se tiene que ver sin ser texto —una barra, un borde que
    // dice algo—: el 400 da 2 de contraste sobre el papel y no se ve al sol.
    'amber-500': '#AD7316',
    'amber-text': '#8A5510',
    'amber-tint': '#FDF0D6',
    'amber-line': '#EBC77F',
    clay: '#A03A16',
    'clay-text': '#8A2F11',
    'clay-tint': '#FBE7DE',
    'clay-line': '#F0CFC0',
    // La tarjeta del precio mínimo: verde hondo con letra clara en los dos
    // temas. Con los tokens de siempre, en oscuro su letra se volvía oscura.
    destacada: '#153F27',
    'destacada-texto': '#FFFEFA',
    'destacada-suave': '#C5DACB',
    'destacada-tenue': '#B9DCC3',
  },
  oscuro: {
    paper: '#101713',
    'paper-raised': '#17221C',
    'paper-sunken': '#0B120F',
    ink: '#ECE8DC',
    'ink-soft': '#B9C1B6',
    'ink-faint': '#97A296',
    line: '#2A3832',
    borde: '#66736A',
    // La escala se voltea: el 50 sigue siendo el fondo verde suave y el 600 el
    // verde de los botones, ahora claro y con la letra oscura encima.
    'forest-50': '#1B3527',
    'forest-100': '#26483A',
    'forest-200': '#3B6E50',
    'forest-400': '#4FA968',
    'forest-500': '#4FAE79',
    'forest-600': '#5FBD88',
    'forest-700': '#8DD4AA',
    'amber-400': '#D9A040',
    'amber-500': '#E3A443',
    'amber-text': '#F2C66D',
    'amber-tint': '#2A2313',
    'amber-line': '#5C4A22',
    clay: '#E2734F',
    'clay-text': '#F4A07E',
    'clay-tint': '#2C1B14',
    'clay-line': '#5A3022',
    // Un poco más verde que en Figma, para que no se confunda con «Lo nuevo».
    destacada: '#1C402D',
    'destacada-texto': '#F3EFE4',
    'destacada-suave': '#BFD6C9',
    'destacada-tenue': '#B3D0C0',
  },
}

// «#F7F5EF» → «247 245 239»: en canales, Tailwind le puede poner transparencia
// (bg-ink/30) a un color que vive en una variable.
const canales = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ')

// La × de la búsqueda es una imagen: no sigue al color del texto y lleva el
// suyo en cada tema.
const iconoBorrar = (hex) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23${hex.slice(1)}' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6 6 18'/%3E%3C/svg%3E")`

const LO_DEMAS = {
  claro: {
    colorScheme: 'light',
    '--sombra-card': '0 1px 2px rgba(20,32,26,0.04), 0 8px 24px -12px rgba(20,32,26,0.10)',
    '--sombra-pop': '0 8px 24px -6px rgba(20,32,26,0.4)',
    '--grano': '1',
    '--icono-borrar': iconoBorrar(PALETA.claro['ink-soft']),
  },
  oscuro: {
    // Las listas, las fechas, las casillas y la barra de desplazar del
    // navegador, también en oscuro.
    colorScheme: 'dark',
    // Una sombra verdosa al 10 % no se ve sobre casi negro.
    '--sombra-card': '0 1px 2px rgba(0,0,0,0.3), 0 8px 24px -12px rgba(0,0,0,0.6)',
    '--sombra-pop': '0 8px 24px -6px rgba(0,0,0,0.7)',
    // El grano del papel, a la mitad: sobre oscuro parecía polvo.
    '--grano': '0.5',
    '--icono-borrar': iconoBorrar(PALETA.oscuro['ink-soft']),
  },
}

const variables = (tema) => ({
  ...Object.fromEntries(Object.entries(PALETA[tema]).map(([k, hex]) => [`--c-${k}`, canales(hex)])),
  ...LO_DEMAS[tema],
})

const color = (nombre) => `rgb(var(--c-${nombre}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Oscuro si el teléfono o la computadora lo está, salvo que en Ajustes se
  // haya fijado otro (data-tema en <html>). Solo en pantalla: lo que se
  // imprime sale siempre en claro, y lo que va dentro de .siempre-claro
  // también, como la hoja para imprimir.
  darkMode: [
    'variant',
    [
      '@media screen and (prefers-color-scheme: dark) { &:not([data-tema="claro"] *):not(.siempre-claro *) }',
      '@media screen { &:is([data-tema="oscuro"] *):not(.siempre-claro *) }',
    ],
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          DEFAULT: color('paper'),
          raised: color('paper-raised'),
          sunken: color('paper-sunken'),
        },
        ink: {
          DEFAULT: color('ink'),
          soft: color('ink-soft'),
          faint: color('ink-faint'),
        },
        line: color('line'),
        borde: color('borde'),
        forest: {
          50: color('forest-50'),
          100: color('forest-100'),
          200: color('forest-200'),
          400: color('forest-400'),
          500: color('forest-500'),
          600: color('forest-600'),
          700: color('forest-700'),
        },
        amber: {
          400: color('amber-400'),
          500: color('amber-500'),
          text: color('amber-text'),
          tint: color('amber-tint'),
          line: color('amber-line'),
        },
        clay: {
          DEFAULT: color('clay'),
          text: color('clay-text'),
          tint: color('clay-tint'),
          line: color('clay-line'),
        },
        destacada: {
          DEFAULT: color('destacada'),
          texto: color('destacada-texto'),
          suave: color('destacada-suave'),
          tenue: color('destacada-tenue'),
        },
      },
      // La escala de Tailwind ya servía: xs/sm/base/lg quedan como están y solo
      // se añaden los pasos de display, que es donde hacía falta aire. Antes
      // convivían 22 tamaños distintos elegidos a ojo pantalla por pantalla.
      fontSize: {
        // 13 px: a 12 las notas al pie no se leían al sol con el brazo estirado.
        xs: ['0.8125rem', { lineHeight: '1.125rem' }],
        xl: ['1.375rem', { lineHeight: '1.25' }],
        '2xl': ['1.75rem', { lineHeight: '1.15' }],
        '3xl': ['2.125rem', { lineHeight: '1.05' }],
        hero: ['2.5rem', { lineHeight: '1' }],
      },
      fontFamily: {
        display: ['Fraunces', 'ui-serif', 'Georgia', 'serif'],
        sans: ['Geist', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderColor: {
        DEFAULT: color('line'),
      },
      boxShadow: {
        card: 'var(--sombra-card)',
        pop: 'var(--sombra-pop)',
      },
      borderRadius: {
        xl2: '1rem',
        xl3: '1.75rem',
      },
    },
  },
  // El cambio al pasar el ratón, solo donde hay ratón: en el teléfono se quedaba
  // pegado después de tocar hasta tocar otra cosa.
  future: { hoverOnlyWhenSupported: true },
  plugins: [
    ({ addBase }) =>
      addBase({
        ':root': variables('claro'),
        '@media screen and (prefers-color-scheme: dark)': {
          ':root:not([data-tema="claro"])': variables('oscuro'),
        },
        '@media screen': {
          ':root[data-tema="oscuro"]': variables('oscuro'),
        },
        '.siempre-claro': variables('claro'),
      }),
  ],
}
