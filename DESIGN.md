---
version: 1.22
name: AviControl
description: El sistema de diseño de AviControl, la app de los engordadores de pollos en República Dominicana. Un cuaderno de campo en el teléfono, con papel crema y verde de monte, que también tiene su versión oscura para la noche en el galpón.

colors:
  claro:
    paper: "#F7F5EF"
    paper-raised: "#FFFEFA"
    paper-sunken: "#EDE9DD"
    ink: "#14201A"
    ink-soft: "#3A4840"
    ink-faint: "#5A675F"
    line: "#DCD6C7"
    borde: "#8A8374"
    forest-50: "#E4EEE6"
    forest-100: "#C5DACB"
    forest-200: "#B9DCC3"
    forest-400: "#4FA968"
    forest-500: "#1E7340"
    forest-600: "#175C31"
    forest-700: "#153F27"
    amber-400: "#E9A93C"
    amber-500: "#AD7316"
    amber-text: "#8A5510"
    amber-tint: "#FDF0D6"
    amber-line: "#EBC77F"
    clay: "#A03A16"
    clay-text: "#8A2F11"
    clay-tint: "#FBE7DE"
    clay-line: "#F0CFC0"
    destacada: "#153F27"
    destacada-texto: "#FFFEFA"
    destacada-suave: "#C5DACB"
    destacada-tenue: "#B9DCC3"
  oscuro:
    paper: "#101713"
    paper-raised: "#17221C"
    paper-sunken: "#0B120F"
    ink: "#ECE8DC"
    ink-soft: "#B9C1B6"
    ink-faint: "#97A296"
    line: "#2A3832"
    borde: "#66736A"
    forest-50: "#1B3527"
    forest-100: "#26483A"
    forest-200: "#3B6E50"
    forest-400: "#4FA968"
    forest-500: "#4FAE79"
    forest-600: "#5FBD88"
    forest-700: "#8DD4AA"
    amber-400: "#D9A040"
    amber-500: "#E3A443"
    amber-text: "#F2C66D"
    amber-tint: "#2A2313"
    amber-line: "#5C4A22"
    clay: "#E2734F"
    clay-text: "#F4A07E"
    clay-tint: "#2C1B14"
    clay-line: "#5A3022"
    destacada: "#1C402D"
    destacada-texto: "#F3EFE4"
    destacada-suave: "#BFD6C9"
    destacada-tenue: "#B3D0C0"

typography:
  hero:    { fontFamily: Fraunces, fontSize: 40px, fontWeight: 600, lineHeight: 1 }
  titulo:  { fontFamily: Fraunces, fontSize: 34px, fontWeight: 600, lineHeight: 1.05 }
  pagina:  { fontFamily: Fraunces, fontSize: 28px, fontWeight: 600, lineHeight: 1.15 }
  seccion: { fontFamily: Fraunces, fontSize: 22px, fontWeight: 600, lineHeight: 1.25 }
  cuerpo:  { fontFamily: Geist, fontSize: 16px, fontWeight: 400, lineHeight: 1.5 }
  menor:   { fontFamily: Geist, fontSize: 14px, fontWeight: 400, lineHeight: 1.45 }
  nota:    { fontFamily: Geist, fontSize: 13px, fontWeight: 400, lineHeight: 18px }
  etiqueta: { fontFamily: Geist, fontSize: 13px, fontWeight: 600, textTransform: uppercase, letterSpacing: 0.1em }

rounded:
  campo: 12px      # rounded-xl
  tarjeta: 16px    # rounded-xl2
  ventana: 28px    # rounded-xl3
  boton: 9999px    # rounded-full

spacing:
  margen-telefono: 20px     # px-5
  margen-computadora: 40px  # lg:px-10
  toque-minimo: 44px        # h-11
---

# AviControl

## Resumen

AviControl se usa en el galpón: al sol del mediodía, con el brazo estirado, y de
noche con la luz apagada. La mayoría de quien la usa no es de computadoras.
Todo el diseño sale de ahí.

La metáfora es **la hoja de control impresa** que el avicultor ya conoce: papel
crema con un grano apenas perceptible, renglones separados por filetes finos y
no por sombras, encabezados en versalitas y, debajo, **la conclusión** y no el
nombre del dato («La semana 1 fue la peor: 14 aves», no «Mortalidad semanal»).
No es un tablero de control: es un cuaderno que ya hizo las cuentas.

**Lo que la define:**

- Papel crema (`paper`) y tinta verde casi negra (`ink`), con un solo verde de
  acción (`forest-600`). Ámbar para lo que pide cuidado y barro (`clay`) para
  pérdidas y peligro. Nada más.
- Fraunces para los títulos y los números grandes y Geist para el texto. Los
  números van con cifras tabulares para que las columnas se alineen.
