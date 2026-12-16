/* Админка архива БТИ без сервера: читает и пишет файлы сайта прямо в GitHub.
   Токен хранится только в браузере (localStorage) и уходит напрямую на api.github.com. */
(function () {
  'use strict';
  window.__ghAdminLoaded = (window.__ghAdminLoaded || 0) + 1;
  window.addEventListener('error', function (e) { window.__ghError = String(e.message); });
  var OWNER = 'maksonshik';
  var REPO = 'bti-archive';
  var BRANCH = 'main';
  var TKEY = 'bti-gh-admin-token';
  var API = 'https://api.github.com';

  var state = { token: '', records: [], site: null, header: '', current: null, photo: '', baseManifest: null, baseHeader: '' };

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

  function toast(text, kind) {
    var t = $('toast');
    t.textContent = text;
    t.className = 'toast show ' + (kind || '');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.className = 'toast'; }, 3600);
  }

  function gh(path, options) {
    options = options || {};
    var headers = { authorization: 'Bearer ' + state.token, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
    if (options.body) headers['content-type'] = 'application/json';
    return fetch(API + path, { method: options.method || 'GET', headers: headers, body: options.body })
      .then(function (r) {
        return r.text().then(function (txt) {
          var data = txt ? JSON.parse(txt) : null;
          if (!r.ok) throw new Error((data && data.message) || ('HTTP ' + r.status));
          return data;
        });
      });
  }

  function utf8b64(text) {
    var bytes = new TextEncoder().encode(text);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 8192) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    return btoa(bin);
  }
  function b64utf8(b64) {
    var bin = atob(String(b64 || '').replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ---------- чтение файлов сайта ---------- */
  function filePath(name) {
    /* админка живёт в /admin/, сайт — на уровень выше */
    return '../assets/js/' + name;
  }

  function readFileViaApi(pathInRepo) {
    return gh('/repos/' + OWNER + '/' + REPO + '/contents/' + pathInRepo + '?ref=' + BRANCH)
      .then(function (j) { return { sha: j.sha, text: b64utf8(j.content) }; });
  }

  function loadSite() {
    $('status').value = 'Читаю репозиторий…';
    return Promise.all([
      readFileViaApi('assets/js/data.js'),
      readFileViaApi('assets/js/people.js'),
    ]).then(function (files) {
      state.baseManifest = files[0].sha;
      var dataText = files[0].text;
      state.header = dataText.slice(0, dataText.indexOf('{'));
      window.BTI = undefined;
      new Function(dataText)();
      var D = window.BTI;
      state.site = D;
      var records = (D.records || []).slice();
      var peopleText = files[1].text;
      var m = peopleText.match(/var people = (\[[\s\S]*?\]);/);
      var people = [];
      if (m) { try { people = JSON.parse(m[1]); } catch (e) { console.warn('people.js не разобран', e); } }
      state.records = records.concat(people);
      state.peopleSha = files[1].sha;
      $('status').value = 'Загружено: ' + state.records.length + ' карточек';
      renderList();
    });
  }

  /* ---------- запись файлов ---------- */
  function commitFile(pathInRepo, text, message, sha) {
    var body = { message: message, content: utf8b64(text), branch: BRANCH };
    if (sha) body.sha = sha;
    return gh('/repos/' + OWNER + '/' + REPO + '/contents/' + pathInRepo, { method: 'PUT', body: JSON.stringify(body) })
      .then(function (j) { return j.content && j.content.sha; });
  }

  function buildFiles() {
    var base = state.records.filter(function (r) { return !r.group; });
    var people = state.records.filter(function (r) { return r.group; });
    var D = Object.assign({}, state.site);
    D.records = base.map(function (r) {
      var out = Object.assign({}, r);
      delete out.updatedAt;
      delete out.group;
      if (!out.photoCaption) delete out.photoCaption;
      return out;
    });
    var dataText = state.header + JSON.stringify(D, null, 2) + ';\n';
    var peopleText = '/* Люди БТИ АлтГТУ: руководство, директора, преподаватели.\n' +
      '   Источник: официальный сайт института — «Руководство», «История»,\n' +
      '   «Педагогический состав» (bti.secna.ru). Публикуется из админки. */\n' +
      '(function () {\n  "use strict";\n  var D = window.BTI;\n  if (!D) return;\n  var people = ' +
      JSON.stringify(people.map(function (r) { var o = Object.assign({}, r); delete o.updatedAt; if (!o.photo) { delete o.photo; delete o.photoCaption; } return o; }), null, 1) +
      ';\n  D.records = D.records.concat(people);\n  D.peopleMeta = {\n' +
      '    leadership: people.filter(function (p) { return p.group === "leadership"; }).length,\n' +
      '    directors: people.filter(function (p) { return p.group === "director"; }).length,\n' +
      '    teachers: people.filter(function (p) { return p.group === "teacher"; }).length,\n' +
      '    total: people.length,\n    source: "https://www.bti.secna.ru/sveden/managers/",\n    updated: "' +
      new Date().toISOString().slice(0, 10) + '"\n  };\n})();\n';
    return { dataText: dataText, peopleText: peopleText };
  }

  function saveAll(message) {
    var files = buildFiles();
    $('status').value = 'Сохраняю data.js…';
    return commitFile('assets/js/data.js', files.dataText, message + ' · данные', state.baseManifest)
      .then(function (sha) { state.baseManifest = sha; $('status').value = 'Сохраняю people.js…'; return readFileViaApi('assets/js/people.js'); })
      .then(function (cur) { return commitFile('assets/js/people.js', files.peopleText, message + ' · люди', cur.sha); })
      .then(function (sha) { state.peopleSha = sha; $('status').value = 'Готово: сайт пересоберётся за 1–2 минуты'; });
  }

  /* ---------- вход ---------- */
  function tokenFromHash() {
    var m = location.hash.match(/[#&]t=([^&]+)/);
    if (!m) return '';
    var token = decodeURIComponent(m[1]);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    return token;
  }

  function start() {
    /* хеш читаем один раз: tokenFromHash() очищает адресную строку */
    var fromHash = tokenFromHash();
    if (fromHash) localStorage.setItem(TKEY, fromHash);
    state.token = fromHash || localStorage.getItem(TKEY) || '';
    if (!state.token) { $('loginView').hidden = false; return; }
    gh('/user').then(function (u) {
      $('loginHint').textContent = 'Аккаунт: ' + u.login;
      enter();
    }).catch(function () {
      localStorage.removeItem(TKEY);
      state.token = '';
      $('loginView').hidden = false;
      $('loginError').textContent = 'Токен не подошёл или истёк';
    });
  }

  function enter() {
    $('loginView').hidden = true;
    $('appView').hidden = false;
    $('logout').hidden = false;
    loadSite().catch(function (err) { toast('Не удалось прочитать репозиторий: ' + err.message, 'err'); });
  }

  $('loginBtn').addEventListener('click', function () {
    var token = $('token').value.trim();
    if (!token) return;
    state.token = token;
    localStorage.setItem(TKEY, token);
    gh('/user').then(enter).catch(function (err) {
      localStorage.removeItem(TKEY);
      $('loginError').textContent = 'Токен не подошёл: ' + err.message;
    });
  });

  $('logout').addEventListener('click', function () {
    localStorage.removeItem(TKEY);
    state.token = '';
    $('appView').hidden = true;
    $('loginView').hidden = false;
  });

  /* ---------- список ---------- */
  function renderList() {
    var q = $('search').value.trim().toLowerCase();
    var list = state.records.filter(function (r) {
      return !q || (r.title + ' ' + r.id).toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return String(b.year || '').localeCompare(String(a.year || '')) || String(a.title).localeCompare(String(b.title), 'ru'); });
    $('counter').textContent = 'Всего ' + state.records.length + ' · найдено ' + list.length;
    $('list').innerHTML = list.slice(0, 300).map(function (r) {
      return '<li><button type="button" data-id="' + esc(r.id) + '"><b>' + esc(r.title) + '</b>' +
        '<small>' + esc(r.fund + ' · ' + r.status + ' · ' + (r.year || r.dateLabel || '—')) + '</small></button></li>';
    }).join('') || '<li class="hint">Ничего не найдено</li>';
  }
  $('search').addEventListener('input', renderList);
  $('list').addEventListener('click', function (e) {
    var b = e.target.closest('[data-id]');
    if (!b) return;
    var rec = state.records.filter(function (r) { return r.id === b.dataset.id; })[0];
    if (rec) openEditor(rec);
  });
  $('reloadBtn').addEventListener('click', function () { loadSite().catch(function (e) { toast(e.message, 'err'); }); });

  /* ---------- редактор ---------- */
  function factRow(label, value) {
    var div = document.createElement('div');
    div.className = 'fact-row';
    div.innerHTML = '<input class="fl" placeholder="Метка" value="' + esc(label || '') + '">' +
      '<input class="fv" placeholder="Значение" value="' + esc(value || '') + '">' +
      '<button type="button" class="btn btn-sm fdel">×</button>';
    div.querySelector('.fdel').addEventListener('click', function () { div.remove(); });
    return div;
  }

  function renderPhoto() {
    var src = state.photo
      ? (state.photo.startsWith('http') ? state.photo : '../assets/img/' + state.photo)
      : '';
    $('photoPrev').innerHTML = src
      ? '<img src="' + esc(src) + '" alt="">'
      : '<span>нет фото</span>';
  }

  function openEditor(rec) {
    state.current = rec || null;
    state.photo = (rec && rec.photo) || '';
    $('editor').hidden = false;
    $('editorTitle').textContent = rec ? 'Карточка: ' + rec.title : 'Новая карточка';
    $('deleteBtn').hidden = !rec;
    $('saveError').textContent = '';
    $('f-title').value = rec ? rec.title : '';
    $('f-id').value = rec ? rec.id : '';
    $('f-fund').value = rec ? rec.fund : 'F1';
    $('f-kind').value = rec ? rec.kind : 'event';
    $('f-group').value = rec && rec.group ? rec.group : '';
    $('f-status').value = rec ? rec.status : 'checking';
    $('f-year').value = rec && rec.year ? rec.year : '';
    $('f-datelabel').value = rec && rec.dateLabel ? rec.dateLabel : '';
    $('f-decade').value = rec && rec.decade ? rec.decade : '';
    $('f-place').value = rec && rec.place ? rec.place : 'Бийск · БТИ АлтГТУ';
    $('f-op').value = rec && rec.op ? rec.op : '1';
    $('f-delo').value = rec && rec.delo ? rec.delo : '';
    $('f-subtitle').value = rec && rec.subtitle ? rec.subtitle : '';
    $('f-photo').value = rec && rec.photo ? rec.photo : '';
    $('f-photocaption').value = rec && rec.photoCaption ? rec.photoCaption : '';
    $('f-body').value = rec && rec.body ? rec.body.join('\n') : '';
    $('f-related').value = rec && rec.related ? rec.related.join(', ') : '';
    $('f-tags').value = rec && rec.tags ? rec.tags.join(', ') : '';
    $('f-sourcelabel').value = rec && rec.sourceLabel ? rec.sourceLabel : '';
    $('f-sourceurl').value = rec && rec.sourceUrl ? rec.sourceUrl : '';
    $('uploadState').textContent = '';
    var host = $('facts');
    host.innerHTML = '';
    ((rec && rec.facts) || [['Год', '']]).forEach(function (f) { host.appendChild(factRow(f[0], f[1])); });
    if (!host.children.length) host.appendChild(factRow('', ''));
    renderPhoto();
    $('editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('f-photo').addEventListener('input', function () { state.photo = $('f-photo').value.trim(); renderPhoto(); });
  $('addFact').addEventListener('click', function () { $('facts').appendChild(factRow('', '')); });
  $('newBtn').addEventListener('click', function () { openEditor(null); });
  $('cancelBtn').addEventListener('click', function () { $('editor').hidden = true; state.current = null; });

  /* ---------- фото: уменьшаем в браузере и кладём в репозиторий ---------- */
  function slugify(text) {
    var map = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
    return String(text).toLowerCase().split('').map(function (c) { return map[c] !== undefined ? map[c] : c; }).join('')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'photo';
  }

  function resizeTo(bitmap, w, h, quality) {
    var canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext('2d');
    var scale = Math.max(w / bitmap.width, h / bitmap.height);
    var dw = bitmap.width * scale, dh = bitmap.height * scale;
    ctx.fillStyle = '#f7f2e7';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, (w - dw) / 2, (h - dh) / 2 * 0.9, dw, dh);
    return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', quality); });
  }

  function blobB64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(',')[1]); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  $('f-file').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { toast('Фото больше 15 МБ — уменьшите или выберите другое', 'err'); return; }
    $('uploadState').textContent = 'Готовлю фото…';
    createImageBitmap(file).then(function (bitmap) {
      return Promise.all([resizeTo(bitmap, 600, 800, 0.86), resizeTo(bitmap, 240, 320, 0.8)]);
    }).then(function (blobs) {
      var base = 'adm-' + slugify(file.name.replace(/\.[^.]+$/, '')) + '-' + Date.now().toString(36);
      state.photoName = base + '.jpg';
      $('uploadState').textContent = 'Загружаю в репозиторий…';
      return Promise.all([
        blobB64(blobs[0]).then(function (b64) {
          return gh('/repos/' + OWNER + '/' + REPO + '/contents/assets/img/' + base + '.jpg', {
            method: 'PUT', body: JSON.stringify({ message: 'фото: ' + base, content: b64, branch: BRANCH }),
          });
        }),
        blobB64(blobs[1]).then(function (b64) {
          return gh('/repos/' + OWNER + '/' + REPO + '/contents/assets/img/' + base + '-sm.jpg', {
            method: 'PUT', body: JSON.stringify({ message: 'фото: ' + base + ' (превью)', content: b64, branch: BRANCH }),
          });
        }),
      ]);
    }).then(function () {
      state.photo = state.photoName;
      $('f-photo').value = state.photoName;
      renderPhoto();
      $('uploadState').textContent = 'Фото загружено: ' + state.photo;
      toast('Фото в репозитории', 'ok');
    }).catch(function (err) {
      $('uploadState').textContent = '';
      toast('Фото не загрузилось: ' + err.message, 'err');
    });
  });

  /* ---------- сохранение карточки ---------- */
  function collect() {
    var facts = [];
    [].slice.call($('facts').querySelectorAll('.fact-row')).forEach(function (row) {
      var l = row.querySelector('.fl').value.trim();
      var v = row.querySelector('.fv').value.trim();
      if (l || v) facts.push([l, v]);
    });
    return {
      id: $('f-id').value.trim() || (slugify($('f-title').value) + '-' + Date.now().toString(36)),
      title: $('f-title').value.trim(),
      subtitle: $('f-subtitle').value.trim(),
      fund: $('f-fund').value,
      kind: $('f-kind').value,
      group: $('f-group').value || undefined,
      status: $('f-status').value,
      year: $('f-year').value ? Number($('f-year').value) : undefined,
      dateLabel: $('f-datelabel').value.trim(),
      decade: $('f-decade').value.trim(),
      place: $('f-place').value.trim(),
      op: $('f-op').value.trim() || '1',
      delo: $('f-delo').value.trim(),
      photo: state.photo,
      photoCaption: $('f-photocaption').value.trim(),
      body: $('f-body').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
      facts: facts,
      related: $('f-related').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
      tags: $('f-tags').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
      sourceLabel: $('f-sourcelabel').value.trim(),
      sourceUrl: $('f-sourceurl').value.trim(),
    };
  }

  $('editor').addEventListener('submit', function (e) {
    e.preventDefault();
    $('saveError').textContent = '';
    var rec = collect();
    if (!rec.title) { $('saveError').textContent = 'Нужен заголовок'; return; }
    if (!rec.body.length) { $('saveError').textContent = 'Нужен текст карточки'; return; }
    if (!rec.facts.length) { $('saveError').textContent = 'Нужен хотя бы один факт'; return; }
    if (!rec.tags.length) { $('saveError').textContent = 'Нужен хотя бы один тег'; return; }
    if (!rec.added) rec.added = new Date().toISOString().slice(0, 10);

    var idx = state.records.findIndex(function (r) { return r.id === rec.id || r.id === (state.current && state.current.id); });
    var isNew = idx < 0;
    $('saveBtn').disabled = true;
    if (isNew) state.records.push(rec); else state.records[idx] = rec;
    saveAll((isNew ? 'админка: добавлена ' : 'админка: изменена ') + rec.title)
      .then(function () {
        state.current = rec;
        $('f-id').value = rec.id;
        toast(isNew ? 'Карточка добавлена, сайт обновится через минуту' : 'Сохранено', 'ok');
        renderList();
      })
      .catch(function (err) { $('saveError').textContent = err.message; })
      .then(function () { $('saveBtn').disabled = false; });
  });

  $('deleteBtn').addEventListener('click', function () {
    var id = state.current && state.current.id;
    if (!id || !confirm('Удалить карточку «' + state.current.title + '»?')) return;
    state.records = state.records.filter(function (r) { return r.id !== id; });
    saveAll('админка: удалена ' + id).then(function () {
      toast('Карточка удалена', 'ok');
      $('editor').hidden = true;
      state.current = null;
      renderList();
    }).catch(function (err) { toast('Не удалось: ' + err.message, 'err'); });
  });

  start();
})();
