# AviControl

> **PWA de gestión de pollos de engorde Cobb 500**, organizada alrededor del ciclo: registro diario en segundos, guía del día contra el estándar de la línea, muestreo de peso, precio mínimo de venta y control de sociedad. **Local-first**: los datos viven en el teléfono y funciona sin internet; con un código de la granja, el teléfono y la computadora llevan lo mismo.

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

Sin cuentas y sin internet: los datos se guardan en el dispositivo (IndexedDB) y se respaldan en un archivo `.json` que en el teléfono sale por el menú de compartir —Archivos, WhatsApp, Drive—. Hasta las letras van dentro de la app: abre igual sin señal desde la primera vez. Internet se usa solo para dos cosas, y las dos se eligen: leer una factura con una foto —la foto va directo del teléfono a la API de Claude, con la clave de quien usa la app— y llevar la misma granja en el teléfono y en la computadora, con un código que se crea en Ajustes.

## Lo que hace

- **Registrar el día en segundos:** mortalidad y descarte con **+** y **−**, de qué murieron, alimento en quintales o en libras con sugerencias según el consumo reciente, y la temperatura y la humedad del galpón, con lo que significan a esa edad.
- **Varios galpones:** cada ciclo en el suyo, y una misma pollada repartida entre galpones cuando ya no caben, con la densidad y el equipo calculados con las medidas de cada uno.
- **Guía del día contra Cobb 500:** peso ideal frente al real, alimento del día y acumulado, conversión esperada, agua, temperatura y mortalidad esperada. La primera semana se juzga aparte: recibo, incubadora y peso al día 7.
- **Pesar bien:** cuántas aves pesar para que el promedio valga para todo el galpón, con el margen de error, la uniformidad y el CV calculados en vivo mientras se pesa.
- **Alimento:** el tipo de cada saco (pre-inicio, iniciador, crecimiento, engorde), para cuántos días alcanza, cuánto falta comprar y a qué precio. Lo que sobra al cerrar pasa al ciclo siguiente con su costo.
- **Leer facturas con una foto:** la factura del almacén se lee con la API de Claude. Cada alimento, con su tipo y sus quintales, va al ciclo que lo está dando, y lo demás por categoría, con el ITBIS repartido. Avisa si la factura ya se anotó, si el quintal subió y si el NCF o el RNC no cuadran. Sin señal, la foto espera y se lee sola.
- **¿A cuánto y cuándo vender?:** precio mínimo por libra para no perder, escalera de precios por margen, el día en que la ganancia deja de subir y la ganancia estimada con su rango. También dice si conviene más vender el pollo arreglado o en pie.
- **Ventas y cobros:** ventas por cajas como en el cuaderno del pollero, aves que se cuadran solas cuando sale el último pollo, ventas a crédito y lo que debe cada comprador.
- **Sociedad:** gastos y ganancias repartidos por porcentaje, lo que puso y cobró cada socio, quién le entrega cuánto a quién, y el ciclo enviado al socio como copia de solo lectura.
- **Alertas y sanidad:** días sin registrar o sin pesar, mortalidad alta, conversión desviada del estándar, calor, cambios de fase, las vacunas del plan sanitario y los días de retiro de cada medicina antes de la venta.
- **Reportes y respaldo:** comparación entre camadas, incubadoras y galpones, imagen para WhatsApp, Excel y PDF del ciclo, y respaldo `.json` que se revisa antes de restaurar.
- **Teléfono y computadora:** la misma granja en los dos con un código —sin cuentas ni contraseñas—. Lo que se anota en uno sale en el otro, y sin señal espera y se manda al volver.
- **En la computadora:** las secciones a la izquierda, Inicio y Reportes en columnas, las hojas como ventanas y **tablas** de los días, los gastos y las ventas con sus totales, que se ordenan por columna y se corrigen con un clic. Se anota con el teclado: R el día, G un gasto, V una venta, y Enter guarda.

El detalle de cada función está en **[la lista completa](docs/funcionalidades.md)**.

## Lo técnicamente interesante

- **Estimado de peso con un filtro de Kalman:** sigue qué fracción del peso Cobb lleva el lote, en escala logarítmica, con todos los pesajes y no solo el último. A cada pesaje le da peso según cuántas aves se pesaron y qué tan parejas estaban, aprende de lo que lograron las polladas cerradas de la granja y entrega el peso al vender y la ganancia con su rango (8 de cada 10 veces).
- **La báscula de la granja contra la del pollero:** el mismo filtro estima a la vez el peso del lote y cuánto se aparta la báscula de la granja de la del comprador, aprendido de las ventas cerradas y acercado a cero mientras hay pocos datos.
- **Muestreo estadístico:** tamaño de muestra, intervalo de confianza del 95 % con corrección por población finita, CV y uniformidad.
- **El mejor día de venta, al margen:** compara día por día el costo de la libra marginal con el precio de venta, porque cada día extra el pollo convierte peor.
- **Facturas leídas con IA y revisadas con reglas:** la foto va del teléfono a la API de Claude, que devuelve JSON con un esquema fijo, y la app vuelve a revisar cada campo. Las reglas fiscales dominicanas —la forma del NCF y del e-NCF, el dígito verificador del RNC (módulo 11) y el QR de la DGII— se revisan en el teléfono; el ITBIS y el descuento se reparten al centavo para que lo anotado sume el total, y cada alimento va al ciclo según su fase y la edad del lote ese día. La foto se guarda antes de leerla, así que sin señal espera y se lee sola al volver.
- **Local-first reactivo:** IndexedDB con Dexie y *live queries*; cada escritura vuelve a pintar solo las vistas afectadas, sin esperar a ningún servidor, y los respaldos viejos se migran solos.
- **Sincronización sin cuentas:** un *middleware* de Dexie, debajo de todas las escrituras, anota cada fila que cambia en una bandeja de salida dentro de la misma transacción, y la app la sube cuando hay señal a una función de Vercel con Postgres (Neon). El servidor no sabe nada de pollos: guarda la última versión de cada fila con un número de cambio por granja, y cada aparato baja lo que cambió desde el último número que vio. Los ids nuevos son al azar entre 2⁵² y 2⁵³ para que el teléfono y la computadora anoten a la vez sin chocar, y la granja se conoce por el hash de su código: el código no se guarda.
- **Una app, dos pantallas:** el diseño cambia por el ancho —desde 1024 px, barra lateral, columnas y ventanas— y el trato por el puntero: con ratón, el cursor espera en la primera casilla, Enter guarda y las teclas llevan a cada sección; con el dedo, nada salta solo.
- **Archivos hechos en el teléfono:** el `.xlsx` se escribe sin librerías y el reporte se dibuja en Canvas 2D y se comparte con la Web Share API.
- **Calidad:** pruebas con Vitest, pruebas de pantalla con Playwright en el tamaño de un iPhone y de una computadora —la sincronización, contra el servidor de verdad con Postgres en memoria (PGlite)— y CI en cada PR.

