/* Подключение живых данных из админки.
   • Пока window.BTI_API не задан и сайт открыт не с localhost — работает статический
     архив из data.js/people.js (GitHub Pages).
   • window.BTI_API = ''  — живое API выключено принудительно.
   • window.BTI_API = 'https://admin.example.com' — брать карточки оттуда.
   Снимок сервера кэшируется в localStorage: первый экран рисуется мгновенно,
   а если данные на сервере новее — страница один раз перезагружается.            */
(function () {
  'use strict';

  var CACHE = 'bti-archive-remote-v1';
  var explicit = typeof window.BTI_API === 'string' ? window.BTI_API : null;
  var isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var base = explicit !== null ? explicit : (isLocal ? '' : null);
  if (base === null) return;                 /* статический режим */
  base = base.replace(/\/$/, '');
  var api = base + '/api';

  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) { return null; }
  }
  function writeCache(snapshot) {
    try { localStorage.setItem(CACHE, JSON.stringify(snapshot)); } catch (e) { /* переполнение — не критично */ }
  }
  function hash(list) {
    var s = JSON.stringify(list);
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h;
  }
  function apply(list) {
    if (!window.BTI || !Array.isArray(list) || !list.length) return false;
    window.BTI.records = list;
    window.BTI.remote = true;
    return true;
  }

  /* 1. мгновенный снимок из кэша — до отрисовки приложения */
  var cached = readCache();
  if (cached && Array.isArray(cached.records) && cached.records.length) apply(cached.records);

  /* 2. свежие данные с сервера */
  fetch(api + '/records', { headers: { accept: 'application/json' }, cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      if (!j || !Array.isArray(j.records) || !j.records.length) return;
      var freshHash = hash(j.records);
      var cachedHash = cached ? hash(cached.records) : null;
      writeCache({ at: new Date().toISOString(), records: j.records });
      if (freshHash === cachedHash) return;            /* всё уже на экране */
      if (!window.BTI.ready) { apply(j.records); return; }
      /* приложение уже отрисовано по старому снимку — один раз перезагружаем */
      if (!sessionStorage.getItem('bti-remote-reloaded')) {
        sessionStorage.setItem('bti-remote-reloaded', '1');
        location.reload();
      }
    })
    .catch(function () { /* сервер недоступен — остаёмся на статике */ });
})();