- Bandas a sangre con filete arriba y abajo en el teléfono; en la computadora,
  donde van en columnas, se vuelven tarjetas.
- Teléfono primero: una columna, la barra de abajo y el botón «Registrar» en el
  centro, a mano del pulgar.
- Dos temas, claro y oscuro, con los mismos nombres de color. Las pantallas no
  saben en cuál están.

## Colores

Cada color es un token con su pareja oscura (tabla arriba). En el código viven
en `tailwind.config.js` (`PALETA`) y llegan a la página como variables CSS
(`--c-paper: 247 245 239`). Las clases de siempre (`bg-paper`, `text-ink-faint`,
`border-line`, `bg-ink/30`) cambian solas con el tema.

### Superficies

- **Papel** (`paper`): el fondo de la página.
- **Papel alto** (`paper-raised`): lo que sube del papel. Bandas, tarjetas,
  campos para escribir y hojas.
- **Papel hundido** (`paper-sunken`): lo que se hunde. La pista de los
  segmentados y las pestañas, los fondos de los íconos redondos y la rejilla de
  las gráficas.

### Tinta

- **Tinta** (`ink`): el texto principal y los números.
- **Tinta suave** (`ink-soft`): el texto que acompaña, las notas de sección y
  las etiquetas de los campos.
- **Tinta tenue** (`ink-faint`): las etiquetas en versalitas, las ayudas bajo un
  campo y los ejes de las gráficas. Nunca menos de 4.5 de contraste.
- **Filete** (`line`): separa sin llamar la atención.
- **Borde** (`borde`): el borde de lo que se llena. Llega a 3 de contraste, que
  es lo que pide un control para distinguirse al sol.

### Verde

Una sola familia. El 600 hace dos trabajos (lo que se toca y lo que va a
favor) porque sobre el papel no cabe un segundo verde que llegue a AA. La
diferencia la marca la forma: los enlaces llevan verbo o flecha y los valores
llevan ✓ o ▲.

- `forest-600`: botones, enlaces, el foco, lo que va bien.
- `forest-500`: los datos, como la línea de las gráficas o la barra de avance.
- `forest-50` / `100` / `200`: fondos verdes suaves, el aviso informativo y el
  botón suave.
- `forest-700`: texto verde sobre los fondos verdes.

### Avisos

- **Ámbar** (`amber-*`): lo que hay que mirar pronto. Texto `amber-text` sobre
  `amber-tint`, con borde `amber-line` y barra `amber-400`/`amber-500`.
- **Barro** (`clay-*`): pérdidas, mortalidad alta, calor peligroso y borrar.
  Texto `clay-text` sobre `clay-tint`, con borde `clay-line` y barra `clay`.

### La tarjeta destacada

La del precio mínimo en Inicio (`destacada-*`) es verde hondo con letra clara
en los dos temas. Tiene tokens propios porque con los de siempre su letra se
volvía oscura en el modo oscuro.

### Contraste

El texto llega a **AA (4.5 a 1)** sobre cada papel y en los dos temas. La tinta
principal llega a **7**. Lo que no es texto pero tiene que verse (un borde de
campo, el foco, una barra) llega a **3**. `src/lib/contraste.test.ts` lo revisa
en cada cambio: si un color nuevo no se lee, la prueba falla.

## Modo oscuro

Para la noche: la pantalla clara en un galpón oscuro encandila y gasta batería.

### Cómo se elige

En **Ajustes › Pantalla** hay tres opciones:

- **Automático** (lo normal): sigue al teléfono o a la computadora, que suelen
  ponerse oscuros solos al caer la tarde.
- **Claro** o **Oscuro**: fijos.

La elección es de cada aparato (`localStorage`, clave `avicontrol.tema`) y no
de la granja: el teléfono del galpón no le cambia la pantalla a la oficina. Un
script en `index.html` la aplica antes de pintar, para que no se vea un
destello del otro tema al abrir. La barra del navegador (`theme-color`) toma
el color del fondo del tema que se ve.

### Las reglas del oscuro

1. **Verde casi negro, nunca negro puro** (`#101713`). La letra es crema
   (`#ECE8DC`), nunca blanca: el blanco sobre negro vibra y cansa.
2. **Lo que sube es más claro y lo hundido es más oscuro.** Es la misma regla
   del claro, al revés de como pinta la luz: una tarjeta es un paso más clara
   que la página y un campo hundido es un paso más oscuro.
3. **Los colores se aclaran** para verse sobre oscuro. El verde de los botones
   es claro y lleva la letra oscura encima.
4. **Las sombras son negras y más fuertes**: una sombra verdosa al 10 % no se ve
   sobre casi negro. El grano del papel va a la mitad, porque si no parece
   polvo.