## Arquitectura

SPA local-first. La capa de datos es reactiva: cualquier escritura en IndexedDB re-renderiza las vistas afectadas. El único servidor es opcional: una función de Vercel que lleva los cambios entre el teléfono y la computadora.

```
api/           La función de Vercel que sincroniza la granja: guarda la última
               versión de cada fila en Postgres (Neon) y devuelve lo que cambió
src/
  db/          Esquema Dexie (lotes, registros, pesajes, gastos, ingresos,
               aplicaciones, entregas, deudas, abonos, las facturas leídas con
               una foto y la copia de antes de restaurar), borrar un ciclo,
               armar el respaldo, leer y guardar una factura, y la bandeja de
               salida y el motor que sincronizan con el servidor
  lib/         Lógica de dominio: métricas, curva Cobb 500, plan de alimento,
               muestreo estadístico, equipo y galpones, alertas, calor, retiro,
               primera semana, proyección de venta, precios y punto óptimo,
               cobros, sociedad, reporte en canvas, Excel (.xlsx propio), ciclo
               compartido, revisión de archivos, formato es-DO, la lectura de
               facturas con la API de Claude y las reglas fiscales dominicanas
               (NCF, RNC, el QR de la DGII)
  components/  UI reutilizable: las hojas para anotar (hojas/), cards,
               gráficos, comparación, la barra lateral y las teclas de la
               computadora
  screens/     Inicio, Ciclos, Detalle con sus pestañas (ciclo/) y sus fichas,
               Nuevo ciclo, Tablas, Reportes, Te deben, Deudas, Ajustes, Imprimir
e2e/           Pruebas de pantalla con Playwright
```

**Flujo de datos:** `IndexedDB (Dexie)` → `useLiveQuery` → `métricas puras` → `UI (React)`.

**Sincronización:** `escritura` → `cambios` (en la misma transacción) → `/api/sync` → `Postgres (Neon)` → `el otro aparato`.

**Carga:** Inicio y Ciclos van en el paquete de entrada; las demás pantallas se bajan al abrirse y las librerías van aparte, para que una actualización de la app no las vuelva a bajar. La librería de la API de Claude y la que busca el código QR van en un paquete aparte que se carga solo al leer una factura: no pesan al abrir la app. Con la app instalada todo queda guardado en el teléfono.

## Stack tecnológico

| Capa | Tecnologías |
|------|-------------|
| UI | React 19, Tailwind CSS, animaciones en CSS, gráficas propias en SVG |
| Datos | Dexie sobre IndexedDB, live queries reactivas |
| Offline / PWA | vite-plugin-pwa (Workbox), letras incluidas en la app (Fontsource) |
| Lenguaje / build | TypeScript, Vite |
| Leer facturas | API de Claude (`@anthropic-ai/sdk`) con la respuesta en JSON con esquema, jsQR para el código QR de la DGII |
| Sincronización | Función de Vercel (`api/sync.ts`), Postgres en Neon (`@neondatabase/serverless`); en las pruebas, PGlite |
| Reporte | Canvas 2D nativo + Web Share API, `.xlsx` propio, hoja para imprimir |
| Calidad | Vitest, Playwright (pruebas de pantalla), oxlint, GitHub Actions en cada PR |
| Despliegue | Vercel |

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

## Instalar en el teléfono

1. Abre la URL en Safari (iPhone) o Chrome (Android).
2. **Compartir → Añadir a pantalla de inicio** (iOS) o **Instalar** (Android). Inicio lo ofrece hasta que se instala: en Android con un botón, en el iPhone con los pasos.
3. Se abre desde su ícono, a pantalla completa y sin conexión.

En el iPhone conviene instalarla: Safari puede borrar los datos de una página que no se abre en siete días, y la app instalada guarda los suyos aparte. Como empieza vacía, quien ya tenía datos en Safari hace un respaldo allí y lo restaura en la app.

**En la computadora:** ábrela en Chrome o Edge, que la instalan con el ícono de la barra de direcciones. Para que tenga lo del teléfono: en el teléfono, **Ajustes → Teléfono y computadora → Crear el código de la granja**; en la computadora, **Tengo un código**, o abre el enlace que te mandaste.

## Licencia

© 2026 AngelixVrobles. **Uso gratuito**: cualquiera puede instalarla y usarla sin pagar; no se permite venderla ni copiar, modificar o publicar el código sin permiso por escrito. Texto completo en [`LICENSE`](LICENSE).

---

**Angelix Vásquez R.** · [GitHub](https://github.com/AngelixVrobles)
