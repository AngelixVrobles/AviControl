# AviControl

> **PWA de gestión de pollos de engorde Cobb 500**, organizada alrededor del ciclo: registro diario en segundos, guía del día contra el estándar de la línea, muestreo de peso, precio mínimo de venta y control de sociedad. **Local-first**: los datos viven en el teléfono y funciona sin internet; con un código de la granja, el teléfono y la computadora llevan lo mismo y lo que toca cada día llega solo como aviso.

![React](https://img.shields.io/badge/React-087EA4?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Dexie](https://img.shields.io/badge/IndexedDB-Dexie-orange)
![PWA](https://img.shields.io/badge/PWA-offline-5A0FC8?logo=pwa)
[![CI](https://github.com/AngelixVrobles/AviControl/actions/workflows/ci.yml/badge.svg)](https://github.com/AngelixVrobles/AviControl/actions/workflows/ci.yml)
![Pruebas](https://img.shields.io/badge/pruebas-Vitest%20%2B%20Playwright-2EAD33)
![Estado](https://img.shields.io/badge/estado-en%20producción-success)

![AviControl en el teléfono: Inicio y un ciclo de engorde](docs/hero.png)

**Demo en vivo:** https://avi-control.vercel.app — ábrela en el teléfono y usa *Añadir a pantalla de inicio* para instalarla como app.

---

## Qué es

App para engordadores que llevan el control de sus camadas en papel o en la cabeza. Toda la app gira alrededor del **ciclo de engorde** (~41 días) y de la única decisión que importa: **cuándo vender y a qué costo por libra**. Cada ciclo registra su día a día — mortalidad, alimento, peso — y la app calcula sola los números del negocio: conversión alimenticia, costo por libra, margen y ganancia. Pesos y alimento en **libras**, como se vende el pollo en República Dominicana.

Está especializada en **Cobb 500**: las curvas de peso, consumo y conversión son la tabla *as-hatched* del [Cobb500 Broiler Performance & Nutrition Supplement (2022)](https://www.cobbgenetics.com/assets/Cobb-Files/2022-Cobb500-Broiler-Performance-Nutrition-Supplement.pdf), día por día del 0 al 56.

Sin cuentas y sin internet: los datos se guardan en el dispositivo (IndexedDB) y se respaldan en un archivo `.json` que en el teléfono sale por el menú de compartir —Archivos, WhatsApp, Drive—. Hasta las letras van dentro de la app: abre igual sin señal desde la primera vez. Internet se usa solo para lo que se elige: la API de Claude, directo desde el teléfono y con la clave de quien usa la app, para leer una factura con una foto, dictar el día y revisar un ciclo; el pronóstico del calor, con el punto de la granja redondeado a un kilómetro; y la granja conectada con un código que se crea en Ajustes, que lleva lo mismo al teléfono y a la computadora y le deja al servidor la agenda con que manda los avisos, el calendario y la copia de cada lunes.

## Lo que hace

- **Registrar el día en segundos:** mortalidad y descarte con **+** y **−**, de qué murieron, alimento en quintales o en libras con sugerencias según el consumo reciente, y la temperatura y la humedad del galpón, con lo que significan a esa edad. O dictándolo: «murieron 3 de calor, se dieron 9 sacos, hizo 34 grados», y cada número va a su casilla para revisarlo antes de guardar.
- **Lo que llega solo:** con la granja conectada, el teléfono recibe en la mañana lo que toca ese día —vacunas, cambio de alimento, retiro, venta—, en la tarde si falta anotar el día, y lo urgente en el momento. El ciclo sale en el calendario del teléfono o de la computadora con sus alarmas, y cada lunes llega al correo la copia completa de la granja, con la revisión de la semana si se pide.
- **El calor que viene:** con dónde está la granja, el pronóstico avisa en Inicio si hoy o mañana viene calor peligroso para la edad de los pollos, a qué hora, cuánto hará dentro del galpón y qué preparar.
- **Revisión con IA:** cada ciclo se revisa contra el estándar y contra las polladas cerradas de la granja: lo que va bien, lo que hay que vigilar y lo que haría ya.
- **Varios galpones:** cada ciclo en el suyo, y una misma pollada repartida entre galpones cuando ya no caben, con la densidad y el equipo calculados con las medidas de cada uno.
- **Guía del día contra Cobb 500:** peso ideal frente al real, alimento del día y acumulado, conversión esperada, agua, temperatura y mortalidad esperada. La primera semana se juzga aparte: recibo, incubadora y peso al día 7.
- **Pesar bien:** cuántas aves pesar para que el promedio valga para todo el galpón, con el margen de error, la uniformidad y el CV calculados en vivo mientras se pesa.
- **Alimento:** el tipo de cada saco (pre-inicio, iniciador, crecimiento, engorde), para cuántos días alcanza, cuánto falta comprar y a qué precio. Lo que sobra al cerrar pasa al ciclo siguiente con su costo.
- **Leer facturas con una foto:** la factura del almacén se lee con la API de Claude. Cada alimento, con su tipo y sus quintales, va al ciclo que lo está dando, y lo demás por categoría, con el ITBIS repartido. Avisa si la factura ya se anotó, si el quintal subió y si el NCF o el RNC no cuadran. Sin señal, la foto espera y se lee sola.
- **¿A cuánto y cuándo vender?:** precio mínimo por libra para no perder, escalera de precios por margen, el día en que la ganancia deja de subir y la ganancia estimada con su rango. También dice si conviene más vender el pollo arreglado o en pie.
- **Ventas y cobros:** ventas por cajas como en el cuaderno del pollero, aves que se cuadran solas cuando sale el último pollo, ventas a crédito y lo que debe cada comprador. El cobro al comprador y el pedido de alimento al suplidor salen escritos para WhatsApp.
- **Gastos que se repiten:** al empezar un ciclo se proponen la cama, el gas y el flete del anterior, y en Inicio, los fijos del mes que faltan por anotar, como la luz.
- **Sociedad:** gastos y ganancias repartidos por porcentaje, lo que puso y cobró cada socio, quién le entrega cuánto a quién, y el ciclo enviado al socio como copia de solo lectura.
- **Alertas y sanidad:** días sin registrar o sin pesar, mortalidad alta, conversión desviada del estándar, calor, cambios de fase, las vacunas del plan sanitario y los días de retiro de cada medicina antes de la venta.
- **Reportes y respaldo:** comparación entre camadas, incubadoras y galpones, imagen para WhatsApp, Excel y PDF del ciclo, y respaldo `.json` que se revisa antes de restaurar.
- **Teléfono y computadora:** la misma granja en los dos con un código —sin cuentas ni contraseñas—. Lo que se anota en uno sale en el otro, y sin señal espera y se manda al volver.
- **En la computadora:** las secciones a la izquierda, Inicio y Reportes en columnas, las hojas como ventanas y **tablas** de los días, los gastos y las ventas con sus totales, que se ordenan por columna y se corrigen con un clic. Se anota con el teclado: R el día, G un gasto, V una venta, y Enter guarda.
- **Modo oscuro:** para la noche en el galpón. La app se pone oscura cuando el teléfono o la computadora lo está, o se deja fija en claro u oscuro en Ajustes. Lo que se imprime y la imagen para WhatsApp salen siempre en claro.

El detalle de cada función está en **[la lista completa](docs/funcionalidades.md)**.

## Lo técnicamente interesante

- **Estimado de peso con un filtro de Kalman:** sigue qué fracción del peso Cobb lleva el lote, en escala logarítmica, con todos los pesajes y no solo el último. A cada pesaje le da peso según cuántas aves se pesaron y qué tan parejas estaban, aprende de lo que lograron las polladas cerradas de la granja y entrega el peso al vender y la ganancia con su rango (8 de cada 10 veces).
- **La báscula de la granja contra la del pollero:** el mismo filtro estima a la vez el peso del lote y cuánto se aparta la báscula de la granja de la del comprador, aprendido de las ventas cerradas y acercado a cero mientras hay pocos datos.
- **Muestreo estadístico:** tamaño de muestra, intervalo de confianza del 95 % con corrección por población finita, CV y uniformidad.
- **El mejor día de venta, al margen:** compara día por día el costo de la libra marginal con el precio de venta, porque cada día extra el pollo convierte peor.
- **Facturas leídas con IA y revisadas con reglas:** la foto va del teléfono a la API de Claude, que devuelve JSON con un esquema fijo, y la app vuelve a revisar cada campo. Las reglas fiscales dominicanas —la forma del NCF y del e-NCF, el dígito verificador del RNC (módulo 11) y el QR de la DGII— se revisan en el teléfono; el ITBIS y el descuento se reparten al centavo para que lo anotado sume el total, y cada alimento va al ciclo según su fase y la edad del lote ese día. La foto se guarda antes de leerla, así que sin señal espera y se lee sola al volver.
- **Local-first reactivo:** IndexedDB con Dexie y *live queries*; cada escritura vuelve a pintar solo las vistas afectadas, sin esperar a ningún servidor, y los respaldos viejos se migran solos.
- **Sincronización sin cuentas:** un *middleware* de Dexie, debajo de todas las escrituras, anota cada fila que cambia en una bandeja de salida dentro de la misma transacción, y la app la sube cuando hay señal a una función de Vercel con Postgres (Neon). El servidor no sabe nada de pollos: guarda la última versión de cada fila con un número de cambio por granja, y cada aparato baja lo que cambió desde el último número que vio. Los ids nuevos son al azar entre 2⁵² y 2⁵³ para que el teléfono y la computadora anoten a la vez sin chocar, y la granja se conoce por el hash de su código: el código no se guarda.
- **Avisos con un servidor que no sabe de pollos:** la app arma la agenda de la granja con las mismas cuentas de Inicio —cada aviso ya escrito para el día en que toca, y lo urgente con una clave que no cambia mientras sea lo mismo— y la sube con la sincronización, solo cuando cambia su huella. Tres tareas de Vercel Cron la leen a su hora: la de la mañana manda por Web Push el aviso de hoy, la de la tarde busca los ciclos sin el día anotado y la del lunes manda la copia por correo con la revisión de la semana. Como Vercel puede llamarlas en cualquier minuto de su hora, y dos veces, cada tarea se apunta en una tabla antes de mandar nada: lo hecho no se repite. Las claves VAPID se crean solas en la base, y el calendario es un `.ics` cuyas citas conservan su id: si la venta calculada cambia de día, la cita se mueve en vez de repetirse.
- **Dictado y revisión con esquema:** lo dicho vuelve como JSON con un esquema fijo y las unidades aparte; las cuentas —sacos a libras, galones a litros, Fahrenheit a grados— las hace la app, y lo que no puede ser no entra. La revisión se arma en renglones cortos con los números del ciclo y de las polladas cerradas, y vuelve como un titular y sus puntos.
- **El calor de dentro del galpón:** el pronóstico de Open-Meteo se lleva a dentro del galpón con lo que este sube por encima de afuera, aprendido de las máximas anotadas, y se juzga contra los umbrales de la edad.
- **Una app, dos pantallas:** el diseño cambia por el ancho —desde 1024 px, barra lateral, columnas y ventanas— y el trato por el puntero: con ratón, el cursor espera en la primera casilla, Enter guarda y las teclas llevan a cada sección; con el dedo, nada salta solo.
- **Dos temas con los mismos nombres:** cada color es una variable CSS con su pareja oscura, así que las clases de siempre cambian solas y casi ninguna pantalla sabe que existe el modo oscuro. Un script en `index.html` pone el tema elegido antes de pintar, el oscuro es solo de pantalla —lo impreso sale en claro sin hacer nada— y una prueba revisa que todo texto llegue a AA en los dos temas. El sistema de diseño está en [DESIGN.md](DESIGN.md).
- **Archivos hechos en el teléfono:** el `.xlsx` se escribe sin librerías y el reporte se dibuja en Canvas 2D y se comparte con la Web Share API.
- **Calidad:** pruebas con Vitest y pruebas de pantalla con Playwright en el tamaño de un iPhone y de una computadora. La sincronización y las tareas de cada día se prueban contra el servidor de verdad con Postgres en memoria (PGlite), y CI corre todo en cada PR.

## Arquitectura

SPA local-first. La capa de datos es reactiva: cualquier escritura en IndexedDB re-renderiza las vistas afectadas. El único servidor es opcional: funciones de Vercel que llevan los cambios entre el teléfono y la computadora y, con la agenda que arma la app, mandan los avisos, el calendario y la copia de cada lunes.

```
api/           Las funciones de Vercel: sync guarda la última versión de cada
               fila en Postgres (Neon) y devuelve lo que cambió; avisos
               suscribe el aparato a los avisos; calendario da el .ics; manana,
               tarde y lunes son las tareas que Vercel llama a su hora
public/        sw-avisos.js: muestra el aviso y, al tocarlo, abre la app donde dice
src/
  db/          Esquema Dexie (lotes, registros, pesajes, gastos, ingresos,
               aplicaciones, entregas, deudas, abonos, las facturas leídas con
               una foto y la copia de antes de restaurar), borrar un ciclo,
               armar el respaldo, leer y guardar una factura, la bandeja de
               salida y el motor que sincronizan con el servidor, y la agenda
               de la granja que se sube con lo demás
  lib/         Lógica de dominio: métricas, curva Cobb 500, plan de alimento,
               muestreo estadístico, equipo y galpones, alertas, calor y
               pronóstico, retiro, primera semana, proyección de venta, precios
               y punto óptimo, cobros, sociedad, gastos que se repiten,
               mensajes de WhatsApp, reporte en canvas, Excel (.xlsx propio),
               ciclo compartido, revisión de archivos, formato es-DO, lo que se
               hace con la API de Claude (leer facturas, dictar el día y
               revisar el ciclo), las reglas fiscales dominicanas (NCF, RNC, el
               QR de la DGII) y los avisos
  components/  UI reutilizable: las hojas para anotar (hojas/), cards,
               gráficos, comparación, la barra lateral y las teclas de la
               computadora
  screens/     Inicio, Ciclos, Detalle con sus pestañas (ciclo/) y sus fichas,
               Nuevo ciclo, Tablas, Reportes, Te deben, Deudas, Ajustes, Imprimir
e2e/           Pruebas de pantalla con Playwright
```

**Flujo de datos:** `IndexedDB (Dexie)` → `useLiveQuery` → `métricas puras` → `UI (React)`.

**Sincronización:** `escritura` → `cambios` (en la misma transacción) → `/api/sync` → `Postgres (Neon)` → `el otro aparato`.

**Avisos:** `la agenda que arma la app` → `/api/sync` → `Postgres (Neon)` → `Vercel Cron` (7 de la mañana, 6 de la tarde y los lunes) → `Web Push`, `.ics` y correo.

**Carga:** Inicio y Ciclos van en el paquete de entrada; las demás pantallas se bajan al abrirse y las librerías van aparte, para que una actualización de la app no las vuelva a bajar. La librería de la API de Claude va en un paquete aparte que se carga la primera vez que se usa —al leer una factura, dictar el día o revisar un ciclo—, y la que busca el código QR, solo al leer una factura: no pesan al abrir la app. Con la app instalada todo queda guardado en el teléfono.

## Stack tecnológico

| Capa | Tecnologías |
|------|-------------|
| UI | React 19, Tailwind CSS, animaciones en CSS, gráficas propias en SVG |
| Datos | Dexie sobre IndexedDB, live queries reactivas |
| Offline / PWA | vite-plugin-pwa (Workbox), letras incluidas en la app (Fontsource) |
| Lenguaje / build | TypeScript, Vite |
| IA | API de Claude (`@anthropic-ai/sdk`) con la respuesta en JSON con esquema —leer facturas, dictar el día y revisar el ciclo—, jsQR para el código QR de la DGII |
| Pronóstico | Open-Meteo, sin clave |
| Servidor | Funciones de Vercel (`api/`), Postgres en Neon (`@neondatabase/serverless`), Web Push (`web-push`), correo por Gmail (`nodemailer`); en las pruebas, PGlite |
| Reporte | Canvas 2D nativo + Web Share API, `.xlsx` propio, hoja para imprimir |
| Calidad | Vitest, Playwright (pruebas de pantalla), oxlint, GitHub Actions en cada PR, Dependabot cada semana |
| Despliegue | Vercel, con sus tareas a la hora (Cron) |

## Cómo ejecutar

```bash
# Requisitos: Node 22 (o 20.19+)
npm install
npm run dev       # desarrollo en http://localhost:5173
npm test          # pruebas
npm run test:e2e  # pruebas de pantalla (Playwright, en el tamaño de un iPhone)
npm run lint      # lint
npm run build     # tipos y build de producción en dist/
```

Cada PR corre lo mismo en GitHub Actions: lint, pruebas, build y las pruebas de pantalla.

Para sincronizar el teléfono y la computadora, el proyecto de Vercel necesita su base de datos: en Vercel, **Storage → Neon**, conectada al proyecto, deja `DATABASE_URL` puesta, y las tablas se crean solas con el primer envío. Sin ella la app funciona igual; solo Ajustes dice que el servidor todavía no tiene su base.

Con la base puesta, los avisos y el calendario funcionan sin más: las claves con que se firman los avisos se crean solas, y Vercel llama las tres tareas de `vercel.json` en algún minuto de su hora —`/api/manana` y `/api/lunes` a las 11:00 UTC, las 7 de la mañana en República Dominicana, y `/api/tarde` a las 22:00 UTC, las 6 de la tarde—. El mismo archivo pide *Fluid compute*, que le da a cada función hasta 5 minutos, para que la revisión del lunes alcance a terminar. Lo del lunes necesita sus variables, en **Settings → Environment Variables**:

| Variable | Para qué |
|----------|----------|
| `GMAIL_USER` y `GMAIL_APP_PASSWORD` | El Gmail que manda la copia de cada lunes y una [contraseña de aplicación](https://myaccount.google.com/apppasswords) de esa cuenta, que Google da con la verificación en dos pasos activada. |
| `ANTHROPIC_API_KEY` | La revisión con IA de cada lunes. Con `ANTHROPIC_MODEL` se usa otro modelo. |
| `CRON_SECRET` | Opcional: con ella, solo Vercel puede llamar las tareas, a cualquier hora. Sin ella, la llamada de otro solo cuenta en la hora de la tarea, y nada se manda dos veces. |

Las variables entran con el siguiente despliegue. Sin ellas lo demás funciona igual, y Ajustes dice qué le falta al servidor.

## Instalar en el teléfono

1. Abre la URL en Safari (iPhone) o Chrome (Android).
2. **Compartir → Añadir a pantalla de inicio** (iOS) o **Instalar** (Android). Inicio lo ofrece hasta que se instala: en Android con un botón, en el iPhone con los pasos.
3. Se abre desde su ícono, a pantalla completa y sin conexión.

En el iPhone conviene instalarla: Safari puede borrar los datos de una página que no se abre en siete días, y la app instalada guarda los suyos aparte. Como empieza vacía, quien ya tenía datos en Safari hace un respaldo allí y lo restaura en la app.

**En la computadora:** ábrela en Chrome o Edge, que la instalan con el ícono de la barra de direcciones. Para que tenga lo del teléfono: en el teléfono, **Ajustes → Teléfono y computadora → Crear el código de la granja**; en la computadora, **Tengo un código**, o abre el enlace que te mandaste.

**Los avisos:** con la granja conectada, **Ajustes → Lo que te llega solo → Activar los avisos** en cada aparato; el primero llega enseguida, para ver que funciona. En el iPhone solo llegan a la app instalada, con iOS 16.4 o más nuevo. Ahí mismo están el enlace del calendario, el correo de la copia de cada lunes y si la revisión con IA llega sola.

**Las versiones nuevas** se ponen solas cuando no estorban: al salir de la app o al abrirla, nunca con una hoja abierta ni con el cursor en una casilla.

## Licencia

© 2026 AngelixVrobles. **Uso gratuito**: cualquiera puede instalarla y usarla sin pagar; no se permite venderla ni copiar, modificar o publicar el código sin permiso por escrito. Texto completo en [`LICENSE`](LICENSE).

---

**Angelix Vásquez R.** · [GitHub](https://github.com/AngelixVrobles)
