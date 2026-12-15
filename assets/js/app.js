/* ============================================================
   Цифровая память института — клиентская логика архива.
   Без зависимостей. Данные — window.BTI из assets/js/data.js.

   Маршруты (hash):
     #/                 — обложка
     #/chronicle        — фонд Ф.1, хроника 1959–2026
     #/people           — фонд Ф.2, люди
     #/buildings        — фонд Ф.3, корпуса
     #/life             — фонд Ф.4, традиции и жизнь
     #/archive          — каталог всех единиц хранения
     #/about            — о проекте, проверка фактов, FAQ
     #/contribute       — передать материал
     #/record/<id>      — карточка материала
   ============================================================ */
(function () {
  'use strict';

  var D = window.BTI;
  var app = document.getElementById('app');

  if (!D || !app) {
    if (app) app.innerHTML = '<div class="wrap"><div class="empty"><h3>Данные архива не загрузились</h3><p>Проверьте, что файл <code>assets/js/data.js</code> подключён.</p></div></div>';
    return;
  }

  /* ---------- утилиты ---------- */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) { return ESC[m]; });
  }
  function imgUrl(name, small) {
    if (!name) return '';
    if (!small) return 'assets/img/' + name;
    return 'assets/img/' + name.replace(/(\.\w+)$/, '-sm$1');
  }
  function short(text, max) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    var cut = s.slice(0, max);
    var sp = cut.lastIndexOf(' ');
    return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[.,;:—\-]$/, '') + '…';
  }
  function plural(n, one, few, many) {
    var mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }
  function pluralWord(n, forms) { return plural(n, forms[0], forms[1], forms[2]); }

  var funds = {};
  D.funds.forEach(function (f) { funds[f.id] = f; });
  var byId = {};
  D.records.forEach(function (r) { byId[r.id] = r; });

  var KIND_LABEL = { event: 'Событие', person: 'Персона', building: 'Корпус', tradition: 'Традиция' };

  function fundOf(r) { return funds[r.fund] || { code: 'Ф.', title: 'Фонд', route: '/archive', items: 'материалы' }; }
  function codeOf(r) { return fundOf(r).code + ' · Оп. ' + r.op + ' · Д. ' + r.delo; }
  function codeShort(r) { return fundOf(r).code + ' · Д. ' + r.delo; }
  function recUrl(r) { return '#/record/' + r.id; }
  /* Черновые карточки могут быть без года: берём его из датировки или 0. */
  function yearValue(r) {
    var y = parseInt(r.year, 10);
    if (y) return y;
    var m = String(r.dateLabel || '').match(/(\d{4})/);
    return m ? parseInt(m[1], 10) : 0;
  }
  function dateText(r) {
    return r.dateLabel || r.year || '—';
  }
  function badge(status) {
    var st = D.statuses[status];
    if (!st) return '';
    return '<span class="badge badge--' + esc(status) + '" title="' + esc(st.hint) + '">' + esc(st.label) + '</span>';
  }
  function photoImg(photo, alt, mode) {
    var eager = mode === 'hero';
    var small = mode !== 'full' && mode !== 'hero';
    return '<img src="' + esc(imgUrl(photo, small)) + '" alt="' + esc(alt) + '"' +
      (eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy" decoding="async"') + '>';
  }
  function photoBlock(photo, alt, mode) {
    if (photo) return photoImg(photo, alt, mode);
    return '<div class="photo-none"><b>БТИ</b><span>нет фотографии</span></div>';
  }
  function allWithPhoto() {
    return D.records.filter(function (r) { return !!r.photo; });
  }

  /* Галерея: все снимки фондов. Используется и в оверлее просмотра. */
  var galleryItems = allWithPhoto().map(function (r) {
    return {
      src: imgUrl(r.photo, false),
      small: imgUrl(r.photo, true),
      caption: r.photoCaption || r.title,
      year: dateText(r),
      title: r.title,
      url: recUrl(r)
    };
  });
  var galleryCache = [];

  function galleryFigures(items, limit) {
    var list = items.slice(0, limit);
    return list.map(function (it, i) {
      return '<figure data-idx="' + i + '" title="Открыть фотографию">' +
        '<div class="g-img"><img src="' + esc(it.small) + '" alt="' + esc(it.caption) + '" loading="lazy" decoding="async"></div>' +
        '<figcaption><span class="g-title">' + esc(it.caption) + '</span><span class="g-year">' + esc(it.year) + '</span></figcaption>' +
        '</figure>';
    }).join('');
  }

  /* ---------- карточки ---------- */
  function recCard(r) {
    return '<a class="rec-card" href="' + recUrl(r) + '">' +
      '<div class="rec-card-media">' +
        '<span class="rec-card-year">' + esc(dateText(r)) + '</span>' +
        photoBlock(r.photo, r.title || '', 'card') +
      '</div>' +
      '<div class="rec-card-body">' +
        '<h3>' + esc(r.title) + '</h3>' +
        '<p>' + esc(short(r.subtitle, 120)) + '</p>' +
        '<div class="rec-card-foot"><span class="rec-card-code">' + esc(codeShort(r)) + '</span>' + badge(r.status) + '</div>' +
      '</div>' +
    '</a>';
  }

  function fundCard(f, n) {
    return '<a class="fund-card" href="#' + esc(f.route) + '" data-code="' + esc(f.code) + '">' +
      '<span class="fund-code">' + esc(f.code) + '</span>' +
      '<h3>' + esc(f.title) + '</h3>' +
      '<p>' + esc(f.desc) + '</p>' +
      '<div class="fund-foot"><span class="fund-count">' + n + ' ' + esc(f.items) + '</span><span class="arrow" aria-hidden="true">→</span></div>' +
    '</a>';
  }

  function pageHead(opts) {
    return '<section class="page-head"><div class="wrap">' +
      '<p class="kicker">' + esc(opts.kicker) + '</p>' +
      '<h1>' + esc(opts.title) + '</h1>' +
      (opts.lead ? '<p class="lead">' + esc(opts.lead) + '</p>' : '') +
      (opts.meta ? '<div class="head-meta">' + opts.meta + '</div>' : '') +
    '</div></section>';
  }

  function setTitle(t) {
    document.title = t ? t + ' — Цифровая память института' : 'Цифровая память института — цифровой архив истории БТИ АлтГТУ';
  }

  /* ============================================================
     Маршрутизация
     ============================================================ */
  function parseHash() {
    var raw = location.hash.replace(/^#/, '');
    var parts = raw.split('#');
    var pathPart = parts[0] || '/';
    var anchor = parts[1] || '';
    var qs = '';
    var qi = pathPart.indexOf('?');
    if (qi >= 0) { qs = pathPart.slice(qi + 1); pathPart = pathPart.slice(0, qi); }
    var path = pathPart || '/';
    if (path.length > 1 && path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
    var query = {};
    if (qs) {
      qs.split('&').forEach(function (pair) {
        if (!pair) return;
        var kv = pair.split('=');
        var k = decodeURIComponent(kv[0]);
        var v = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
        if (k) query[k] = v;
      });
    }
    return { path: path, query: query, anchor: anchor };
  }

  var TITLES = {
    '/': '',
    '/chronicle': 'Хроника 1959–2026',
    '/people': 'Люди',
    '/buildings': 'Корпуса',
    '/life': 'Традиции и жизнь',
    '/archive': 'Каталог материалов',
    '/about': 'О проекте',
    '/contribute': 'Передать материал'
  };
  var NAV_ROUTE = {
    '/': '/', '/chronicle': '/chronicle', '/people': '/people', '/buildings': '/buildings',
    '/life': '/life', '/archive': '/archive', '/about': '/about', '/contribute': '/contribute'
  };

  function markNav(path, fundRoute) {
    var current = NAV_ROUTE[path] || (fundRoute || '');
    var links = document.querySelectorAll('.nav a[data-route]');
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute('data-route') === current) links[i].setAttribute('aria-current', 'page');
      else links[i].removeAttribute('aria-current');
    }
  }

  function route() {
    var h = parseHash();
    var m = h.path.match(/^\/record\/([\w-]+)$/);
    var fundRoute = '';
    try {
      if (TITLES.hasOwnProperty(h.path)) {
        ({ '/': renderHome, '/chronicle': renderChronicle, '/people': renderPeople,
           '/buildings': renderBuildings, '/life': renderLife, '/archive': renderArchive,
           '/about': renderAbout, '/contribute': renderContribute })[h.path](h.query);
        setTitle(TITLES[h.path]);
      } else if (m) {
        var rec = byId[m[1]];
        if (rec) {
          renderRecord(rec);
          fundRoute = fundOf(rec).route;
          setTitle(rec.title);
        } else {
          renderNotFound('Такого материала в архиве нет');
          setTitle('Материал не найден');
        }
      } else {
        renderNotFound('Страница не найдена');
        setTitle('Страница не найдена');
      }
      markNav(h.path, fundRoute);
      closeMobileNav();
      document.body.style.overflow = '';
      window.scrollTo(0, 0);
      if (h.anchor) {
        var target = document.getElementById(h.anchor);
        if (target) target.scrollIntoView({ block: 'start' });
      }
      app.focus({ preventScroll: true });
    } catch (err) {
      renderError(err);
    }
  }

  function renderError(err) {
    app.innerHTML = '<div class="wrap section"><div class="empty"><h3>Не удалось показать страницу</h3>' +
      '<p>Ошибка клиентского скрипта: ' + esc(err && err.message ? err.message : String(err)) + '</p>' +
      '<a class="btn btn-accent" href="#/">На главную</a></div></div>';
    document.documentElement.setAttribute('data-app-error', '1');
  }

  function renderNotFound(text) {
    app.innerHTML = pageHead({ kicker: '404', title: 'Материал не найден', lead: text || 'Возможно, ссылка устарела или материал ещё не оцифрован.' }) +
      '<div class="section"><div class="wrap"><div class="empty">' +
      '<h3>Что можно сделать</h3><p>Откройте каталог и найдите материал по году, фонду или тегу.</p>' +
      '<a class="btn btn-accent" href="#/archive">Открыть каталог</a></div></div></div>';
  }

  function sectionHead(o) {
    return '<div class="section-head"><div>' +
      (o.kicker ? '<p class="kicker">' + esc(o.kicker) + '</p>' : '') +
      '<h2>' + esc(o.title) + '</h2>' +
      (o.lead ? '<p>' + esc(o.lead) + '</p>' : '') +
      '</div>' +
      (o.more ? '<a class="btn btn-ghost more" href="' + esc(o.more.href) + '">' + esc(o.more.text) + '</a>' : '') +
    '</div>';
  }

  /* ============================================================
     Главная
     ============================================================ */
  function renderHome() {
    var featured = byId['ch-1959-fakultet'] || D.records[0];
    var fresh = D.records.filter(function (r) { return r.status === 'verified'; })
      .sort(function (a, b) { return yearValue(b) - yearValue(a) || b.delo - a.delo; })
      .slice(0, 6);
    galleryCache = galleryItems.slice(0, 8);
    var years = D.site.founded + '–' + D.site.year;

    app.innerHTML =
      '<section class="hero">' +
        '<div class="hero-bg">' + photoImg('institute-today.jpg', 'Главный корпус Бийского технологического института на улице Трофимова, 27', 'hero') + '</div>' +
        '<p class="hero-photo-cap">БТИ АлтГТУ · главный корпус, ул. Трофимова, 27</p>' +
        '<div class="wrap hero-in">' +
          '<div>' +
            '<p class="kicker kicker--light">Цифровой архив · ' + esc(D.site.orgShort) + '</p>' +
            '<h1>История института <em>в подлинниках</em></h1>' +
            '<p class="hero-lead">Хроника с 1959 года, биографии людей, история корпусов и студенческих традиций — с датами, подписями и указанием источника. Два факультета, десять кафедр, пять учебных корпусов: каждый материал можно проверить и дополнить.</p>' +
            '<div class="hero-actions">' +
              '<a class="btn btn-accent btn-lg" href="#/chronicle">Открыть хронику <span class="arrow" aria-hidden="true">→</span></a>' +
              '<a class="btn btn-ghost btn-lg" href="#/contribute">Передать материал</a>' +
            '</div>' +
            '<div class="hero-stats">' +
              '<div class="hero-stat"><b>' + D.records.length + '</b><span>единиц хранения</span></div>' +
              '<div class="hero-stat"><b>' + esc(years) + '</b><span>годы хроники</span></div>' +
              '<div class="hero-stat"><b>' + D.funds.length + '</b><span>фонда архива</span></div>' +
            '</div>' +
          '</div>' +
          '<article class="hero-card" aria-label="Единица хранения">' +
            '<div class="hero-card-top"><span>' + esc(codeOf(featured)) + '</span>' + badge(featured.status) + '</div>' +
            '<div class="hero-card-photo">' + photoBlock(featured.photo, featured.title, 'full') + '</div>' +
            '<p class="hero-card-cap">' + esc(featured.photoCaption || featured.title) + ', ' + esc(featured.year) + '</p>' +
            '<dl class="hero-card-meta">' +
              '<div><dt>Фонд</dt><dd>' + esc(fundOf(featured).code) + '</dd></div>' +
              '<div><dt>Датировка</dt><dd>' + esc(featured.dateLabel || featured.year) + '</dd></div>' +
              '<div><dt>Место</dt><dd>' + esc(short(featured.place, 34)) + '</dd></div>' +
            '</dl>' +
            '<a class="btn btn-outline btn-sm btn-block" href="' + recUrl(featured) + '">Открыть карточку</a>' +
          '</article>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="wrap">' +
          sectionHead({
            kicker: 'Фонды',
            title: 'Четыре фонда — одна история',
            lead: 'Каждый материал лежит в своём фонде, как в настоящем архиве: шифр, опись, дело. Так историю можно искать по дисциплине, а не по ленте новостей.',
            more: { href: '#/archive', text: 'Все материалы' }
          }) +
          '<div class="grid grid--4">' + D.funds.map(function (f) {
            return fundCard(f, D.records.filter(function (r) { return r.fund === f.id; }).length);
          }).join('') + '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section section--paper">' +
        '<div class="wrap">' +
          sectionHead({
            kicker: 'Пополнение',
            title: 'Свежее в архиве',
            lead: 'Проверенные материалы, добавленные последними: оцифровка, встречи выпускников, юбилеи.',
            more: { href: '#/archive', text: 'Открыть каталог' }
          }) +
          '<div class="grid grid--3">' + fresh.map(recCard).join('') + '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="wrap">' +
          sectionHead({
            kicker: 'Фотоархив',
            title: 'Снимки из фондов',
            lead: 'Корпуса, праздники, встречи. Нажмите на фотографию, чтобы рассмотреть.',
            more: { href: '#/life', text: 'Традиции и жизнь' }
          }) +
          '<div class="gallery">' + galleryFigures(galleryCache, 8) + '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section section--tight">' +
        '<div class="wrap">' +
          '<div class="goal-band">' +
            '<div>' +
              '<p class="kicker kicker--light">Цель проекта</p>' +
              '<h2>Помним. Сохраняем. Передаём.</h2>' +
              '<p>История вуза не должна жить в трёх абзацах Википедии. Мы собираем живые воспоминания, подписанные фотографии и хронологию с источниками — чтобы первокурсник мог узнать, с чего начинался институт, а выпускник — найти свой год. <a href="#/contribute">Передайте материал →</a></p>' +
            '</div>' +
            '<div class="audience-tags">' + D.audience.map(function (a) {
              return '<span>' + esc(a) + '</span>';
            }).join('') + '</div>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  /* ============================================================
     Хроника
     ============================================================ */
  function tlItem(r) {
    return '<article class="tl-item" data-status="' + esc(r.status) + '">' +
      '<div class="tl-year">' + esc(r.year || r.dateLabel) + '<small>' + esc(r.decade && r.decade !== '—' ? r.decade : 'без датировки') + '</small></div>' +
      '<div class="tl-body">' +
        '<div class="tl-photo">' + photoBlock(r.photo, r.photoCaption || r.title, 'card') + '</div>' +
        '<div class="tl-text">' +
          '<h3><a href="' + recUrl(r) + '">' + esc(r.title) + '</a></h3>' +
          '<p>' + esc(r.subtitle) + '</p>' +
          '<div class="tl-meta">' +
            '<span class="code">' + esc(codeOf(r)) + '</span>' +
            badge(r.status) +
            '<span class="mono-label">' + esc(short(r.place, 48)) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderChronicle() {
    var events = D.records.filter(function (r) { return r.kind === 'event'; })
      .sort(function (a, b) { return yearValue(a) - yearValue(b) || a.delo - b.delo; });
    var decades = [];
    events.forEach(function (r) {
      var d = r.decade && r.decade !== '—' ? r.decade : 'без датировки';
      if (decades.indexOf(d) < 0) decades.push(d);
    });
    var verifiedCount = events.filter(function (r) { return r.status === 'verified'; }).length;

    var chips = '<button class="chip" type="button" data-decade="" aria-pressed="true">Все годы <span class="count">' + events.length + '</span></button>' +
      decades.map(function (d) {
        var n = events.filter(function (r) { return (r.decade && r.decade !== '—' ? r.decade : 'без датировки') === d; }).length;
        return '<button class="chip" type="button" data-decade="' + esc(d) + '" aria-pressed="false">' + esc(d) + ' <span class="count">' + n + '</span></button>';
      }).join('');

    app.innerHTML = pageHead({
      kicker: 'Фонд Ф.1 · Хроника',
      title: 'Хроника 1959–2026',
      lead: 'От вечернего факультета АлтПИ до современного вуза. Каждое событие — карточка с датой, текстом и источником; материалы, требующие сверки, помечены.',
      meta: badge('verified') + '<span class="badge badge--plain">' + events.length + ' ' + pluralWord(events.length, ['событие', 'события', 'событий']) + '</span>' +
        '<span class="badge badge--plain">проверено: ' + verifiedCount + '</span>'
    }) +
      '<section class="section section--tight"><div class="wrap">' +
        '<div class="toolbar">' +
          '<div class="chips" id="decadeChips">' + chips + '</div>' +
          '<span class="mono-label" id="chronCount">' + events.length + ' ' + pluralWord(events.length, ['событие', 'события', 'событий']) + '</span>' +
        '</div>' +
        '<div class="timeline" id="timeline">' + events.map(tlItem).join('') + '</div>' +
      '</div></section>';

    var timeline = document.getElementById('timeline');
    var counter = document.getElementById('chronCount');
    var chipHost = document.getElementById('decadeChips');

    chipHost.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      var d = chip.getAttribute('data-decade');
      var list = events.filter(function (r) {
        return !d || (r.decade && r.decade !== '—' ? r.decade : 'без датировки') === d;
      });
      var pressed = chipHost.querySelectorAll('.chip');
      for (var i = 0; i < pressed.length; i++) pressed[i].setAttribute('aria-pressed', pressed[i] === chip ? 'true' : 'false');
      timeline.innerHTML = list.length ? list.map(tlItem).join('') : '<div class="empty"><h3>В этом десятилетии пока нет событий</h3><p>Материал можно передать — архив пополняется.</p><a class="btn btn-accent" href="#/contribute">Передать материал</a></div>';
      counter.textContent = list.length + ' ' + pluralWord(list.length, ['событие', 'события', 'событий']);
    });
  }

  /* ============================================================
     Люди
     ============================================================ */
  function personCard(r) {
    var pills = (r.facts || []).slice(0, 3).map(function (f) {
      return '<span class="fact-pill">' + esc(f[0]) + (f[1] ? ': ' + esc(short(f[1], 26)) : '') + '</span>';
    }).join('');
    return '<a class="person-card" href="' + recUrl(r) + '">' +
      '<div class="person-photo">' + photoBlock(r.photo, r.photoCaption || r.title, 'card') + '</div>' +
      '<div class="person-body">' +
        '<h3>' + esc(r.title) + '</h3>' +
        '<div class="role">' + esc(r.subtitle) + '</div>' +
        '<p>' + esc(short(r.body && r.body[0], 190)) + '</p>' +
        '<div class="facts-inline">' + pills + '</div>' +
      '</div>' +
    '</a>';
  }

  /* Компактная карточка преподавателя: без фото, только проверяемые поля. */
  function teacherCard(r) {
    return '<a class="teach-card" href="' + recUrl(r) + '">' +
      '<span class="teach-name">' + esc(r.title) + '</span>' +
      '<span class="teach-role">' + esc(r.subtitle) + '</span>' +
      '<span class="teach-code">' + esc(codeShort(r)) + '</span>' +
    '</a>';
  }

  function peopleGroup(title, note, list, renderer) {
    if (!list.length) return '';
    return '<section class="section section--tight"><div class="wrap">' +
      '<div class="section-head"><div><h2>' + esc(title) + '</h2>' +
        (note ? '<p class="mono-label">' + esc(note) + '</p>' : '') +
      '</div><span class="mono-label">' + list.length + ' ' +
        pluralWord(list.length, ['человек', 'человека', 'человек']) + '</span></div>' +
      renderer(list) +
    '</div></section>';
  }

  function renderPeople() {
    var people = D.records.filter(function (r) { return r.kind === 'person'; });
    var byGroup = function (g) { return people.filter(function (r) { return r.group === g; }); };
    var current = people.filter(function (r) { return r.id === 'pl-director'; });
    var directors = byGroup('director').sort(function (a, b) { return yearValue(a) - yearValue(b); });
    var leadership = byGroup('leadership');
    var veterans = people.filter(function (r) { return !r.group && r.id !== 'pl-director'; })
      .sort(function (a, b) { return a.delo - b.delo; });
    var teachers = byGroup('teacher').sort(function (a, b) { return a.title.localeCompare(b.title, 'ru'); });
    var meta = D.peopleMeta || {};
    var verified = people.filter(function (r) { return r.status === 'verified'; }).length;

    app.innerHTML = pageHead({
      kicker: 'Фонд Ф.2 · Люди',
      title: 'Люди института',
      lead: 'Директора и руководство, академик Сакович, ветераны, выпускники и весь преподавательский состав — ' +
        (teachers.length ? teachers.length + ' преподавателей' : 'преподаватели') +
        ' по данным официального сайта института. Каждая карточка с должностью, степенью и источником.',
      meta: '<span class="badge badge--plain">' + people.length + ' ' + pluralWord(people.length, ['персона', 'персоны', 'персон']) + '</span>' +
        '<span class="badge badge--plain">преподавателей: ' + teachers.length + '</span>' +
        '<span class="badge badge--plain">проверено: ' + verified + '</span>'
    }) +
      peopleGroup('Руководство института', 'По странице «Руководство» официального сайта, 2026', leadership,
        function (list) { return '<div class="grid grid--2">' + list.map(personCard).join('') + '</div>'; }) +
      peopleGroup('Действующий директор', 'Актуальная запись архива', current,
        function (list) { return '<div class="grid grid--2">' + list.map(personCard).join('') + '</div>'; }) +
      peopleGroup('Директора и деканы — история', 'По разделу «История Бийского технологического института»', directors,
        function (list) { return '<div class="grid grid--2">' + list.map(personCard).join('') + '</div>'; }) +
      peopleGroup('Академик, ветераны, выпускники', 'Биографии и воспоминания', veterans,
        function (list) { return '<div class="grid grid--2">' + list.map(personCard).join('') + '</div>'; }) +
      peopleGroup('Преподаватели', 'Педагогический состав по данным сайта института, ' + (meta.updated || '2026'), teachers,
        function (list) { return '<div class="teach-grid">' + list.map(teacherCard).join('') + '</div>'; }) +
      '<section class="section section--tight"><div class="wrap"><p class="source-note"><b>Источник</b>' +
        'Сведения о руководстве и преподавателях перенесены с официального сайта института ' +
        '(разделы «Руководство», «Педагогический состав», «История»). Если вы нашли неточность — ' +
        '<a href="#/contribute">передайте уточнение</a>: карточка будет исправлена.</p></div></section>';
  }

  /* ============================================================
     Корпуса
     ============================================================ */
  function buildingCard(r) {
    return '<a class="building-card" href="' + recUrl(r) + '">' +
      '<div class="building-media">' +
        photoBlock(r.photo, r.photoCaption || r.title, 'card') +
        '<span class="building-year">' + esc(r.year || r.dateLabel) + '</span>' +
      '</div>' +
      '<div class="building-body">' +
        '<h3>' + esc(r.title) + '</h3>' +
        '<span class="addr">' + esc(r.place) + '</span>' +
        '<p>' + esc(short(r.subtitle, 160)) + '</p>' +
        '<div class="rec-card-foot"><span class="rec-card-code">' + esc(codeShort(r)) + '</span>' + badge(r.status) + '</div>' +
      '</div>' +
    '</a>';
  }

  function renderBuildings() {
    var buildings = D.records.filter(function (r) { return r.kind === 'building'; })
      .sort(function (a, b) { return yearValue(a) - yearValue(b) || a.delo - b.delo; });
    galleryCache = buildings.filter(function (r) { return r.photo; }).map(function (r) {
      return { src: imgUrl(r.photo, false), small: imgUrl(r.photo, true), caption: r.photoCaption || r.title, year: dateText(r), title: r.title, url: recUrl(r) };
    });

    app.innerHTML = pageHead({
      kicker: 'Фонд Ф.3 · Корпуса',
      title: 'Корпуса и площадки',
      lead: 'Корпус «А» 1969 года, главный корпус «Б» 1974-го, общежитие и учебные площадки на «Алтае» и «Полиэксе». История зданий — это история роста института.',
      meta: '<span class="badge badge--plain">' + buildings.length + ' ' + pluralWord(buildings.length, ['объект', 'объекта', 'объектов']) + '</span>' +
        '<span class="badge badge--plain">1959–2026</span>'
    }) +
      '<section class="section section--tight"><div class="wrap">' +
        '<div class="grid grid--2">' + buildings.map(buildingCard).join('') + '</div>' +
      '</div></section>' +
      '<section class="section section--paper"><div class="wrap">' +
        sectionHead({ kicker: 'Фотоархив', title: 'Как это выглядело', lead: 'Снимки корпусов из фонда: нажмите, чтобы рассмотреть.' }) +
        '<div class="gallery">' + galleryFigures(galleryCache, galleryCache.length) + '</div>' +
      '</div></section>';
  }

  /* ============================================================
     Традиции и жизнь
     ============================================================ */
  function renderLife() {
    var traditions = D.records.filter(function (r) { return r.kind === 'tradition'; });
    galleryCache = traditions.filter(function (r) { return r.photo; }).map(function (r) {
      return { src: imgUrl(r.photo, false), small: imgUrl(r.photo, true), caption: r.photoCaption || r.title, year: dateText(r), title: r.title, url: recUrl(r) };
    });
    var verified = traditions.filter(function (r) { return r.status === 'verified'; }).length;

    app.innerHTML = pageHead({
      kicker: 'Фонд Ф.4 · Традиции и жизнь',
      title: 'Традиции и студенческая жизнь',
      lead: 'Посвящение, 1 сентября, турслёты, капустники, День Победы и вручение дипломов. Фотоархив по годам — с подписями и указанием источника.',
      meta: '<span class="badge badge--plain">' + traditions.length + ' ' + pluralWord(traditions.length, ['материал', 'материала', 'материалов']) + '</span>' +
        '<span class="badge badge--plain">проверено: ' + verified + '</span>'
    }) +
      '<section class="section section--tight"><div class="wrap">' +
        '<div class="grid grid--3">' + traditions.map(recCard).join('') + '</div>' +
      '</div></section>' +
      '<section class="section section--paper"><div class="wrap">' +
        sectionHead({ kicker: 'Фотоархив', title: 'Праздники и повседневность', lead: 'Снимки фонда традиций: корпуса, концерты, встречи выпускников.' }) +
        '<div class="gallery">' + galleryFigures(galleryCache, galleryCache.length) + '</div>' +
      '</div></section>';
  }

  /* ============================================================
     Каталог
     ============================================================ */
  function archiveRow(r) {
    return '<a class="rec-row" href="' + recUrl(r) + '">' +
      '<span class="r-code">' + esc(codeShort(r)) + '</span>' +
      '<div class="r-text">' +
        '<div class="r-title">' + esc(r.title) + '</div>' +
        '<div class="r-sub">' + esc(short(r.subtitle, 96)) + '</div>' +
      '</div>' +
      '<span class="r-year">' + esc(dateText(r)) + '</span>' +
      '<span class="r-status">' + badge(r.status) + '</span>' +
    '</a>';
  }

  function matchesQuery(r, q) {
    if (!q) return true;
    var hay = [r.title, r.subtitle, r.place, r.sourceLabel, r.dateLabel, String(r.year || ''), (r.tags || []).join(' '), (r.body || []).join(' ')].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }

  function renderArchive(query) {
    var state = {
      q: (query && query.q ? String(query.q) : ''),
      fund: (query && query.fund ? String(query.fund) : 'all'),
      status: (query && query.status ? String(query.status) : 'all'),
      sort: (query && query.sort ? String(query.sort) : 'year-desc')
    };
    var total = D.records.length;

    var fundChips = '<button class="chip" type="button" data-fund="all" aria-pressed="' + (state.fund === 'all') + '">Все фонды <span class="count">' + total + '</span></button>' +
      D.funds.map(function (f) {
        var n = D.records.filter(function (r) { return r.fund === f.id; }).length;
        return '<button class="chip" type="button" data-fund="' + esc(f.id) + '" aria-pressed="' + (state.fund === f.id) + '">' + esc(f.code + ' ' + f.title) + ' <span class="count">' + n + '</span></button>';
      }).join('');

    var statusOptions = '<option value="all">Все статусы</option>' + Object.keys(D.statuses).map(function (k) {
      return '<option value="' + esc(k) + '"' + (state.status === k ? ' selected' : '') + '>' + esc(D.statuses[k].label) + '</option>';
    }).join('');

    app.innerHTML = pageHead({
      kicker: 'Каталог · ' + total + ' ' + pluralWord(total, ['единица', 'единицы', 'единиц']) + ' хранения',
      title: 'Каталог материалов',
      lead: 'Поиск по названию, году, персоне, месту и тегу; фильтры по фонду и статусу проверки. Шифр показывает фонд, опись и дело.',
      meta: '<span class="badge badge--plain">фондов: ' + D.funds.length + '</span><span class="badge badge--plain">1959–2026</span>'
    }) +
      '<section class="section section--tight"><div class="wrap">' +
        '<div class="catalog-bar">' +
          '<div class="catalog-row">' +
            '<label class="search-inline" for="catSearch">' +
              '<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12.8 12.8 17 17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
              '<input id="catSearch" type="search" placeholder="Год, фамилия, корпус, традиция…" value="' + esc(state.q) + '" autocomplete="off">' +
            '</label>' +
            '<select id="catStatus" aria-label="Статус проверки">' + statusOptions + '</select>' +
            '<select id="catSort" aria-label="Сортировка">' +
              '<option value="year-desc"' + (state.sort === 'year-desc' ? ' selected' : '') + '>Сначала новые</option>' +
              '<option value="year-asc"' + (state.sort === 'year-asc' ? ' selected' : '') + '>Сначала ранние</option>' +
              '<option value="fund"' + (state.sort === 'fund' ? ' selected' : '') + '>По фондам</option>' +
            '</select>' +
          '</div>' +
          '<div class="catalog-filters">' +
            '<div class="chips" id="catFunds">' + fundChips + '</div>' +
            '<span class="catalog-count" id="catCount"></span>' +
          '</div>' +
        '</div>' +
        '<div class="rec-list" id="catList"></div>' +
      '</div></section>';

    var list = document.getElementById('catList');
    var count = document.getElementById('catCount');
    var search = document.getElementById('catSearch');
    var statusSel = document.getElementById('catStatus');
    var sortSel = document.getElementById('catSort');
    var fundHost = document.getElementById('catFunds');

    function apply() {
      var q = state.q.trim().toLowerCase();
      var rows = D.records.filter(function (r) {
        if (state.fund !== 'all' && r.fund !== state.fund) return false;
        if (state.status !== 'all' && r.status !== state.status) return false;
        return matchesQuery(r, q);
      }).sort(function (a, b) {
        if (state.sort === 'year-asc') return yearValue(a) - yearValue(b) || a.delo - b.delo;
        if (state.sort === 'fund') return a.fund.localeCompare(b.fund) || yearValue(a) - yearValue(b);
        return yearValue(b) - yearValue(a) || b.delo - a.delo;
      });

      list.innerHTML = rows.length ? rows.map(archiveRow).join('') :
        '<div class="empty"><h3>Ничего не найдено</h3><p>Попробуйте год, фамилию или тег — или сбросьте фильтры.</p>' +
        '<button class="btn btn-accent" type="button" id="resetFilters">Сбросить фильтры</button></div>';

      count.textContent = 'Показано ' + rows.length + ' из ' + total;
      var reset = document.getElementById('resetFilters');
      if (reset) reset.addEventListener('click', function () {
        state = { q: '', fund: 'all', status: 'all', sort: 'year-desc' };
        search.value = '';
        statusSel.value = 'all';
        sortSel.value = 'year-desc';
        var chips = fundHost.querySelectorAll('.chip');
        for (var i = 0; i < chips.length; i++) chips[i].setAttribute('aria-pressed', chips[i].getAttribute('data-fund') === 'all' ? 'true' : 'false');
        apply();
      });
    }

    search.addEventListener('input', function () { state.q = search.value; apply(); });
    statusSel.addEventListener('change', function () { state.status = statusSel.value; apply(); });
    sortSel.addEventListener('change', function () { state.sort = sortSel.value; apply(); });
    fundHost.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      state.fund = chip.getAttribute('data-fund');
      var chips = fundHost.querySelectorAll('.chip');
      for (var i = 0; i < chips.length; i++) chips[i].setAttribute('aria-pressed', chips[i] === chip ? 'true' : 'false');
      apply();
    });

    apply();
    if (state.q) {
      search.focus();
      search.setSelectionRange(search.value.length, search.value.length);
    }
  }

  /* ============================================================
     Карточка материала
     ============================================================ */
  function renderRecord(rec) {
    var fund = fundOf(rec);
    var related = (rec.related || []).map(function (id) { return byId[id]; }).filter(Boolean);
    var facts = rec.facts || [];
    var tags = rec.tags || [];
    var photo = rec.photo ? imgUrl(rec.photo, false) : '';

    var crumbs = '<div class="wrap"><nav class="crumbs" aria-label="Хлебные крошки">' +
      '<a href="#/">Главная</a><span>/</span>' +
      '<a href="#' + esc(fund.route) + '">' + esc(fund.code + ' ' + fund.title) + '</a><span>/</span>' +
      '<span>' + esc(rec.title) + '</span>' +
    '</nav></div>';

    var metaRows = '<div><dt>Шифр</dt><dd>' + esc(fund.code + ' · Оп. ' + rec.op + ' · Д. ' + rec.delo) + '</dd></div>' +
      '<div><dt>Фонд</dt><dd><a href="#' + esc(fund.route) + '">' + esc(fund.title) + '</a></dd></div>' +
      '<div><dt>Датировка</dt><dd class="serif">' + esc(rec.dateLabel || rec.year) + '</dd></div>' +
      '<div><dt>Место</dt><dd>' + esc(rec.place) + '</dd></div>' +
      '<div><dt>Статус</dt><dd>' + badge(rec.status) + '</dd></div>' +
      '<div><dt>Добавлено</dt><dd>' + esc(rec.added) + '</dd></div>';

    var body = (rec.body && rec.body.length ? rec.body : ['Материал ещё не описан.']).map(function (p) {
      return '<p>' + esc(p) + '</p>';
    }).join('');

    app.innerHTML = pageHead({
      kicker: fund.code + ' · ' + (KIND_LABEL[rec.kind] || 'Материал'),
      title: rec.title,
      lead: rec.subtitle,
      meta: badge(rec.status) +
        '<span class="badge badge--plain">' + esc(rec.dateLabel || rec.year) + '</span>' +
        '<span class="badge badge--plain">' + esc(short(rec.place, 44)) + '</span>'
    }) + crumbs +
      '<div class="wrap rec-page"><div class="rec-grid">' +
        '<article>' +
          (photo ? '<figure class="rec-figure" data-photo="' + esc(photo) + '" data-caption="' + esc((rec.photoCaption || rec.title) + ' · ' + (rec.dateLabel || rec.year)) + '" title="Открыть фотографию"><div class="frame">' +
            '<img src="' + esc(photo) + '" alt="' + esc(rec.photoCaption || rec.title) + '">' +
            '</div><figcaption>' + esc(rec.photoCaption || rec.title) + '</figcaption></figure>' : '') +
          '<div class="rec-body">' + body + '</div>' +
          (facts.length ? '<section class="facts"><h2>Кратко</h2><dl>' + facts.map(function (f) {
            return '<div class="fact"><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
          }).join('') + '</dl></section>' : '') +
          '<div class="source-note"><b>Источник</b>' +
            (rec.sourceUrl ? '<a href="' + esc(rec.sourceUrl) + '" target="_blank" rel="noopener">' + esc(rec.sourceLabel || rec.sourceUrl) + '</a>' : esc(rec.sourceLabel || 'Источник уточняется')) +
          '</div>' +
          (tags.length ? '<div class="rec-tags">' + tags.map(function (t) {
            return '<a href="#/archive?q=' + encodeURIComponent(t) + '">#' + esc(t) + '</a>';
          }).join('') + '</div>' : '') +
        '</article>' +
        '<aside class="rec-side">' +
          '<div class="card-panel"><h2>Карточка хранения <span class="mono-label">' + esc(fund.code) + '</span></h2>' +
            '<dl class="meta-dl">' + metaRows + '</dl></div>' +
          '<div class="card-panel"><h3>Действия</h3><div class="panel-actions">' +
            '<button class="btn btn-ghost btn-sm" type="button" id="printRec">Печать карточки</button>' +
            '<button class="btn btn-ghost btn-sm" type="button" id="copyRec">Скопировать ссылку</button>' +
            '<button class="btn btn-ghost btn-sm" type="button" id="shareRec">Поделиться</button>' +
            '<a class="btn btn-accent btn-sm" href="#/contribute">Уточнить материал</a>' +
          '</div></div>' +
          (related.length ? '<div class="card-panel"><h3>Связанные материалы</h3><div class="related-list">' + related.map(function (r) {
            return '<a href="' + recUrl(r) + '"><span class="code">' + esc(codeShort(r)) + ' · ' + esc(dateText(r)) + '</span>' + esc(r.title) + '</a>';
          }).join('') + '</div></div>' : '') +
        '</aside>' +
      '</div></div>';

    var printBtn = document.getElementById('printRec');
    if (printBtn) printBtn.addEventListener('click', function () { window.print(); });
    var copyBtn = document.getElementById('copyRec');
    if (copyBtn) copyBtn.addEventListener('click', function () { copyLink(copyBtn); });
    var shareBtn = document.getElementById('shareRec');
    if (shareBtn) shareBtn.addEventListener('click', function () {
      if (navigator.share) {
        navigator.share({ title: rec.title, text: rec.subtitle, url: location.href }).catch(function () {});
      } else {
        copyLink(shareBtn);
      }
    });
  }

  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  function copyLink(btn) {
    function done(ok) {
      var old = btn.textContent;
      btn.textContent = ok ? 'Ссылка скопирована' : 'Не удалось скопировать';
      setTimeout(function () { btn.textContent = old; }, 1800);
    }
    copyText(location.href, done);
  }
  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    done(ok);
  }

  /* ============================================================
     О проекте
     ============================================================ */
  function renderAbout() {
    var verifyLevels = [
      { lvl: 'Уровень 01', title: 'Сверка с архивом', text: 'Каждый материал сверяется с музейным архивом БТИ и документами института: даты, названия, подписи на фотографиях.' },
      { lvl: 'Уровень 02', title: 'Подтверждение', text: 'Перед публикацией материал подтверждают администрация и музей — это заложено в критерий «100% подтверждения».' },
      { lvl: 'Уровень 03', title: 'Открытый источник', text: 'У каждой карточки указан источник и дата поступления. Читатель сам видит, откуда взялся факт, и может предложить уточнение.' }
    ];

    app.innerHTML = pageHead({
      kicker: 'О проекте · 2026',
      title: 'Цифровая память института',
      lead: 'Цифровой архив истории Бийского технологического института (филиала АлтГТУ им. И. И. Ползунова): хроника 1959–2026, люди, корпуса, традиции. Каждый материал — с датой и источником.',
      meta: '<span class="badge badge--plain">' + D.records.length + ' ' + pluralWord(D.records.length, ['единица', 'единицы', 'единиц']) + ' хранения</span>' +
        '<span class="badge badge--plain">' + D.funds.length + ' фонда</span>' +
        '<span class="badge badge--plain">прототип</span>'
    }) +
      '<section class="section section--tight"><div class="wrap">' +
        sectionHead({ kicker: 'Задача', title: 'Четыре проблемы, из которых вырос проект', lead: 'История вуза существует, но разрознена и уязвима. Архив собирает её в одном месте и делает проверяемой.' }) +
        '<div class="about-grid">' + D.problems.map(function (p, i) {
          return '<article class="problem-card"><span class="num">' + String(i + 1).padStart(2, '0') + '</span><h3>' + esc(p.t) + '</h3><p>' + esc(p.d) + '</p></article>';
        }).join('') + '</div>' +
      '</div></section>' +

      '<section class="section section--tight"><div class="wrap">' +
        '<div class="goal-band">' +
          '<div><p class="kicker kicker--light">Цель</p><h2>Собрать историю института в одном месте</h2>' +
          '<p>Чтобы к 70-летию Бийского факультета в 2029 году архив был не пустым сайтом, а наполненной базой с сотней материалов и готовой хроникой. <a href="#/contribute">Передайте материал →</a></p></div>' +
          '<div class="audience-tags">' + D.audience.map(function (a) { return '<span>' + esc(a) + '</span>'; }).join('') + '</div>' +
        '</div>' +
      '</div></section>' +

      '<section class="section section--tight"><div class="wrap">' +
        sectionHead({ kicker: 'Институт сегодня', title: 'Два факультета, десять кафедр, пять корпусов', lead: 'БТИ — единственный технологический институт Бийска: готовит инженеров для химической, пищевой и оборонной промышленности края. С 2005 года Бийск — наукоград РФ.' }) +
        '<div class="numbers">' +
          '<div><b>2</b><span>факультета: инженерный специальный и технологический</span></div>' +
          '<div><b>10</b><span>кафедр — от химии и биотехнологии до экономики</span></div>' +
          '<div><b>5</b><span>учебных корпусов, включая режимный на ФНПЦ «Алтай»</span></div>' +
        '</div>' +
        '<div class="roles">' + D.faculties.map(function (f) {
          return '<article class="role-card"><span class="mono-label">' + esc(f.code) + '</span><h3>' + esc(f.title) + '</h3><ul>' + f.points.map(function (p) {
            return '<li>' + esc(p) + '</li>';
          }).join('') + '</ul></article>';
        }).join('') + '</div>' +
      '</div></section>' +

      '<section class="section section--tight"><div class="wrap">' +
        sectionHead({ kicker: 'Наука', title: 'Аспирантура, диссертационный совет, лаборатории', lead: 'Студенты работают в лабораториях и на конференциях с первого курса.' }) +
        '<div class="verify-levels">' + D.science.map(function (s) {
          return '<article class="level"><span class="lvl">Наука</span><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p></article>';
        }).join('') + '</div>' +
      '</div></section>' +

      '<section class="section section--tight"><div class="wrap">' +
        sectionHead({ kicker: 'Результат', title: 'Что должно получиться', lead: 'Показатели первого этапа проекта.' }) +
        '<div class="numbers">' + D.results.map(function (r) {
          return '<div><b>' + esc(r.n) + '</b><span>' + esc(r.t) + '</span></div>';
        }).join('') + '</div>' +
      '</div></section>' +

      '<section class="section section--tight"><div class="wrap">' +
        sectionHead({ kicker: 'План', title: 'Как проект идёт', lead: 'Четыре шага: от сбора материалов до постоянного пополнения.' }) +
        '<div class="steps">' + D.stages.map(function (s) {
          return '<article class="step"><span class="time">' + esc(s.time) + '</span><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p></article>';
        }).join('') + '</div>' +
      '</div></section>' +

      '<section class="section section--tight"><div class="wrap">' +
        sectionHead({ kicker: 'Команда', title: 'Кто и что делает', lead: 'Роли распределены так, чтобы проект жил силами студентов и не зависел от одного человека.' }) +
        '<div class="roles">' + D.roles.map(function (r) {
          return '<article class="role-card"><h3>' + esc(r.title) + '</h3><ul>' + r.points.map(function (p) {
            return '<li>' + esc(p) + '</li>';
          }).join('') + '</ul></article>';
        }).join('') + '</div>' +
      '</div></section>' +

      '<section class="section section--paper" id="verification"><div class="wrap">' +
        sectionHead({ kicker: 'Достоверность', title: 'Как мы проверяем факты', lead: 'Три уровня проверки — и обязательная подпись с источником у каждого материала.' }) +
        '<div class="verify-levels">' + verifyLevels.map(function (v) {
          return '<article class="level"><span class="lvl">' + esc(v.lvl) + '</span><h3>' + esc(v.title) + '</h3><p>' + esc(v.text) + '</p></article>';
        }).join('') + '</div>' +
      '</div></section>' +

      '<section class="section" id="faq"><div class="wrap">' +
        sectionHead({ kicker: 'Вопросы', title: 'Вопросы и ответы', lead: 'Коротко о том, чем архив отличается от сайта института и Википедии.' }) +
        '<div class="faq">' + D.faq.map(function (f, i) {
          return '<details' + (i === 0 ? ' open' : '') + '><summary>' + esc(f.q) + '</summary><p>' + esc(f.a) + '</p></details>';
        }).join('') + '</div>' +
        '<div class="goal-band goal-band--cta"><div><h2>У вас есть фотография или воспоминание?</h2>' +
        '<p>Пришлите материал — мы проверим и опубликуем с указанием источника.</p></div>' +
        '<div class="audience-tags"><a class="btn btn-accent" href="#/contribute">Передать материал</a></div></div>' +
      '</div></section>';
  }

  /* ============================================================
     Передать материал
     ============================================================ */
  var STORE_KEY = 'bti-archive-contrib-v1';
  var FORM_ENDPOINT = 'https://formsubmit.co/ajax/tolmacevmaksim323@gmail.com';
  var memSubs = [];

  function loadSubs() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { /* приватный режим или file:// — работаем в памяти */ }
    return memSubs.slice();
  }
  function saveSubs(list) {
    memSubs = list;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* см. выше */ }
  }
  function mineList(list) {
    if (!list.length) return '';
    return '<div class="mine-list">' + list.slice(-5).reverse().map(function (s) {
      return '<div class="mine-item">' + esc(s.ticket) + ' · ' + esc(s.date) + ' · ' + esc(s.title) +
        ' <span class="mono-label">' + esc(s.fundLabel) + '</span></div>';
    }).join('') + '</div>';
  }

  /* Текст заявки: уходит письмом в институт, копируется или скачивается. */
  function submissionText(entry) {
    return [
      'Заявка ' + entry.ticket,
      '',
      'Имя: ' + entry.name,
      'Контакт: ' + entry.contact,
      'Фонд: ' + entry.fundLabel,
      'Год: ' + (entry.year || 'не указан'),
      'Название: ' + entry.title,
      'Ссылка или источник: ' + (entry.source || 'не указан'),
      '',
      entry.story,
      '',
      'Отправлено с сайта «Цифровая память института»: ' + location.href
    ].join('\r\n');
  }
  function mailtoHref(entry) {
    var email = D.site.email || 'tolmacevmaksim323@gmail.com';
    return 'mailto:' + encodeURIComponent(email) +
      '?subject=' + encodeURIComponent('Материал для архива БТИ: ' + entry.title) +
      '&body=' + encodeURIComponent(submissionText(entry));
  }
  function githubIssueHref(entry) {
    return 'https://github.com/maksonshik/bti-archive/issues/new' +
      '?title=' + encodeURIComponent('Материал для архива: ' + entry.title) +
      '&body=' + encodeURIComponent(submissionText(entry));
  }
  function downloadText(text, filename) {
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function field(opts) {
    return '<div class="field' + (opts.full ? ' field--full' : '') + '">' +
      '<label for="' + opts.id + '">' + esc(opts.label) + (opts.req ? ' <span class="req" aria-hidden="true">*</span>' : '') + '</label>' +
      opts.control +
      (opts.hint ? '<span class="hint">' + esc(opts.hint) + '</span>' : '') +
      '<p class="error" data-error="' + opts.name + '"></p>' +
    '</div>';
  }

  function renderContribute() {
    var subs = loadSubs();
    var fundOptions = '<option value="">Не знаю / уточните на сверке</option>' + D.funds.map(function (f) {
      return '<option value="' + esc(f.id) + '">' + esc(f.code + ' · ' + f.title) + '</option>';
    }).join('');

    app.innerHTML = pageHead({
      kicker: 'Передать материал',
      title: 'Пополнить архив',
      lead: 'Фотография, воспоминание, документ или уточнение к карточке. Заполните форму и отправьте — заявка и файлы придут на почту проекта.',
      meta: '<span class="badge badge--plain">отправка с сайта</span><span class="badge badge--plain">проверка 2–3 дня</span>'
    }) +
      '<section class="section section--tight"><div class="wrap">' +
        '<div class="form-layout">' +
          '<div id="formHost">' +
            '<form class="form-card" id="contributeForm" novalidate>' +
              '<h2>Что вы передаёте</h2>' +
              '<div class="form-grid">' +
                field({ id: 'f-name', name: 'name', label: 'Ваше имя', req: true, control: '<input id="f-name" type="text" name="name" autocomplete="name" placeholder="Как к вам обращаться">' }) +
                field({ id: 'f-contact', name: 'contact', label: 'E-mail или телефон', req: true, control: '<input id="f-contact" type="text" name="contact" autocomplete="email" placeholder="Для связи и сверки" spellcheck="false">' }) +
                field({ id: 'f-fund', name: 'fund', label: 'Предполагаемый фонд', control: '<select id="f-fund" name="fund">' + fundOptions + '</select>' }) +
                field({ id: 'f-year', name: 'year', label: 'Год события или снимка', control: '<input id="f-year" type="number" name="year" min="1959" max="2029" inputmode="numeric" placeholder="1974">' }) +
                field({ id: 'f-title', name: 'title', label: 'Название материала', req: true, full: true, control: '<input id="f-title" type="text" name="title" placeholder="Например: «Турслёт 1980-х, команда ФТФ»">' }) +
                field({ id: 'f-story', name: 'story', label: 'Что вы передаёте', req: true, full: true, hint: 'Опишите событие, людей на фото, дату и место — так материал быстрее пройдёт сверку.', control: '<textarea id="f-story" name="story" placeholder="Воспоминание, описание фотографии или документа…"></textarea>' }) +
                field({ id: 'f-source', name: 'source', label: 'Ссылка на файл или источник', full: true, hint: 'Облако, фотоальбом, сообщение в соцсети или адрес страницы.', control: '<input id="f-source" type="text" name="source" placeholder="https://…" spellcheck="false">' }) +
                '<div class="field field--full">' +
                  '<label for="f-files">Файлы: фотографии, сканы, документы</label>' +
                  '<label class="dropzone" id="dropZone" for="f-files">' +
                    '<input id="f-files" type="file" name="attachment" multiple accept="image/*,.pdf,.doc,.docx,.zip,.txt" hidden>' +
                    '<span class="dz-icon" aria-hidden="true">＋</span>' +
                    '<span class="dz-text"><b>Перетащите файлы сюда</b> или нажмите, чтобы выбрать</span>' +
                    '<span class="hint">До 5 файлов, суммарно не больше 10 МБ.</span>' +
                  '</label>' +
                  '<div class="file-list" id="fileList"></div>' +
                  '<p class="error" data-error="files"></p>' +
                '</div>' +
                '<div class="field field--full">' +
                  '<label class="check"><input type="checkbox" id="f-consent" name="consent"> <span>Согласен на публикацию материала с указанием моего имени как источника</span></label>' +
                  '<p class="error" data-error="consent"></p>' +
                '</div>' +
              '</div>' +
              '<div class="form-foot">' +
                '<button class="btn btn-accent" type="submit">Отправить заявку</button>' +
                '<span class="note">До 5 файлов, суммарно 10 МБ. Первая отправка потребует подтверждения формы по письму.</span>' +
              '</div>' +
            '</form>' +
          '</div>' +
          '<aside class="rec-side">' +
            '<div class="card-panel"><h3>Что мы принимаем</h3><ul>' +
              '<li>Фотографии: корпуса, группы, праздники, встречи выпускников.</li>' +
              '<li>Воспоминания о преподавателях, кафедрах, событиях.</li>' +
              '<li>Документы: зачётки, стенгазеты, программки, дипломы.</li>' +
              '<li>Уточнения: даты, фамилии, подписи к уже опубликованным снимкам.</li>' +
            '</ul></div>' +
            '<div class="card-panel"><h3>Как проходит проверка</h3><ol>' +
              '<li>1. Сверяем с музейным архивом и сайтом института.</li>' +
              '<li>2. Подтверждаем у администрации и музея.</li>' +
              '<li>3. Публикуем с подписью и указанием источника.</li>' +
            '</ol></div>' +
            '<div class="card-panel"><h3>Связаться напрямую</h3>' +
              '<p><a href="mailto:tolmacevmaksim323@gmail.com">tolmacevmaksim323@gmail.com</a><br>' + esc(D.site.address) + '</p>' +
            '</div>' +
            (subs.length ? '<div class="card-panel"><h3>Ваши заявки <span class="mono-label">' + subs.length + '</span></h3>' + mineList(subs) + '</div>' : '') +
          '</aside>' +
        '</div>' +
      '</div></section>';

    bindContributeForm();
  }

  function bindContributeForm() {
    var form = document.getElementById('contributeForm');
    if (!form) return;
    var host = document.getElementById('formHost');

    var fields = {
      name: { el: document.getElementById('f-name'), error: 'Представьтесь, пожалуйста: по имени мы подпишем источник.' },
      contact: { el: document.getElementById('f-contact'), error: 'Нужен e-mail или телефон, чтобы согласовать детали.' },
      title: { el: document.getElementById('f-title'), error: 'Коротко назовите материал — по этому названию его найдёт поиск.' },
      story: { el: document.getElementById('f-story'), error: 'Опишите материал: хотя бы два предложения о событии, людях и дате.' },
      consent: { el: document.getElementById('f-consent'), error: 'Нужно согласие на публикацию с указанием имени.' }
    };

    function setError(name, message) {
      var box = form.querySelector('[data-error="' + name + '"]');
      if (box) box.textContent = message || '';
      var el = fields[name] && fields[name].el;
      if (el) {
        if (message) el.setAttribute('aria-invalid', 'true');
        else el.removeAttribute('aria-invalid');
      }
    }

    Object.keys(fields).forEach(function (name) {
      var el = fields[name].el;
      if (!el) return;
      var evt = el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evt, function () { setError(name, ''); });
    });

    /* --- файлы --- */
    var fileInput = document.getElementById('f-files');
    var dropZone = document.getElementById('dropZone');
    var filesHost = document.getElementById('fileList');
    var selected = [];
    var MAX_FILES = 5;
    var MAX_BYTES = 10 * 1024 * 1024;

    function humanSize(bytes) {
      return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' МБ' : Math.max(1, Math.round(bytes / 1024)) + ' КБ';
    }
    function renderFiles() {
      if (!filesHost) return;
      filesHost.innerHTML = selected.map(function (f, i) {
        return '<div class="file-item"><span class="file-name">' + esc(f.name) + '</span>' +
          '<span class="file-size">' + humanSize(f.size) + '</span>' +
          '<button class="file-remove" type="button" data-index="' + i + '" aria-label="Убрать файл">×</button></div>';
      }).join('');
    }
    function addFiles(list) {
      var error = '';
      Array.prototype.forEach.call(list || [], function (f) {
        if (selected.length >= MAX_FILES) { error = 'Не больше ' + MAX_FILES + ' файлов.'; return; }
        var total = selected.reduce(function (n, x) { return n + x.size; }, 0);
        if (total + f.size > MAX_BYTES) { error = 'Больше 10 МБ — приложите ссылку на облако в поле выше.'; return; }
        selected.push(f);
      });
      renderFiles();
      setError('files', error);
    }
    if (fileInput) fileInput.addEventListener('change', function () { addFiles(fileInput.files); fileInput.value = ''; });
    if (dropZone) {
      ['dragenter', 'dragover'].forEach(function (evt) {
        dropZone.addEventListener(evt, function (e) { e.preventDefault(); dropZone.classList.add('is-drag'); });
      });
      ['dragleave', 'drop'].forEach(function (evt) {
        dropZone.addEventListener(evt, function (e) { e.preventDefault(); dropZone.classList.remove('is-drag'); });
      });
      dropZone.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
      });
    }
    if (filesHost) filesHost.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-index]');
      if (!btn) return;
      selected.splice(Number(btn.getAttribute('data-index')), 1);
      renderFiles();
      setError('files', '');
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = fields.name.el.value.trim();
      var contact = fields.contact.el.value.trim();
      var title = fields.title.el.value.trim();
      var story = fields.story.el.value.trim();
      var consent = fields.consent.el.checked;

      var first = null;
      function fail(key, message) {
        setError(key, message);
        if (!first) first = fields[key].el;
      }
      if (name.length < 2) fail('name', fields.name.error);
      if (contact.length < 5) fail('contact', fields.contact.error);
      if (title.length < 4) fail('title', fields.title.error);
      if (story.length < 20) fail('story', fields.story.error);
      if (!consent) fail('consent', fields.consent.error);
      if (first) { first.focus(); return; }

      var subs = loadSubs();
      var ticket = 'БТИ-' + D.site.year + '-' + String(subs.length + 1).padStart(4, '0');
      var fundId = document.getElementById('f-fund').value;
      var files = selected.slice();
      var entry = {
        ticket: ticket,
        date: new Date().toLocaleDateString('ru-RU'),
        name: name,
        contact: contact,
        title: title,
        story: story,
        fundId: fundId,
        fundLabel: fundId && funds[fundId] ? funds[fundId].code : 'фонд не выбран',
        year: document.getElementById('f-year').value || '',
        source: document.getElementById('f-source').value || '',
        files: files.map(function (f) { return f.name; })
      };
      subs.push(entry);
      saveSubs(subs);

      var sideMine = document.querySelector('.rec-side .card-panel:last-child');
      if (sideMine && sideMine.textContent.indexOf('Ваши заявки') >= 0) sideMine.outerHTML = '<div class="card-panel"><h3>Ваши заявки <span class="mono-label">' + subs.length + '</span></h3>' + mineList(subs) + '</div>';

      function bindResult() {
        var copyBtn = document.getElementById('copyMail');
        if (copyBtn) copyBtn.addEventListener('click', function () {
          copyText(submissionText(entry), function (ok) {
            copyBtn.textContent = ok ? 'Текст скопирован' : 'Не удалось скопировать';
            setTimeout(function () { copyBtn.textContent = 'Скопировать текст'; }, 1800);
          });
        });
        var downloadBtn = document.getElementById('downloadMail');
        if (downloadBtn) downloadBtn.addEventListener('click', function () {
          downloadText(submissionText(entry), 'zayavka-' + entry.ticket + '.txt');
        });
        var again = document.getElementById('againBtn');
        if (again) again.addEventListener('click', function () { renderContribute(); });
      }
      function showResult(heading, text, extra) {
        host.innerHTML = '<div class="form-card"><div class="form-success" role="status">' +
          '<h2>' + esc(heading) + '</h2>' +
          '<p>' + text + '</p>' +
          '<span class="ticket">' + esc(entry.ticket) + '</span>' +
          (extra ? '<p class="note">' + extra + '</p>' : '') +
          '<div class="form-foot">' +
            '<a class="btn btn-accent" href="' + esc(mailtoHref(entry)) + '">Написать на почту</a>' +
            '<button class="btn btn-ghost" type="button" id="copyMail">Скопировать текст</button>' +
            '<button class="btn btn-ghost" type="button" id="downloadMail">Скачать .txt</button>' +
          '</div>' +
          '<div class="form-foot">' +
            '<button class="btn btn-ghost btn-sm" type="button" id="againBtn">Передать ещё материал</button>' +
            '<a class="btn btn-ghost btn-sm" href="#/archive">Открыть каталог</a>' +
          '</div>' +
          mineList(subs) +
        '</div></div>';
        bindResult();
      }

      var filesLabel = files.length ? ' вместе с файлами (' + files.length + ' шт.)' : '';
      var canSend = typeof fetch === 'function' && typeof FormData === 'function';
      if (!canSend) {
        showResult('Заявка сохранена', 'Спасибо, ' + esc(name) + '! Копия сохранена в браузере. Отправьте текст на почту проекта.', 'Автоматическая отправка недоступна в этом браузере.');
        return;
      }

      var fd = new FormData();
      ['name', 'contact', 'fundLabel', 'year', 'title', 'story', 'source', 'ticket'].forEach(function (k) {
        fd.append(k, entry[k] || '');
      });
      fd.append('_subject', 'Материал для архива БТИ: ' + entry.title);
      fd.append('_replyto', entry.contact);
      fd.append('_template', 'table');
      fd.append('_captcha', 'false');
      files.forEach(function (f) { fd.append('attachment', f, f.name); });
      fd.append('attachment', new Blob([submissionText(entry)], { type: 'text/plain;charset=utf-8' }), 'zayavka-' + entry.ticket + '.txt');

      var submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Отправляем…'; }

      fetch(FORM_ENDPOINT, { method: 'POST', body: fd, headers: { Accept: 'application/json' } })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (data) {
          var ok = String(data.success) === 'true';
          var msg = String(data.message || '');
          if (ok) {
            showResult('Заявка отправлена', 'Спасибо, ' + esc(name) + '! Материал «' + esc(title) + '» ушёл на почту проекта' + filesLabel + '.', 'Ответим по указанному контакту. Номер заявки сохраните для переписки.');
          } else if (/activation/i.test(msg)) {
            showResult('Подтвердите форму', 'Письмо активации отправлено на ' + esc(D.site.email) + '. Нажмите в нём ссылку и отправьте заявку ещё раз — текст и файлы снова выбирать не нужно.', 'Это одноразовая проверка адреса: дальше форма работает без подтверждений.');
          } else {
            showResult('Заявка сохранена', 'Автоматическая отправка не удалась, но текст сохранён. Отправьте его на почту проекта.', msg ? 'Ответ сервера: ' + esc(msg.slice(0, 160)) : '');
          }
        })
        .catch(function () {
          showResult('Заявка сохранена', 'Сеть недоступна — отправьте заявку на почту проекта.', 'Кнопки ниже помогут скопировать текст или отправить письмо.');
        });
    });
  }

  /* ============================================================
     Поиск, просмотр фотографий, шапка
     ============================================================ */
  var headerEl = document.getElementById('siteHead');
  var burgerEl = document.getElementById('burger');
  var navEl = document.getElementById('nav');

  function lockScroll(on) {
    document.body.style.overflow = on ? 'hidden' : '';
  }
  function closeMobileNav() {
    if (!headerEl) return;
    headerEl.classList.remove('is-open');
    if (burgerEl) burgerEl.setAttribute('aria-expanded', 'false');
  }
  function toggleMobileNav() {
    if (!headerEl) return;
    var open = headerEl.classList.toggle('is-open');
    if (burgerEl) burgerEl.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  var SEARCH = {
    overlay: document.getElementById('searchOverlay'),
    input: document.getElementById('searchInput'),
    hints: document.getElementById('searchHints'),
    results: document.getElementById('searchResults'),
    items: [],
    active: 0,
    popular: ['Сакович', '1969', 'корпус', 'традиции', 'выпускники', '2026']
  };

  function openSearch() {
    if (!SEARCH.overlay) return;
    SEARCH.overlay.hidden = false;
    lockScroll(true);
    SEARCH.input.value = '';
    renderSearchHints();
    renderSearchResults('');
    SEARCH.input.focus();
  }
  function closeSearch() {
    if (!SEARCH.overlay) return;
    SEARCH.overlay.hidden = true;
    lockScroll(false);
  }
  function renderSearchHints() {
    SEARCH.hints.innerHTML = '<span class="mono-label">Популярные запросы</span>' +
      SEARCH.popular.map(function (q) {
        return '<button class="chip" type="button" data-q="' + esc(q) + '">' + esc(q) + '</button>';
      }).join('');
  }
  function renderSearchResults(query) {
    var q = query.trim().toLowerCase();
    SEARCH.results.innerHTML = '';
    if (!q) { SEARCH.items = []; SEARCH.active = 0; return; }
    var items = D.records.filter(function (r) { return matchesQuery(r, q); }).slice(0, 12);
    SEARCH.items = items;
    SEARCH.active = 0;
    if (!items.length) {
      SEARCH.results.innerHTML = '<p class="sr-empty">Ничего не найдено. Попробуйте год, фамилию, корпус или тег.</p>';
      return;
    }
    SEARCH.results.innerHTML = items.map(function (r, i) {
      return '<a class="sr-item' + (i === 0 ? ' is-active' : '') + '" data-index="' + i + '" href="' + recUrl(r) + '">' +
        '<span class="sr-title">' + esc(r.title) + '</span>' +
        '<span class="sr-sub">' + esc(short(r.subtitle, 90)) + '</span>' +
        '<span class="sr-code">' + esc(codeShort(r)) + ' · ' + esc(dateText(r)) + '</span>' +
      '</a>';
    }).join('');
  }
  function moveSearchActive(delta) {
    var items = SEARCH.items;
    if (!items.length) return;
    SEARCH.active = (SEARCH.active + delta + items.length) % items.length;
    var nodes = SEARCH.results.querySelectorAll('.sr-item');
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.toggle('is-active', i === SEARCH.active);
    var current = nodes[SEARCH.active];
    if (current && current.scrollIntoView) current.scrollIntoView({ block: 'nearest' });
  }
  function openActiveSearchItem() {
    var active = SEARCH.results.querySelector('.sr-item.is-active');
    if (!active) return;
    location.hash = active.getAttribute('href').replace(/^#/, '');
  }

  var LIGHTBOX = {
    overlay: document.getElementById('lightbox'),
    img: document.getElementById('lbImage'),
    caption: document.getElementById('lbCaption'),
    items: [],
    index: 0
  };

  function openLightbox(items, index) {
    if (!items || !items.length) return;
    LIGHTBOX.items = items;
    LIGHTBOX.index = Math.max(0, Math.min(index || 0, items.length - 1));
    LIGHTBOX.overlay.hidden = false;
    lockScroll(true);
    paintLightbox();
  }
  function paintLightbox() {
    var it = LIGHTBOX.items[LIGHTBOX.index];
    if (!it) return;
    LIGHTBOX.img.src = it.src;
    LIGHTBOX.img.alt = it.caption || '';
    LIGHTBOX.caption.textContent = (it.caption || '') + (it.year ? ' · ' + it.year : '');
    var prev = LIGHTBOX.overlay.querySelector('.lb-prev');
    var next = LIGHTBOX.overlay.querySelector('.lb-next');
    var single = LIGHTBOX.items.length < 2;
    if (prev) prev.hidden = single;
    if (next) next.hidden = single;
  }
  function lightboxStep(delta) {
    var n = LIGHTBOX.items.length;
    if (n < 2) return;
    LIGHTBOX.index = (LIGHTBOX.index + delta + n) % n;
    paintLightbox();
  }
  function closeLightbox() {
    LIGHTBOX.overlay.hidden = true;
    LIGHTBOX.img.removeAttribute('src');
    lockScroll(false);
  }

  function init() {
    /* шапка */
    if (headerEl) {
      window.addEventListener('scroll', function () {
        headerEl.classList.toggle('is-scrolled', window.scrollY > 6);
      }, { passive: true });
    }
    if (burgerEl) burgerEl.addEventListener('click', toggleMobileNav);
    if (navEl) navEl.addEventListener('click', function (e) {
      if (e.target.closest('a')) closeMobileNav();
    });

    /* галерея и фотографии карточек */
    app.addEventListener('click', function (e) {
      var fig = e.target.closest('.gallery figure');
      if (fig) {
        var idx = parseInt(fig.getAttribute('data-idx'), 10) || 0;
        openLightbox(galleryCache, idx);
        return;
      }
      var recFig = e.target.closest('.rec-figure[data-photo]');
      if (recFig) {
        openLightbox([{
          src: recFig.getAttribute('data-photo'),
          caption: recFig.getAttribute('data-caption') || '',
          year: ''
        }], 0);
      }
    });

    /* поиск */
    var searchOpenBtn = document.getElementById('searchOpen');
    if (searchOpenBtn) searchOpenBtn.addEventListener('click', openSearch);
    if (SEARCH.overlay) {
      SEARCH.overlay.addEventListener('click', function (e) {
        if (e.target.closest('[data-close="search"]')) closeSearch();
      });
      SEARCH.hints.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        SEARCH.input.value = chip.getAttribute('data-q') || '';
        renderSearchResults(SEARCH.input.value);
        SEARCH.input.focus();
      });
      SEARCH.input.addEventListener('input', function () {
        renderSearchResults(SEARCH.input.value);
        if (!SEARCH.input.value.trim()) renderSearchHints();
      });
      SEARCH.input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); moveSearchActive(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moveSearchActive(-1); }
        else if (e.key === 'Enter') { e.preventDefault(); openActiveSearchItem(); }
        else if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
      });
      SEARCH.results.addEventListener('click', function (e) {
        if (e.target.closest('.sr-item')) closeSearch();
      });
    }

    /* просмотр фотографии */
    if (LIGHTBOX.overlay) {
      LIGHTBOX.overlay.addEventListener('click', function (e) {
        if (e.target.closest('[data-close="lightbox"]')) { closeLightbox(); return; }
        if (e.target.closest('.lb-prev')) { lightboxStep(-1); return; }
        if (e.target.closest('.lb-next')) { lightboxStep(1); }
      });
    }

    /* клавиатура */
    document.addEventListener('keydown', function (e) {
      var key = e.key;
      if ((e.ctrlKey || e.metaKey) && (key === 'k' || key === 'K')) {
        e.preventDefault();
        if (SEARCH.overlay.hidden) openSearch(); else closeSearch();
        return;
      }
      if (key === 'Escape') {
        if (SEARCH.overlay && !SEARCH.overlay.hidden) { e.preventDefault(); closeSearch(); return; }
        if (LIGHTBOX.overlay && !LIGHTBOX.overlay.hidden) { e.preventDefault(); closeLightbox(); return; }
        closeMobileNav();
        return;
      }
      if (LIGHTBOX.overlay && !LIGHTBOX.overlay.hidden) {
        if (key === 'ArrowLeft') { e.preventDefault(); lightboxStep(-1); }
        if (key === 'ArrowRight') { e.preventDefault(); lightboxStep(1); }
      }
    });

    window.addEventListener('hashchange', route);
    route();
    document.documentElement.setAttribute('data-app-ready', '1');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