5. **Lo elegido es verde.** En los segmentados y las pestañas, la opción
   elegida es `forest-50` en vez del blanco del claro.
6. **Al pasar el ratón, aclara.** Donde el claro oscurece un poco (botón
   fantasma, listas), el oscuro pone tinta al 5 %.
7. **El aviso breve se invierte**: en oscuro sale crema con letra oscura. Es a
   propósito, para que se vea sobre todo lo demás.

### Lo que siempre sale en claro

- **Lo que se imprime.** Las reglas del oscuro son solo de pantalla
  (`@media screen`), así que al imprimir sale siempre en claro.
- **La hoja para imprimir** (`/lotes/:id/imprimir`): va dentro de
  `.siempre-claro`, que vuelve a poner los colores del claro. Se ve como una
  hoja blanca sobre la mesa oscura.
- **La imagen para WhatsApp**: se dibuja en un canvas con los colores de
  `src/lib/colores.ts`, que son los del claro, porque se manda a otros.
- **Las fotos de facturas, el video de la granja y el QR**: son lo que son.

### Cómo se programa

- Se usa **el token**, nunca un hex suelto en un componente. Con el token, el
  color cambia solo.
- `dark:` se usa solo para lo que un token no resuelve, como el velo detrás de
  las hojas, la tecla «R» de la barra lateral, lo elegido en los segmentados y
  el hover que aclara. Si hace falta en muchos sitios, falta un token.
- Las gráficas son SVG y no reciben clases: usan `TINTA` (`src/components/tinta.ts`),
  que son las mismas variables (`rgb(var(--c-forest-500))`).
- **Color nuevo**: va en `PALETA.claro` y en `PALETA.oscuro` (la prueba exige
  la pareja) y su contraste va en `contraste.test.ts`.

## Tipografía

### Familias

- **Fraunces** (variable, con tamaño óptico): títulos, números grandes y montos.
  Siempre en seminegra (600). Le da a la app el aire de una hoja impresa.
- **Geist** (400, 500 y 600): todo lo demás. Clara y sin adornos, se lee al sol.

Las dos van dentro de la app y solo con las letras del español, así que no se
bajan de internet y funcionan sin señal.

### Escala

| Clase | Tamaño | Uso |
|---|---|---|
| `text-hero` | 40 px | El número que manda en una pantalla |
| `text-3xl` | 34 px | Título de pantalla en la computadora |
| `text-2xl` | 28 px | Título de pantalla, números grandes |
| `text-xl` | 22 px | Título de sección (la conclusión), título de una hoja |
| `text-lg` | 18 px | Títulos de tarjeta, montos en una fila |
| `text-base` | 16 px | Texto y campos (a 16 el iPhone no hace zoom al escribir) |
| `text-sm` | 14 px | Texto que acompaña, botones de segmentado |
| `text-xs` | 13 px | Notas, ayudas y etiquetas. Nunca menos: a 12 no se lee al sol |

### Reglas

- **La etiqueta de sección** va en versalitas: `text-xs font-semibold uppercase
  tracking-widest text-ink-faint`. Debajo va el título en Fraunces con la
  conclusión.
- **Los números** van con `tnum` (cifras tabulares) en tablas, montos y
  comparaciones.
- Se usan «comillas latinas», la raya (—) y los puntos suspensivos (…).

## Layout

### En el teléfono (lo primero)

- Una columna de hasta 448 px (`max-w-md`) con margen de 20 px (`px-5`).
- La barra de abajo tiene cinco lugares: Inicio, Ciclos, **Registrar** (botón
  redondo de 56 px, levantado, en el centro), Reportes y Ajustes.
- Se respetan las zonas seguras del iPhone (`env(safe-area-inset-*)`) arriba y
  abajo.
- Las bandas van a sangre (`-mx-5`) para que el renglón ocupe todo el ancho,
  como en la hoja impresa.

### En la computadora (desde 1024 px, `lg`)

- La barra de abajo pasa a una barra lateral con el botón «Anotar el día» (tecla
  R) y la navegación.
- El contenido se centra en 672 px (`max-w-2xl`), o en 1152 px (`max-w-6xl`)
  en las pantallas que van en columnas, como Inicio.
- Las bandas se vuelven tarjetas (`rounded-xl2` y borde completo), porque en
  columnas una banda a sangre se pega con la de al lado.

### Toque y ratón

- Nada que se toque mide menos de 44 px (`h-11`).
- El cambio al pasar el ratón es solo para el ratón (`hoverOnlyWhenSupported`):
  en el teléfono se quedaba pegado después de tocar.
- El foco del teclado es un contorno `forest-600` de 2 px, separado 2 px. En
  los campos, el borde se vuelve verde y lleva un anillo `forest-200`.

