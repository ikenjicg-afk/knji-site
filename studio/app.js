/* knji.art/studio — студия: проекты, сценарий, шот-лист, раскадровка.
   Данные живут в Supabase (см. schema.sql и README.md), страница — обычный статичный файл на GitHub Pages.
   Без сборки и зависимостей, кроме supabase-js в vendor/. */
(function () {
  'use strict';

  var cfg = window.KNJI_APPS || {};
  var app = document.getElementById('app');
  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  // ── tiny DOM helper ───────────────────────────────────────────────
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (arguments.length > 2) { for (var j = 1; j < arguments.length; j++) add(el, arguments[j]); return; }
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function toast(text, ms) {
    var t = h('div', { class: 'toast k', role: 'status', text: text });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2600);
  }
  function debounce(fn, ms) {
    var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); };
  }
  function autosize(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }
  function between(a, b) {
    if (a == null && b == null) return 1024;
    if (a == null) return b - 1024;
    if (b == null) return a + 1024;
    return (a + b) / 2;
  }
  function fail(err) { console.error(err); toast('Ошибка: ' + (err && err.message || err), 4000); }

  // ── not configured yet ────────────────────────────────────────────
  if (!window.supabase) {
    add(app, h('section', { class: 'gate' },
      h('h1', { text: 'studio' }),
      h('p', null, 'Не удалось загрузить страницу целиком. Обновите её.')));
    return;
  }

  var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
  });

  var state = { user: null, me: null, project: null, blocks: [], shots: [], assets: [], channel: null, tab: 'script' };

  // ── header ────────────────────────────────────────────────────────
  $('#logout').addEventListener('click', function () { sb.auth.signOut().then(function () { location.hash = '#/'; }); });
  function crumb(parts) {
    var c = $('#crumb'); c.textContent = '';
    parts.forEach(function (p, i) {
      if (i) add(c, h('span', { class: 'mute', text: '/' }));
      add(c, typeof p === 'string' ? h('span', { text: p }) : p);
    });
  }
  function setLive(on) { $('#live').classList.toggle('off', !on); $('#live').title = on ? 'Изменения видны всем сразу' : 'Нет связи, переподключаюсь…'; }

  // ── auth: one shared team password; each person also gives a name (kept on this device) ──
  var NAME_KEY = 'knji-apps-name';
  function myName() { return localStorage.getItem(NAME_KEY) || ''; }

  function showLogin(note) {
    $('#who').hidden = true; crumb(['studio']);
    app.textContent = '';
    var msg = h('p', { class: 'msg k' + (note ? ' err' : ''), text: note || '' });
    var name = h('input', { class: 'field', placeholder: 'ваше имя', required: true, autocomplete: 'nickname', value: myName(), maxLength: 40 });
    var pass = h('input', { class: 'field', type: 'password', placeholder: 'пароль команды', required: true, autocomplete: 'current-password' });
    var form = h('form', { onsubmit: function (e) {
      e.preventDefault();
      var btn = $('button', form); btn.disabled = true; msg.className = 'msg k'; msg.textContent = 'Проверяю…';
      localStorage.setItem(NAME_KEY, name.value.trim());
      sb.auth.signInWithPassword({ email: cfg.teamEmail || 'team@knji.art', password: pass.value }).then(function (r) {
        btn.disabled = false;
        if (!r.error) return;
        msg.className = 'msg k err';
        msg.textContent = r.error.status === 429 ? 'Слишком много попыток. Подождите несколько минут.' : 'Пароль не подошёл.';
        pass.select();
      });
    } }, name, pass, h('button', { class: 'btn solid k' }, 'Войти'));
    add(app, h('section', { class: 'gate' },
      h('div', { class: 'slug k' }, h('span', { class: 'a' }, h('i', { class: 'cross', 'aria-hidden': 'true' }), 'knji.art'), h('span', { class: 'mute' }, 'Только для команды')),
      h('h1', { class: 'wm' }, 'knji', h('i', { class: 'pv' }, 'studio')),
      h('p', { class: 'mute' }, 'Сценарий, шот-лист, раскадровка и файлы. Вход по паролю команды.'),
      form, msg));
    (name.value ? pass : name).focus();
  }

  var OPEN = !!(cfg.open && !sb.local);
  if (!OPEN) sb.auth.onAuthStateChange(function (event, session) {
    var u = session && session.user;
    if ((u && u.id) === (state.user && state.user.id)) return;
    state.user = u || null;
    // defer: calling supabase inside this callback can deadlock the auth lock
    setTimeout(boot, 0);
  });

  function boot() {
    if (!state.user) { cleanupChannel(); state.me = null; state.project = null; showLogin(); return; }
    if (!myName()) { sb.auth.signOut(); return; }
    state.me = { name: myName() };
    $('#who').hidden = false;
    $('#me').textContent = state.me.name;
    route();
  }
  $('#me').title = 'Сменить имя';
  $('#me').style.cursor = 'pointer';
  $('#me').addEventListener('click', function () {
    var n = (prompt('Ваше имя (его видят остальные рядом с вашими правками):', myName()) || '').trim();
    if (n) { localStorage.setItem(NAME_KEY, n); state.me.name = n; $('#me').textContent = n; }
  });

  // every write carries the author's name
  function upd(table, patch, id) {
    patch.updated_by = myName();
    return sb.from(table).update(patch).eq('id', id).then(function (r) { if (r.error) fail(r.error); return r; });
  }
  function ins(table, row) {
    var r = Object.assign({}, row);
    if (table === 'projects') r.created_by = myName(); else r.updated_by = myName();
    return sb.from(table).insert(r);
  }

  // ── router: #/  ·  #/p/<id>/<tab> ─────────────────────────────────
  window.addEventListener('hashchange', function () { if (state.me) route(); });
  function route() {
    var m = location.hash.match(/^#\/p\/([0-9a-f-]{36})(?:\/(script|shots|board|files))?/);
    if (m) openProject(m[1], m[2] || 'script');
    else { cleanupChannel(); state.project = null; showProjects(); }
  }

  // ── projects ──────────────────────────────────────────────────────
  var FORMATS = { feature: 'Полный метр', short: 'Короткий метр', reel: 'Reels / Shorts', ad: 'Реклама', music: 'Клип' };

  function showProjects() {
    crumb(['studio']);
    app.textContent = '';
    var list = h('ol', { class: 'reg' });
    var count = h('span', { class: 'mute num' });
    add(app, h('div', { class: 'head' }, h('h1', { text: 'проекты' }),
      h('button', { class: 'btn solid k', onclick: newProject }, '+ Новый проект')),
      h('div', { class: 'slug k' }, h('span', { class: 'a' }, h('i', { class: 'cross', 'aria-hidden': 'true' }), 'Register'), count,
        h('span', { class: 'mute' }, 'Сценарий · кадры · раскадровка · файлы')), list);
    sb.from('projects').select('*').order('updated_at', { ascending: false }).then(function (r) {
      if (r.error) return fail(r.error);
      if (sb.local) addLocalTools();
      if (!r.data.length) { add(app, h('p', { class: 'empty' }, 'Пока пусто. Создайте первый проект.')); return; }
      count.textContent = pad(r.data.length) + (r.data.length === 1 ? ' проект' : r.data.length < 5 ? ' проекта' : ' проектов');
      r.data.forEach(function (p, i) {
        add(list, h('li', null, h('a', { class: 'row', href: '#/p/' + p.id + '/script' },
          h('span', { class: 'no k num', text: pad(i + 1) }),
          h('span', { class: 'ti' }, h('b', { text: p.title }), p.logline ? h('span', { class: 'mute', text: p.logline }) : null),
          h('span', { class: 'k mute', text: FORMATS[p.format] || p.format }),
          h('span', { class: 'k mute num', text: new Date(p.updated_at).toLocaleDateString('ru-RU') }),
          h('i', { class: 'cross', 'aria-hidden': 'true' }))));
      });
    });
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function newProject() {
    ins('projects', { title: 'Новый проект' }).select().single().then(function (r) {
      if (r.error) return fail(r.error);
      var pid = r.data.id;
      return Promise.all([
        ins('script_blocks', { project_id: pid, pos: 1024, kind: 'scene', text: 'ИНТ. МЕСТО — ДЕНЬ' }),
        ins('script_blocks', { project_id: pid, pos: 2048, kind: 'action', text: '' })
      ]).then(function () { location.hash = '#/p/' + pid + '/script'; });
    });
  }

  // offline mode (no Supabase yet): everything stays in this browser, so offer a file to pass around
  function addLocalTools() {
    var input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: function () {
      var f = input.files[0]; if (!f) return;
      f.text().then(JSON.parse).then(window.KNJI_LOCAL.importAll).then(function () { toast('Импортировано'); showProjects(); }).catch(fail);
    } });
    add(app, h('div', { class: 'local' },
      h('p', { class: 'k mute', text: 'Пробный режим: данные хранятся только в этом браузере. Общая база подключается в config.js.' }),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('button', { class: 'btn k', onclick: function () {
          window.KNJI_LOCAL.exportAll().then(function (obj) {
            var a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' })), download: 'knji-studio-' + new Date().toISOString().slice(0, 10) + '.json' });
            document.body.appendChild(a); a.click(); a.remove();
          }).catch(fail);
        } }, 'Скачать всё файлом'),
        h('button', { class: 'btn k', onclick: function () { input.click(); } }, 'Загрузить из файла'), input)));
  }

  // ── one project ───────────────────────────────────────────────────
  function openProject(id, tab) {
    if (state.project && state.project.id === id) { state.tab = tab; renderProject(); return; }
    cleanupChannel();
    state.tab = tab;
    app.textContent = '';
    add(app, h('p', { class: 'k mute', text: 'Загрузка…' }));
    Promise.all([
      sb.from('projects').select('*').eq('id', id).single(),
      sb.from('script_blocks').select('*').eq('project_id', id).order('pos'),
      sb.from('shots').select('*').eq('project_id', id).order('pos'),
      sb.from('assets').select('*').eq('project_id', id).order('created_at', { ascending: false })
    ]).then(function (rs) {
      for (var i = 0; i < rs.length; i++) if (rs[i].error) throw rs[i].error;
      state.project = rs[0].data; state.blocks = rs[1].data; state.shots = rs[2].data; state.assets = rs[3].data;
      subscribe(id);
      renderProject();
    }).catch(function (e) { fail(e); location.hash = '#/'; });
  }

  function subscribe(id) {
    var filter = 'project_id=eq.' + id;
    state.channel = sb.channel('p-' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'script_blocks', filter: filter }, function (e) { remote('blocks', e); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shots', filter: filter }, function (e) { remote('shots', e); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assets', filter: filter }, function (e) { remote('assets', e); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'projects', filter: 'id=eq.' + id }, function (e) {
        state.project = e.new;
        var t = $('#ptitle'); if (t && document.activeElement !== t) t.value = e.new.title;
        var l = $('#plog'); if (l && document.activeElement !== l) { l.value = e.new.logline; autosize(l); }
      })
      .subscribe(function (status) { setLive(status === 'SUBSCRIBED'); });
  }
  function cleanupChannel() { if (state.channel) { sb.removeChannel(state.channel); state.channel = null; } }

  // Apply a change made by someone else (or our own echo) without disturbing the field being typed in.
  function remote(key, e) {
    var arr = state[key];
    var row = e.new && e.new.id ? e.new : null;
    var oldId = e.old && e.old.id;
    var i = arr.findIndex(function (x) { return x.id === (row ? row.id : oldId); });
    if (e.eventType === 'DELETE') { if (i < 0) return; arr.splice(i, 1); }
    else if (i < 0) arr.push(row);
    else {
      if (mine(arr[i], row)) return;
      arr[i] = row;
    }
    if (key === 'assets') arr.sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
    else arr.sort(function (a, b) { return a.pos - b.pos; });
    var t = state.tab;
    if (key === 'blocks') { if (t === 'script') patchScript(e, row); else if (t !== 'files' && !busyIn('#tab')) renderTab(); }
    else if (key === 'shots') { if (t === 'shots') patchShotRow(e, row); else if (t === 'board') renderTab(); }
    else if (key === 'assets' && t === 'files' && !filesBusy()) renderFileList();
    updateCounts();
  }
  // our own echo: nothing to redraw if every field matches what we already hold
  function mine(cur, row) {
    for (var k in row) if (k !== 'updated_at' && k !== 'updated_by' && cur[k] !== row[k]) return false;
    cur.updated_at = row.updated_at; cur.updated_by = row.updated_by;
    return true;
  }

  function renderProject() {
    var p = state.project;
    crumb([h('a', { href: '#/', text: 'studio', style: { color: 'inherit' } }), p.title]);
    app.textContent = '';
    var title = h('input', { id: 'ptitle', value: p.title, 'aria-label': 'Название проекта', oninput: debounce(function () {
      saveProject({ title: title.value.trim() || 'Без названия' }); crumb([h('a', { href: '#/', text: 'studio', style: { color: 'inherit' } }), title.value]);
    }, 500) });
    var fmt = h('select', { class: 'field k', style: { width: 'auto', minHeight: '36px' }, onchange: function () { saveProject({ format: fmt.value }); } },
      Object.keys(FORMATS).map(function (k) { return h('option', { value: k, text: FORMATS[k], selected: p.format === k }); }));
    var log = h('textarea', { id: 'plog', class: 'logline', rows: 1, placeholder: 'Логлайн: о чём фильм в одном предложении', value: p.logline,
      oninput: debounce(function () { saveProject({ logline: log.value }); }, 600) });
    log.addEventListener('input', function () { autosize(log); });
    var del = h('button', { class: 'btn ghost k mute', onclick: function () {
      if (prompt('Удалить проект со сценарием и кадрами? Напишите название проекта, чтобы подтвердить.') !== p.title) return;
      sb.from('projects').delete().eq('id', p.id).then(function (r) { if (r.error) return fail(r.error); state.project = null; location.hash = '#/'; });
    } }, 'Удалить');
    var tabs = h('div', { class: 'tabs', role: 'tablist' },
      [['script', 'Сценарий'], ['shots', 'Шот-лист'], ['board', 'Раскадровка'], ['files', 'Файлы']].map(function (t) {
        return h('button', { class: 'tab k', role: 'tab', 'aria-selected': String(state.tab === t[0]), 'data-tab': t[0],
          onclick: function () { location.hash = '#/p/' + p.id + '/' + t[0]; } }, t[1], h('span', { class: 'n num' }));
      }));
    add(app, h('div', { class: 'slug k' }, h('span', { class: 'a' }, h('i', { class: 'cross', 'aria-hidden': 'true' }), 'Проект'),
        h('span', { class: 'mute', id: 'pstat' }), h('span', { class: 'mute num', text: 'с ' + new Date(p.created_at).toLocaleDateString('ru-RU') })),
      h('div', { class: 'ptitle' }, title, fmt, del), log, tabs, h('div', { id: 'tab' }));
    autosize(log);
    renderTab();
    updateCounts();
  }
  function saveProject(patch) {
    Object.assign(state.project, patch);
    sb.from('projects').update(patch).eq('id', state.project.id).then(function (r) { if (r.error) fail(r.error); });
  }
  function updateCounts() {
    var n = { script: scenes().length, shots: state.shots.length, board: state.shots.filter(function (s) { return s.image_path; }).length, files: state.assets.length };
    var ps = $('#pstat'); if (ps) ps.textContent = [n.script + ' сцен', n.shots + ' кадров', state.assets.length + ' файлов'].join(' · ');
    document.querySelectorAll('.tabs .tab').forEach(function (t) { $('.n', t).textContent = n[t.dataset.tab] || ''; });
  }
  function renderTab() {
    var box = $('#tab'); if (!box) return;
    box.textContent = '';
    if (state.tab === 'script') renderScript(box);
    else if (state.tab === 'shots') renderShots(box);
    else if (state.tab === 'files') renderFiles(box);
    else renderBoard(box);
  }

  // ── screenplay ────────────────────────────────────────────────────
  var KINDS = ['scene', 'action', 'character', 'parenthetical', 'dialogue', 'transition', 'note'];
  var KIND_RU = { scene: 'Сцена', action: 'Действие', character: 'Персонаж', parenthetical: 'Ремарка', dialogue: 'Реплика', transition: 'Переход', note: 'Заметка' };
  var NEXT = { scene: 'action', action: 'action', character: 'dialogue', parenthetical: 'dialogue', dialogue: 'character', transition: 'scene', note: 'action' };
  var TAB_CYCLE = { action: 'character', character: 'scene', scene: 'transition', transition: 'action', dialogue: 'parenthetical', parenthetical: 'dialogue', note: 'action' };

  function scenes() { return state.blocks.filter(function (b) { return b.kind === 'scene'; }); }
  function sceneNo(id) { var s = scenes(); for (var i = 0; i < s.length; i++) if (s[i].id === id) return i + 1; return 0; }

  var pendingFocus = null;
  function renderScript(box) {
    var page = h('div', { class: 'page', id: 'page' });
    var nav = h('nav', { class: 'scenes', id: 'scenes', 'aria-label': 'Сцены' });
    add(box, h('div', { class: 'script-wrap' }, h('div', null, page,
      h('p', { class: 'hint k mute', text: 'Enter — новая строка · Tab — сменить тип · Shift+Enter — перенос внутри строки · Ctrl+1…7 — тип строки' })), nav));
    if (!state.blocks.length) { createBlock(null, 'scene', ''); return; }
    state.blocks.forEach(function (b) { add(page, blockEl(b)); });
    refreshScriptMeta();
  }

  function blockEl(b) {
    var ta = h('textarea', { rows: 1, value: b.text, spellcheck: true, 'aria-label': KIND_RU[b.kind] });
    var kind = h('button', { class: 'kind', type: 'button', tabIndex: -1, text: KIND_RU[b.kind], title: 'Сменить тип строки',
      onclick: function () { setKind(b.id, TAB_CYCLE[cur().kind]); ta.focus(); } });
    var el = h('div', { class: 'blk b-' + b.kind, 'data-id': b.id }, kind, ta);
    function cur() { return state.blocks.find(function (x) { return x.id === b.id; }) || b; }
    var save = debounce(function () {
      var c = cur(); if (c.text === ta.value) return;
      c.text = ta.value;
      upd('script_blocks', { text: ta.value }, b.id);
    }, 450);
    ta.addEventListener('input', function () {
      autosize(ta); save();
      if (cur().kind === 'scene') refreshScriptMeta();
      if (cur().kind === 'action' && /^(инт|нат|int|ext|инт\/нат|int\/ext)\.\s/i.test(ta.value)) setKind(b.id, 'scene');
    });
    ta.addEventListener('focus', function () { el.classList.add('focus'); });
    ta.addEventListener('blur', function () { el.classList.remove('focus'); save(); });
    ta.addEventListener('keydown', function (e) {
      var c = cur();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        var tail = ta.value.slice(ta.selectionEnd);
        if (tail) { ta.value = ta.value.slice(0, ta.selectionStart); autosize(ta); save(); }
        createBlock(b.id, NEXT[c.kind], tail);
      } else if (e.key === 'Tab') {
        e.preventDefault(); setKind(b.id, e.shiftKey ? prevKind(c.kind) : TAB_CYCLE[c.kind]);
      } else if (e.key === 'Backspace' && ta.selectionStart === 0 && ta.selectionEnd === 0) {
        var idx = state.blocks.indexOf(c);
        if (idx > 0) { e.preventDefault(); mergeUp(c, state.blocks[idx - 1]); }
      } else if (e.key === 'ArrowUp' && ta.selectionStart === 0) {
        if (focusSibling(b.id, -1, true)) e.preventDefault();
      } else if (e.key === 'ArrowDown' && ta.selectionEnd === ta.value.length) {
        if (focusSibling(b.id, 1, false)) e.preventDefault();
      } else if ((e.ctrlKey || e.metaKey) && /^[1-7]$/.test(e.key)) {
        e.preventDefault(); setKind(b.id, KINDS[+e.key - 1]);
      }
    });
    requestAnimationFrame(function () { autosize(ta); });
    return el;
  }
  function prevKind(k) { for (var x in TAB_CYCLE) if (TAB_CYCLE[x] === k) return x; return 'action'; }
  function focusSibling(id, dir, atEnd) {
    var i = state.blocks.findIndex(function (x) { return x.id === id; }) + dir;
    var b = state.blocks[i]; if (!b) return false;
    var ta = $('.blk[data-id="' + b.id + '"] textarea'); if (!ta) return false;
    ta.focus(); var p = atEnd ? ta.value.length : 0; ta.setSelectionRange(p, p); return true;
  }

  function createBlock(afterId, kind, text) {
    var i = afterId ? state.blocks.findIndex(function (x) { return x.id === afterId; }) : -1;
    var prev = state.blocks[i], next = state.blocks[i + 1];
    var row = { id: crypto.randomUUID(), project_id: state.project.id, pos: between(prev && prev.pos, next && next.pos), kind: kind, text: text || '' };
    state.blocks.splice(i + 1, 0, row);
    var el = blockEl(row);
    var page = $('#page');
    var anchor = afterId && $('.blk[data-id="' + afterId + '"]');
    if (anchor) anchor.after(el); else page.prepend(el);
    var ta = $('textarea', el); ta.focus(); ta.setSelectionRange(0, 0);
    refreshScriptMeta(); updateCounts();
    ins('script_blocks', row).then(function (r) { if (r.error) fail(r.error); });
  }
  function setKind(id, kind) {
    var b = state.blocks.find(function (x) { return x.id === id; }); if (!b || b.kind === kind) return;
    b.kind = kind;
    var el = $('.blk[data-id="' + id + '"]');
    el.className = 'blk focus b-' + kind; $('.kind', el).textContent = KIND_RU[kind];
    refreshScriptMeta(); updateCounts();
    upd('script_blocks', { kind: kind }, id);
  }
  function mergeUp(b, prev) {
    var pt = $('.blk[data-id="' + prev.id + '"] textarea'), ta = $('.blk[data-id="' + b.id + '"] textarea');
    var caret = pt.value.length;
    var text = ta.value;
    if (text) {
      pt.value += text; prev.text = pt.value; autosize(pt);
      upd('script_blocks', { text: prev.text }, prev.id);
    }
    if (state.shots.some(function (s) { return s.scene_id === b.id; }) && !confirm('К этой сцене привязаны кадры. Удалить строку сцены? Кадры останутся в «Без сцены».')) return;
    state.blocks.splice(state.blocks.indexOf(b), 1);
    $('.blk[data-id="' + b.id + '"]').remove();
    pt.focus(); pt.setSelectionRange(caret, caret);
    refreshScriptMeta(); updateCounts();
    sb.from('script_blocks').delete().eq('id', b.id).then(function (r) { if (r.error) fail(r.error); });
  }

  function refreshScriptMeta() {
    var nav = $('#scenes'); if (!nav) return;
    nav.textContent = '';
    add(nav, h('p', { class: 'k mute', text: 'Сцены', style: { margin: '0 0 6px' } }));
    var n = 0;
    state.blocks.forEach(function (b, i) {
      var el = $('.blk[data-id="' + b.id + '"]'); if (!el) return;
      el.classList.toggle('first', i === 0);
      var sn = $('.sn', el);
      if (b.kind === 'scene') {
        n++;
        if (!sn) { sn = h('span', { class: 'sn num' }); el.prepend(sn); }
        sn.textContent = n;
        var label = ($('textarea', el).value || '—').toUpperCase();
        add(nav, h('a', { href: '#', class: 'num', text: n + '. ' + label, onclick: function (e) {
          e.preventDefault(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); $('textarea', el).focus();
        } }));
      } else if (sn) sn.remove();
    });
    if (!n) add(nav, h('p', { class: 'mute', text: 'Нет сцен. Начните строку с «ИНТ.» или «НАТ.»' }));
  }

  // someone else changed the script
  function patchScript(e, row) {
    var page = $('#page'); if (!page) return;
    var id = row ? row.id : e.old.id;
    var el = $('.blk[data-id="' + id + '"]');
    if (e.eventType === 'DELETE') { if (el) el.remove(); refreshScriptMeta(); return; }
    var fresh = blockEl(row);
    if (el) {
      var ta = $('textarea', el);
      if (document.activeElement === ta) {
        // keep the caret where it is; just adopt the new kind
        el.className = 'blk focus b-' + row.kind; $('.kind', el).textContent = KIND_RU[row.kind];
        if (row.text !== ta.value) { var s = ta.selectionStart; ta.value = row.text; ta.setSelectionRange(s, s); autosize(ta); }
      } else el.replaceWith(fresh), el = fresh;
    } else {
      var i = state.blocks.indexOf(state.blocks.find(function (x) { return x.id === id; }));
      var prev = state.blocks[i - 1];
      var anchor = prev && $('.blk[data-id="' + prev.id + '"]');
      if (anchor) anchor.after(fresh); else page.prepend(fresh);
      el = fresh;
    }
    if (row.updated_by && row.updated_by !== myName()) {
      var by = $('.by', el) || h('span', { class: 'by' }); by.textContent = row.updated_by; el.append(by);
      clearTimeout(by._t); by._t = setTimeout(function () { by.remove(); }, 4000);
    }
    refreshScriptMeta();
  }

  // ── shot list ─────────────────────────────────────────────────────
  var SIZES = ['', 'EWS · общий дальний', 'WS · общий', 'MLS · средне-общий', 'MS · средний', 'MCU · поясной крупный', 'CU · крупный', 'ECU · деталь', 'INSERT · вставка', 'OTS · через плечо', 'POV · субъективный', 'TWO · двойной'];
  var ANGLES = ['', 'На уровне глаз', 'Верхний', 'Нижний', 'Сверху (overhead)', 'Голландский угол', 'С дрона'];
  var MOVES = ['', 'Статика', 'Панорама', 'Тилт', 'Долли / тележка', 'Трак (вбок)', 'Кран', 'Стедикам', 'Ручная камера', 'Зум', 'Дрон', 'Гимбал'];
  var STATUS = { plan: 'План', ready: 'Готов к съёмке', shot: 'Снят', cut: 'Вырезан' };

  function shotNo(s) {
    var n = s.scene_id ? sceneNo(s.scene_id) : 0;
    var same = state.shots.filter(function (x) { return x.scene_id === s.scene_id; });
    var i = same.indexOf(s);
    var letter = i < 26 ? String.fromCharCode(65 + i) : 'Z' + (i - 25);
    return (n || '—') + letter;
  }
  function groups() {
    var g = scenes().map(function (sc) { return { scene: sc, shots: state.shots.filter(function (s) { return s.scene_id === sc.id; }) }; });
    var loose = state.shots.filter(function (s) { return !s.scene_id || !scenes().some(function (sc) { return sc.id === s.scene_id; }); });
    if (loose.length || !g.length) g.push({ scene: null, shots: loose });
    return g;
  }

  function renderShots(box) {
    groups().forEach(function (g) {
      var n = g.scene ? sceneNo(g.scene.id) : 0;
      add(box, h('div', { class: 'scene-h' },
        h('span', { class: 'k num', text: g.scene ? 'Сцена ' + n : '' }),
        h('b', { text: g.scene ? (g.scene.text || '—') : 'Без сцены' }),
        h('span', { class: 'k mute num', text: g.shots.length + ' кадр.' })));
      var body = h('tbody', { 'data-scene': g.scene ? g.scene.id : '' });
      g.shots.forEach(function (s) { add(body, shotRow(s)); });
      add(box, h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', { class: 'k mute' },
          ['№', 'Кадр', 'Размер', 'Ракурс', 'Движение', 'Объектив', 'Описание', 'Сек', 'Статус', ''].map(function (t) { return h('th', { text: t }); }))),
        body)));
      add(box, h('button', { class: 'btn ghost k addrow', onclick: function () { addShot(g.scene ? g.scene.id : null); } }, '+ Кадр'));
    });
  }

  function opt(list, val) {
    var o = list.map(function (v) { return h('option', { value: v, text: v || '—', selected: v === val }); });
    if (val && list.indexOf(val) < 0) o.push(h('option', { value: val, text: val, selected: true }));
    return o;
  }
  function shotRow(s) {
    function field(key, el) {
      var save = debounce(function () {
        var c = state.shots.find(function (x) { return x.id === s.id; }); if (!c || c[key] === el.value) return;
        c[key] = el.value; var p = {}; p[key] = el.value;
        upd('shots', p, s.id);
        if (key === 'status') el.className = 'k st-' + el.value;
      }, el.tagName === 'SELECT' ? 0 : 450);
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', save);
      el.dataset.key = key;
      return h('td', null, el);
    }
    var sceneSel = h('select', { 'aria-label': 'Сцена' }, h('option', { value: '', text: 'Без сцены' }),
      scenes().map(function (sc, i) { return h('option', { value: sc.id, text: 'Сцена ' + (i + 1), title: (sc.text || '').toUpperCase(), selected: sc.id === s.scene_id }); }));
    sceneSel.addEventListener('change', function () { moveShot(s.id, sceneSel.value || null); });
    var tr = h('tr', { 'data-id': s.id },
      h('td', { class: 'no num', text: shotNo(s), title: 'Перенести в другую сцену' }),
      h('td', null, h('button', { class: 'thumb', type: 'button', title: 'Загрузить кадр раскадровки', onclick: function () { pickImage(s.id); } })),
      field('size', h('select', null, opt(SIZES, s.size))),
      field('angle', h('select', null, opt(ANGLES, s.angle))),
      field('movement', h('select', null, opt(MOVES, s.movement))),
      field('lens', h('input', { value: s.lens, placeholder: '35mm', style: { width: '80px' } })),
      field('description', h('textarea', { rows: 1, class: 'desc', value: s.description, placeholder: 'Что в кадре', style: { minWidth: '240px' }, oninput: function (e) { autosize(e.target); } })),
      field('duration', h('input', { value: s.duration, inputmode: 'decimal', style: { width: '56px' } })),
      field('status', h('select', { class: 'k st-' + s.status }, Object.keys(STATUS).map(function (k) { return h('option', { value: k, text: STATUS[k], selected: k === s.status }); }))),
      h('td', { style: { whiteSpace: 'nowrap' } }, sceneSel, h('button', { class: 'x', title: 'Удалить кадр', 'aria-label': 'Удалить кадр', text: '×', onclick: function () { delShot(s); } })));
    $('.no', tr).title = 'Номер считается сам: сцена + буква';
    sceneSel.style.width = '104px'; sceneSel.className = 'k';
    setThumb($('.thumb', tr), s.image_path);
    requestAnimationFrame(function () { autosize($('.desc', tr)); });
    return tr;
  }

  function addShot(sceneId) {
    var same = state.shots.filter(function (x) { return x.scene_id === sceneId; });
    var last = same[same.length - 1] || state.shots[state.shots.length - 1];
    var after = last && state.shots[state.shots.indexOf(last) + 1];
    var row = { id: crypto.randomUUID(), project_id: state.project.id, scene_id: sceneId, pos: between(last && last.pos, after && after.pos),
      size: '', angle: '', movement: '', lens: '', description: '', duration: '', status: 'plan', image_path: null };
    state.shots.push(row); state.shots.sort(function (a, b) { return a.pos - b.pos; });
    renderTab(); updateCounts();
    var ta = $('tr[data-id="' + row.id + '"] textarea'); if (ta) ta.focus();
    ins('shots', row).then(function (r) { if (r.error) fail(r.error); });
  }
  function moveShot(id, sceneId) {
    var s = state.shots.find(function (x) { return x.id === id; });
    var same = state.shots.filter(function (x) { return x.scene_id === sceneId && x.id !== id; });
    var last = same[same.length - 1];
    s.scene_id = sceneId; s.pos = last ? last.pos + 1 : s.pos;
    state.shots.sort(function (a, b) { return a.pos - b.pos; });
    renderTab();
    upd('shots', { scene_id: sceneId, pos: s.pos }, id);
  }
  function delShot(s) {
    if (!confirm('Удалить кадр ' + shotNo(s) + '?')) return;
    state.shots.splice(state.shots.indexOf(s), 1);
    renderTab(); updateCounts();
    sb.from('shots').delete().eq('id', s.id).then(function (r) { if (r.error) fail(r.error); });
    if (s.image_path) sb.storage.from('media').remove([s.image_path]);
  }
  function patchShotRow(e, row) {
    var id = row ? row.id : e.old.id;
    var tr = $('tr[data-id="' + id + '"]');
    var focused = tr && tr.contains(document.activeElement);
    if (e.eventType !== 'UPDATE' || !tr || !focused) { if (!focused) renderTab(); return; }
    // someone edits the row we are in: update the other cells only
    tr.querySelectorAll('[data-key]').forEach(function (el) {
      if (el !== document.activeElement && el.value !== row[el.dataset.key]) el.value = row[el.dataset.key];
    });
    setThumb($('.thumb', tr), row.image_path);
  }

  // ── images (private bucket, signed URLs) ──────────────────────────
  var urlCache = {};
  function signed(path) {
    var c = urlCache[path];
    if (c && c.exp > Date.now()) return Promise.resolve(c.url);
    return sb.storage.from('media').createSignedUrl(path, 3600).then(function (r) {
      if (r.error) throw r.error;
      urlCache[path] = { url: r.data.signedUrl, exp: Date.now() + 50 * 60 * 1000 };
      return r.data.signedUrl;
    });
  }
  function setThumb(el, path) {
    el.dataset.path = path || '';
    if (!path) { el.style.backgroundImage = ''; return; }
    signed(path).then(function (u) { if (el.dataset.path === path) el.style.backgroundImage = 'url("' + u + '")'; }).catch(function () {});
  }
  var picking = null;
  var filePick = $('#filePick');
  function pickImage(shotId) { picking = shotId; filePick.value = ''; filePick.click(); }
  filePick.addEventListener('change', function () {
    var f = filePick.files[0], id = picking; if (!f || !id) return;
    if (f.size > 10 * 1024 * 1024) return toast('Файл больше 10 МБ');
    var s = state.shots.find(function (x) { return x.id === id; }); if (!s) return;
    var ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    var path = state.project.id + '/' + id + '-' + Date.now() + '.' + ext;
    toast('Загружаю…');
    sb.storage.from('media').upload(path, f, { contentType: f.type, upsert: false }).then(function (r) {
      if (r.error) throw r.error;
      var old = s.image_path; s.image_path = path;
      return sb.from('shots').update({ image_path: path, updated_by: myName() }).eq('id', id).then(function (u) {
        if (u.error) throw u.error;
        if (old) sb.storage.from('media').remove([old]);
        renderTab(); updateCounts();
      });
    }).catch(fail);
  });
  // drop an image straight onto a storyboard frame or thumbnail
  document.addEventListener('dragover', function (e) { if (e.target.closest && e.target.closest('[data-drop]')) e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    var t = e.target.closest && e.target.closest('[data-drop]'); if (!t) return;
    e.preventDefault();
    var f = e.dataTransfer.files[0]; if (!f || !/^image\//.test(f.type)) return;
    picking = t.dataset.drop;
    var dt = new DataTransfer(); dt.items.add(f); filePick.files = dt.files;
    filePick.dispatchEvent(new Event('change'));
  });

  // ── storyboard ────────────────────────────────────────────────────
  function renderBoard(box) {
    var any = false;
    groups().forEach(function (g) {
      if (!g.shots.length) return;
      any = true;
      var n = g.scene ? sceneNo(g.scene.id) : 0;
      add(box, h('div', { class: 'scene-h' }, h('span', { class: 'k num', text: g.scene ? 'Сцена ' + n : '' }), h('b', { text: g.scene ? g.scene.text : 'Без сцены' })));
      add(box, h('div', { class: 'boards' }, g.shots.map(function (s) {
        var img = h('div', { class: 'img', role: 'button', tabIndex: 0, 'data-drop': s.id, title: 'Нажмите или перетащите картинку',
          onclick: function () { pickImage(s.id); }, onkeydown: function (e) { if (e.key === 'Enter') pickImage(s.id); } },
          s.image_path ? null : h('span', { class: 'ph k', text: '+ кадр' }));
        setThumb(img, s.image_path);
        add(img, h('span', { class: 'tag k num', text: shotNo(s) }));
        return h('figure', { class: 'frame', style: { margin: 0 } }, img,
          h('div', { class: 'meta k' },
            h('span', { class: 'chip st-' + s.status, text: STATUS[s.status] }),
            h('span', { class: 'mute', text: [s.size.split(' ·')[0], s.angle, s.movement, s.lens && s.lens !== '—' ? s.lens : '', s.duration ? s.duration + ' с' : ''].filter(Boolean).join(' · ') })),
          h('p', { text: s.description || '' }));
      })));
    });
    if (!any) add(box, h('p', { class: 'empty' }, 'Кадров пока нет. Добавьте их во вкладке «Шот-лист».'));
  }
  // thumbnails in the shot list accept drops too
  new MutationObserver(function () {
    document.querySelectorAll('tr[data-id] .thumb:not([data-drop])').forEach(function (t) { t.dataset.drop = t.closest('tr').dataset.id; });
  }).observe(app, { childList: true, subtree: true });

  // ── files: photo, sound, video, documents, links ─────────────────
  var KIND_LABEL = { image: 'Фото', audio: 'Звук', video: 'Видео', doc: 'Документ', link: 'Ссылка' };
  var MAX = 50 * 1024 * 1024;
  var uploading = 0;
  function busyIn(sel) { var a = document.activeElement, box = $(sel); return !!(box && a && box.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)); }
  function filesBusy() { var a = document.activeElement; return uploading > 0 || (a && a.closest && a.closest('#files') && /INPUT|TEXTAREA/.test(a.tagName)); }
  function kindOf(mime) { return /^image\//.test(mime) ? 'image' : /^audio\//.test(mime) ? 'audio' : /^video\//.test(mime) ? 'video' : 'doc'; }
  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ'; }
  var filter = 'all';

  function renderFiles(box) {
    var input = h('input', { type: 'file', multiple: true, hidden: true, onchange: function () { uploadFiles([].slice.call(input.files)); input.value = ''; } });
    var drop = h('div', { class: 'drop', id: 'drop' },
      h('p', null, h('b', { text: 'Перетащите сюда фото, звук, видео или документы' }), h('br'),
        h('span', { class: 'mute', text: 'или ' }),
        h('button', { class: 'btn k', type: 'button', onclick: function () { input.click(); } }, 'Выбрать файлы'),
        h('span', { class: 'mute', text: ' · до 50 МБ на файл' })),
      h('form', { class: 'row', style: { marginTop: '12px' }, onsubmit: function (e) {
        e.preventDefault(); var u = $('input', e.target).value.trim(); if (!/^https?:\/\//i.test(u)) return toast('Ссылка должна начинаться с https://');
        addLink(u); e.target.reset();
      } }, h('input', { class: 'field', type: 'url', placeholder: 'или ссылка на тяжёлое видео: Google Drive, YouTube, Frame.io…' }),
        h('button', { class: 'btn k' }, 'Добавить ссылку')), input);
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); uploadFiles([].slice.call(e.dataTransfer.files)); });
    add(box, drop, h('div', { id: 'fileList' }));
    renderFileList();
  }
  function renderFileList() {
    var box = $('#fileList'); if (!box) return;
    box.textContent = '';
    var counts = {}; state.assets.forEach(function (a) { counts[a.kind] = (counts[a.kind] || 0) + 1; });
    var chips = h('div', { class: 'chips' }, ['all', 'image', 'audio', 'video', 'doc', 'link'].map(function (k) {
      if (k !== 'all' && !counts[k]) return null;
      return h('button', { class: 'tab k', 'aria-selected': String(filter === k), onclick: function () { filter = k; renderFileList(); } },
        k === 'all' ? 'Все' : KIND_LABEL[k], h('span', { class: 'n num', text: k === 'all' ? state.assets.length : counts[k] }));
    }));
    var grid = h('div', { class: 'files', id: 'files' });
    state.assets.filter(function (a) { return filter === 'all' || a.kind === filter; }).forEach(function (a) { add(grid, assetEl(a)); });
    add(box, state.assets.length ? chips : null, grid);
    if (!state.assets.length) add(box, h('p', { class: 'empty' }, 'Файлов пока нет.'));
  }

  function assetEl(a) {
    var media = h('div', { class: 'media' });
    if (a.kind === 'link') {
      add(media, h('a', { class: 'linkbox', href: a.url, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'k', text: hostOf(a.url) }), h('span', { text: '↗' })));
    } else if (a.path) {
      var el;
      if (a.kind === 'image') el = h('img', { alt: a.name, loading: 'lazy' });
      else if (a.kind === 'audio') el = h('audio', { controls: true, preload: 'none' });
      else if (a.kind === 'video') el = h('video', { controls: true, preload: 'metadata', playsInline: true });
      else el = h('a', { class: 'linkbox', target: '_blank', rel: 'noopener' }, h('span', { class: 'k', text: (a.name.split('.').pop() || 'file').toUpperCase() }), h('span', { text: '↓' }));
      add(media, el);
      signed(a.path).then(function (u) { if (el.tagName === 'A') { el.href = u; el.download = a.name; } else el.src = u; }).catch(function () {});
    }
    var note = h('textarea', { rows: 1, class: 'note', placeholder: 'заметка', value: a.note,
      oninput: debounce(function () { a.note = note.value; upd('assets', { note: note.value }, a.id); }, 500) });
    var name = h('input', { class: 'fname', value: a.name, 'aria-label': 'Название',
      oninput: debounce(function () { a.name = name.value; upd('assets', { name: name.value }, a.id); }, 500) });
    return h('figure', { class: 'file', 'data-id': a.id }, media,
      h('div', { class: 'meta k' }, h('span', { text: KIND_LABEL[a.kind] }),
        h('span', { class: 'mute num', text: [a.size ? fmtSize(a.size) : '', a.updated_by].filter(Boolean).join(' · ') }),
        h('button', { class: 'x', text: '×', title: 'Удалить', 'aria-label': 'Удалить', onclick: function () { delAsset(a); } })),
      name, note);
  }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'ссылка'; } }

  function uploadFiles(files) {
    files.forEach(function (f) {
      if (f.size > MAX) { toast(f.name + ': больше 50 МБ. Добавьте его ссылкой.', 4000); return; }
      var id = crypto.randomUUID();
      var ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
      var path = state.project.id + '/files/' + id + '.' + ext;
      uploading++; toast('Загружаю ' + f.name + '…');
      sb.storage.from('media').upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false }).then(function (r) {
        if (r.error) throw r.error;
        var row = { id: id, project_id: state.project.id, kind: kindOf(f.type), name: f.name, path: path, mime: f.type || '', size: f.size, note: '', created_at: new Date().toISOString() };
        state.assets.unshift(row);
        return ins('assets', row).then(function (r2) { if (r2.error) throw r2.error; });
      }).catch(fail).then(function () { uploading--; renderFileList(); updateCounts(); });
    });
  }
  function addLink(u) {
    var row = { id: crypto.randomUUID(), project_id: state.project.id, kind: 'link', name: hostOf(u), url: u, mime: '', size: 0, note: '', created_at: new Date().toISOString() };
    state.assets.unshift(row); renderFileList(); updateCounts();
    ins('assets', row).then(function (r) { if (r.error) fail(r.error); });
  }
  function delAsset(a) {
    if (!confirm('Удалить «' + a.name + '»?')) return;
    state.assets.splice(state.assets.indexOf(a), 1); renderFileList(); updateCounts();
    sb.from('assets').delete().eq('id', a.id).then(function (r) { if (r.error) fail(r.error); });
    if (a.path) sb.storage.from('media').remove([a.path]);
  }

  // first paint (onAuthStateChange also fires INITIAL_SESSION; boot is idempotent enough)
  if (OPEN) {
    // open mode: no password, no name — straight in
    state.user = { id: 'open' }; state.me = { name: myName() };
    $('#who').hidden = false; $('#logout').hidden = true; $('#me').hidden = true;
    route();
  } else sb.auth.getSession().then(function (r) {
    if (!r.data.session) { state.user = null; boot(); }
  });
})();
