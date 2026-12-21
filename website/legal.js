/* The legal pages in the visitor's language. The page is the English text; for any other language the words come from
   /legal/<code>/<page>.html and /legal/<code>/chrome.json (header and footer). The language is chosen like on the
   homepage: ?lang=xx, then the visitor's earlier choice, then the browser's languages, else English. German visitors
   read the binding German contracts (/agb, /avv) instead of the reading versions (/terms, /dpa). */
(function () {
  'use strict';
  var NAMES = [['en', 'English'], ['de', 'Deutsch'], ['fr', 'Français'], ['es', 'Español'], ['it', 'Italiano'], ['pt', 'Português'], ['nl', 'Nederlands'], ['pl', 'Polski'], ['ro', 'Română'], ['bg', 'Български'], ['cs', 'Čeština'], ['sk', 'Slovenčina'], ['hu', 'Magyar'], ['hr', 'Hrvatski'], ['sr', 'Srpski'], ['sl', 'Slovenščina'], ['sq', 'Shqip'], ['el', 'Ελληνικά'], ['lt', 'Lietuvių'], ['lv', 'Latviešu'], ['et', 'Eesti'], ['fi', 'Suomi'], ['sv', 'Svenska'], ['da', 'Dansk'], ['nb', 'Norsk'], ['tr', 'Türkçe'], ['ru', 'Русский'], ['uk', 'Українська'], ['ar', 'العربية'], ['fa', 'فارسی'], ['hi', 'हिन्दी'], ['vi', 'Tiếng Việt']];
  var has = function (c) { return NAMES.some(function (n) { return n[0] === c; }); };
  var base = function (c) { c = String(c || '').toLowerCase().split(/[-_]/)[0]; return c === 'no' || c === 'nn' ? 'nb' : c === 'bs' ? 'hr' : c; };
  var h = document.documentElement;
  var lang = 'en', pick = null;
  var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language];
  for (var i = 0; i < list.length; i++) { if (has(base(list[i]))) { lang = base(list[i]); break; } }
  try { var q = base(new URLSearchParams(location.search).get('lang')); if (has(q)) pick = q; } catch (e) { /* no query */ }
  if (!pick) { try { var s = localStorage.getItem('fratius.lang'); if (has(s)) pick = s; } catch (e) { /* private mode */ } }
  if (pick) lang = pick;
  var setDir = function (c) { h.lang = c; if (c === 'ar' || c === 'fa') h.dir = 'rtl'; else h.removeAttribute('dir'); };
  if (lang !== 'en') { setDir(lang); h.classList.add('i18n-wait'); setTimeout(function () { h.classList.remove('i18n-wait'); }, 2500); }

  var page = '', main, orig = {}, cache = {}, chromes = {};
  var BINDING = { terms: '/agb', dpa: '/avv' };

  function chromeNodes() { return [].slice.call(document.querySelectorAll('[data-c]')); }
  function setChrome(c) {
    chromeNodes().forEach(function (n) { if (c[n.dataset.c] != null) n.textContent = c[n.dataset.c]; });
    var de = h.lang === 'de';
    [].forEach.call(document.querySelectorAll('footer [data-c="terms"], footer [data-c="dpa"]'), function (a) {
      a.setAttribute('href', de ? BINDING[a.dataset.c] : '/' + a.dataset.c);
    });
  }
  function load(c) {
    if (cache[c]) return cache[c];
    var get = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r; }); };
    cache[c] = Promise.all([get('/legal/' + c + '/chrome.json').then(function (r) { return r.json(); }), page ? get('/legal/' + c + '/' + page).then(function (r) { return r.text(); }) : Promise.resolve('')]);
    cache[c].then(function (r) { chromes[c] = r[0]; }, function () { /* shown in English */ });
    return cache[c];
  }
  function showEnglish() {
    document.title = orig.title; if (orig.descNode) orig.descNode.setAttribute('content', orig.desc);
    main.innerHTML = orig.main; setChrome(orig.chrome);
  }
  function show(c) {
    if (c === 'en') { showEnglish(); return Promise.resolve(); }
    return load(c).then(function (r) {
      var t = /^<title>([\s\S]*?)<\/title>\n<meta name="description" content="([^"]*)">\n/.exec(r[1]);
      if (r[1] && !t) throw new Error('fragment');
      if (t) { document.title = t[1]; if (orig.descNode) orig.descNode.setAttribute('content', t[2]); main.innerHTML = r[1].slice(t[0].length); }
      setChrome(r[0]);
    });
  }
  function apply(c, chosen) {
    if (!has(c)) return;
    if (page && BINDING[page] && c === 'de') { try { localStorage.setItem('fratius.lang', 'de'); } catch (e) { /* ignore */ } location.replace(BINDING[page]); return; }
    lang = c; setDir(c);
    if (chosen) {
      try { localStorage.setItem('fratius.lang', c); } catch (e) { /* the choice lasts for this visit */ }
      try { var u = new URL(location.href); if (u.searchParams.has('lang')) { u.searchParams.set('lang', c); history.replaceState(null, '', u); } } catch (e) { /* ignore */ }
    }
    show(c).catch(function () { cache[c] = null; if (c !== 'en') { setDir('en'); showEnglish(); } }).then(function () { h.classList.remove('i18n-wait'); renderSwitcher(); window.scrollTo(0, 0); });
  }

  var box, menu, btn;
  var esc = function (x) { return String(x).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); };
  var name = function (c) { for (var i = 0; i < NAMES.length; i++) if (NAMES[i][0] === c) return NAMES[i][1]; return c; };
  var globe = '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2 10h16M10 2c2.4 2.2 3.4 5 3.4 8s-1 5.8-3.4 8M10 2C7.6 4.2 6.6 7 6.6 10s1 5.8 3.4 8" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  function renderSwitcher() {
    if (!box) return;
    var c = chromeOf(lang);
    box.innerHTML = '<button class="lang-btn" type="button" aria-expanded="false" aria-controls="lang-menu" aria-label="' + esc(c.language) + '" title="' + esc(c.language) + '">' + globe + '<span lang="' + lang + '">' + esc(name(lang)) + '</span></button>'
      + '<div class="lang-menu" id="lang-menu" role="dialog" aria-label="' + esc(c.chooseLanguage) + '" hidden><p class="lang-title">' + esc(c.chooseLanguage) + '</p><div class="lang-grid">'
      + NAMES.map(function (n) { return '<button type="button" data-lang="' + n[0] + '" lang="' + n[0] + '"' + (n[0] === 'ar' || n[0] === 'fa' ? ' dir="rtl"' : '') + ' aria-current="' + (n[0] === lang) + '">' + esc(n[1]) + '</button>'; }).join('') + '</div></div>';
    btn = box.querySelector('.lang-btn'); menu = box.querySelector('.lang-menu');
  }
  var shown = { language: 'Language', chooseLanguage: 'Choose a language' };
  function chromeOf(c) { return (c !== 'en' && chromes[c]) || shown; }
  function open(o) { menu.hidden = !o; btn.setAttribute('aria-expanded', String(o)); if (o) (menu.querySelector('[aria-current="true"]') || menu.querySelector('button')).focus(); }

  function init() {
    main = document.querySelector('main');
    page = document.body.getAttribute('data-page') || '';
    orig = { title: document.title, descNode: document.querySelector('meta[name="description"]'), main: main.innerHTML, chrome: {} };
    orig.desc = orig.descNode ? orig.descNode.getAttribute('content') : '';
    chromeNodes().forEach(function (n) { orig.chrome[n.dataset.c] = n.textContent; });
    orig.chrome.language = 'Language'; orig.chrome.chooseLanguage = 'Choose a language';
    box = document.getElementById('lang');
    if (box) {
      box.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.classList.contains('lang-btn')) { open(menu.hidden); return; }
        if (b.dataset.lang) { open(false); apply(b.dataset.lang, true); }
      });
      document.addEventListener('click', function (e) { if (menu && !menu.hidden && !e.target.closest('#lang')) open(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu && !menu.hidden) { open(false); btn.focus(); } });
    }
    renderSwitcher();
    if (lang !== 'en') apply(lang, false);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