## Profundidad

- **El papel es la superficie, no la tarjeta.** Lo que separa son los filetes
  (`line`) y el paso de `paper` a `paper-raised`, no las sombras.
- La sombra `shadow-card` es para lo que se toca: las tarjetas de ciclo, el
  botón principal y la opción elegida.
- La sombra `shadow-pop` es para lo que flota: el botón Registrar, el aviso
  breve y lo que sale encima.
- Las hojas suben desde abajo sobre un velo de tinta al 30 % con un desenfoque
  leve. En oscuro el velo es negro al 60 %.

## Formas

| Radio | Dónde |
|---|---|
| `rounded-full` | Botones, segmentados, pestañas, chips y botones de ícono |
| `rounded-xl` (12 px) | Campos para escribir y selectores |
| `rounded-xl2` (16 px) | Tarjetas, avisos y bandas en la computadora |
| `rounded-2xl` (16 px) | El aviso breve y los botones del contador |
| `rounded-xl3` (28 px) | La hoja cuando es ventana, en la computadora |

## Componentes

Todos están en `src/components/ui.tsx`, salvo donde se dice.

### Botones

- **Principal**: `bg-forest-600 text-paper-raised`, redondo, `px-5 py-3`,
  seminegra y `shadow-card`. Al pasar el ratón cambia a `forest-700`, y al
  tocarlo se encoge un poco (`scale 0.97`).
- **Suave**: `bg-forest-50 text-forest-700`, para la segunda acción.
- **Fantasma**: solo texto `ink-soft`, para «Ahora no» o «Este mes no».
- **Peligro**: texto `clay-text` sin fondo, para borrar. Lo que borra pide
  confirmación antes.
- Un botón que no se puede usar todavía dice por qué debajo (`motivo`).

### Campos

La etiqueta va arriba (`text-sm font-medium text-ink-soft`). El campo es
`rounded-xl border-borde bg-paper-raised px-4 py-3`. La ayuda va debajo en
`text-xs ink-faint`, y el error en `text-xs clay-text` con `role="alert"`.

### Segmentado y pestañas

- **Segmentado**: para escoger una opción de un ajuste (Quintales/Libras,
  Automático/Claro/Oscuro).
- **Pestañas**: para cambiar de vista (Hoy/Crecimiento/Dinero).

En los dos, la pista es `paper-sunken` y la opción elegida es `paper-raised` con
`shadow-card` (`forest-50` en oscuro). La opción elegida se anuncia con
`aria-pressed` o `aria-selected`.

### Sección y banda

- **Sección**: filete arriba, la etiqueta en versalitas y debajo el título con la
  conclusión. Si hace falta, una nota en `ink-soft`.
- **Banda**: el renglón de la hoja, `paper-raised` con filete arriba y abajo.
  Dentro, las filas se separan con `divide-line`.

### Hoja

Sube desde abajo en el teléfono (se arrastra para cerrar) y es una ventana
centrada en la computadora. El título va en Fraunces y el botón de cerrar es
redondo, de 44 px.

### Avisos

Llevan un borde izquierdo de 4 px y el tinte de su tono (`AlertaChip.tsx`):

- **Barro**: lo malo.
- **Ámbar**: lo que pide cuidado.
- **Verde**: lo que hay que saber.

El texto dice qué pasa y qué hacer.

### Aviso breve

Un recuadro `bg-ink text-paper-raised rounded-2xl` con `shadow-pop` que confirma
lo que se hizo («Día 20 anotado») y se va solo a los pocos segundos. Se anuncia
con `role="status"`.

### Gráficas

Son SVG propios (`chart.tsx`). Sus colores son:

- La serie, en `forest-500`.
- La guía contra la que se mide (Cobb 500, el equilibrio), en `ink-faint` y
  punteada.
- Lo que va mal, en `clay`.
- La rejilla, en `paper-sunken`.

El título de la sección dice lo que muestra la gráfica, y una nota explica cómo
leerla.

## Sí y no

### Sí

- Usar los tokens y mirar cada cambio en los dos temas, a 390 y a 1440 px.
- Escribir la conclusión como título, con los números del ciclo.
- Usar cifras tabulares en todo número que se compara.
- Dejar 44 px para cada cosa que se toca.
- Escribir en el español de la granja: quintales, galpón, pollada, «te deben».

### No

- Colores en hex dentro de un componente (`text-[#…]`, `accent-[#…]`). Si hace
  falta un color, es un token.
- Negro puro o blanco puro de fondo en el modo oscuro.
- Sombras para separar bandas o renglones.
- Texto de menos de 13 px.
- `dark:` para algo que un token resuelve.
- Un color nuevo sin su pareja oscura y sin su prueba de contraste.
