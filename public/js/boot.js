/* La Pizarra — arranque. Carga los archivos en orden según el modo:
   - En línea (config.js con datos de Supabase): base de datos real.
   - Demostración (config.js vacío): datos de ejemplo guardados en el navegador. */
(function () {
  var cfg = window.LP_CONFIG || {};
  var online = !!(cfg.supabaseUrl && cfg.supabaseKey);
  var files = online
    ? ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.4/dist/umd/supabase.js', 'js/store-online.js']
    : ['js/demo-data.js', 'js/store.js'];
  files = files.concat(['js/scorer.js', 'js/admin.js', 'js/tv.js', 'js/app.js']);
  if (online) { // en línea: sin avisos de demostración
    ['demoBanner', 'demoFoot'].forEach(function (id) { var el = document.getElementById(id); if (el) el.remove(); });
  }
  function next(i) {
    if (i >= files.length) return;
    var s = document.createElement('script');
    s.src = files[i];
    s.onload = function () { next(i + 1); };
    s.onerror = function () {
      var m = document.getElementById('view');
      if (m) m.innerHTML = '<div class="card empty"><h3>No se pudo abrir La Pizarra</h3><p>' + (online && i === 0 ? 'Revisa tu conexión a internet y vuelve a intentar.' : 'Falta el archivo ' + files[i] + '.') + '</p></div>';
    };
    document.body.appendChild(s);
  }
  next(0);
  // Funciona sin señal al recargar (solo en la versión publicada en internet)
  if (online && 'serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
