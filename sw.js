// Service worker kecil: menyimpan "cangkang" aplikasi (logo, ikon) supaya cepat terbuka.
// Data inventaris tetap selalu diambil langsung dari Google Sheet (butuh internet).
var CACHE = 'inventaris-mediamaf-v6';
// Alamat web app (/exec), dititipkan index.html saat mendaftarkan service worker: sw.js?app=...
var APP = new URL(location.href).searchParams.get('app') || '';
var SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'favicon.png', 'apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Apps Script & Google: langsung ke jaringan
  // Halaman: coba jaringan dulu (supaya perubahan APP_URL langsung terpakai), kalau offline pakai cache
  if (e.request.mode === 'navigate') {
    // cache: 'no-store' -> selalu ambil index.html terbaru dari GitHub, jangan salinan lama di HP
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(function (r) {
      var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put('index.html', copy); }); return r;
    }).catch(function () { return caches.match('index.html'); }));
    return;
  }
  // manifest: ambil yang terbaru dulu (supaya shortcut baru di ikon app terbaca), offline pakai cache
  if (/manifest\.webmanifest$/.test(url.pathname)) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(function (r) {
      var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put('manifest.webmanifest', copy); }); return r;
    }).catch(function () { return caches.match('manifest.webmanifest'); }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (hit) { return hit || fetch(e.request); }));
});

// Notifikasi HP walau app ditutup: server hanya "mencolek" (push kosong), isinya diambil dari web app.
self.addEventListener('push', function (e) {
  e.waitUntil(self.registration.pushManager.getSubscription().then(function (sub) {
    if (!sub || !APP) return null;
    return fetch(APP + '?push=' + encodeURIComponent(sub.endpoint), { cache: 'no-store' })
      .then(function (r) { return r.json(); }).catch(function () { return null; });
  }).then(function (res) {
    return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      var dilihat = list.some(function (c) { return c.visibilityState === 'visible'; });
      var items = (res && res.items) || [];
      if (dilihat) { // app sedang dibuka: app yang menampilkan (kecuali notifikasi tes)
        list.forEach(function (c) { c.postMessage({ type: 'mm-push' }); });
        items = items.filter(function (n) { return n.j === 'tes'; });
        if (!items.length) return;
        res = { items: items };
      }
      if (!res) return self.registration.showNotification('Inventaris MEDIAMAF', { body: 'Ada kabar baru. Buka app untuk melihat.', icon: 'icon-192.png', badge: 'favicon.png', tag: 'mm-umum' });
      return Promise.all((res.items || []).slice(0, 4).map(function (n) {
        return self.registration.showNotification(n.title || 'Inventaris MEDIAMAF', {
          body: n.body || '', icon: 'icon-192.png', badge: 'favicon.png', tag: n.tag, renotify: true,
          vibrate: n.j === 'telat' || n.j === 'lapor' ? [200, 100, 200, 100, 200] : [150, 80, 150],
          data: { kode: n.kode || '' }
        });
      }));
    });
  }));
});

// Notifikasi dipencet: buka / tampilkan lagi aplikasinya (kalau ada kode barang, langsung ke barangnya)
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var kode = (e.notification.data && e.notification.data.kode) || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if ('focus' in list[i]) return list[i].focus();
    return self.clients.openWindow ? self.clients.openWindow('./' + (kode ? '?kode=' + encodeURIComponent(kode) : '')) : null;
  }));
});
