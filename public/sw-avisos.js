// Los avisos de la granja: los manda el servidor y aquí se muestran, aunque
// la app esté cerrada. Al tocar uno, la app se abre donde dice el aviso.
// Va aparte del service worker que arma Vite, que lo carga con importScripts.

self.addEventListener('push', (event) => {
  let a = {}
  try {
    a = event.data ? event.data.json() : {}
  } catch {
    a = { cuerpo: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(a.titulo || 'AviControl', {
      body: a.cuerpo || '',
      icon: '/pwa-192.png',
      lang: 'es',
      // El de la mañana de hoy reemplaza al de ayer, pero suena igual.
      tag: a.etiqueta || undefined,
      renotify: !!a.etiqueta,
      data: { url: typeof a.url === 'string' && a.url.startsWith('/') ? a.url : '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin)
  event.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const abierta = ventanas.find((v) => new URL(v.url).origin === destino.origin)
      if (abierta) {
        await abierta.focus()
        // Cambia de pantalla sin recargar: lo que se está anotando no se pierde.
        abierta.postMessage({ tipo: 'abrir', url: destino.pathname + destino.search })
        return
      }
      await self.clients.openWindow(destino.href)
    })(),
  )
})
