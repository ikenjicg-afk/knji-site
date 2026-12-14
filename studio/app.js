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
  // keep state in step with every keystroke, save to the base a moment later
  // until our save comes back, a stale echo must not overwrite what is being typed
  var pending = {};
  function edit(obj, key, table) {
    var val;
    var save = debounce(function () { var patch = {}; patch[key] = val; upd(table, patch, obj.id); }, 500);
    return function (ev) { val = obj[key] = ev.target.value; pending[obj.id + '.' + key] = val; save(); };
  }
  function keepPending(row) {
    for (var k in row) {
      var pk = row.id + '.' + k;
      if (!(pk in pending)) continue;
      if (row[k] === pending[pk]) delete pending[pk]; else row[k] = pending[pk];
    }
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

  var state = { user: null, me: null, project: null, blocks: [], shots: [], assets: [], elements: [], prompts: [], channel: null, tab: 'script' };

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
    var m = location.hash.match(/^#\/p\/([0-9a-f-]{36})(?:\/(script|shots|board|cast|library|files|edit))?/);
    if (m) openProject(m[1], m[2] === 'files' ? 'library' : (m[2] || 'script'));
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
      sb.from('assets').select('*').eq('project_id', id).order('created_at', { ascending: false }),
      sb.from('elements').select('*').eq('project_id', id).order('pos'),
      sb.from('prompts').select('*').eq('project_id', id).order('pos')
    ]).then(function (rs) {
      for (var i = 0; i < rs.length; i++) if (rs[i].error) throw rs[i].error;
      state.project = rs[0].data; state.blocks = rs[1].data; state.shots = rs[2].data; state.assets = rs[3].data; state.elements = rs[4].data; state.prompts = rs[5].data;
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'elements', filter: filter }, function (e) { remote('elements', e); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'prompts', filter: filter }, function (e) { remote('prompts', e); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'projects', filter: 'id=eq.' + id }, function (e) {
        if (state.project && JSON.stringify(state.project.edit) === JSON.stringify(e.new.edit)) { state.project = e.new; }
        else { state.project = e.new; if (state.tab === 'edit') drawEdit(); }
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
    if (row) keepPending(row);
    if (e.eventType === 'DELETE') { if (i < 0) return; arr.splice(i, 1); }
    else if (i < 0) arr.push(row);
    else {
      if (mine(arr[i], row)) return;
      // keep the same object: open cards and inputs hold a reference to it
      for (var k in arr[i]) if (!(k in row)) delete arr[i][k];
      Object.assign(arr[i], row);
    }
    if (key === 'assets') arr.sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
    else arr.sort(function (a, b) { return a.pos - b.pos; });
    var t = state.tab;
    if (key === 'blocks') { if (t === 'script') patchScript(e, row); else if (t === 'edit') drawEdit(); else if ((t === 'shots' || t === 'board') && !busyIn('#tab')) renderTab(); }
    else if (key === 'shots') { if (t === 'shots') patchShotRow(e, row); else if ((t === 'board' || t === 'cast') && !busyIn('#tab')) renderTab(); else if (t === 'edit') drawEdit(); }
    else if (key === 'assets') { if (!filesBusy()) refreshMedia(); }
    else if (key === 'elements') { if (t === 'cast' && !busyIn('#tab')) renderTab(); else if (t === 'shots' || t === 'board') { if (!busyIn('#tab')) renderTab(); } }
    else if (key === 'prompts') { if (t === 'library' && libSection === 'prompts' && !busyIn('#tab')) renderTab(); }
    updateCounts();
  }
  // our own echo: nothing to redraw if every field matches what we already hold
  function mine(cur, row) {
    for (var k in row) if (k !== 'updated_at' && k !== 'updated_by' && k !== 'created_at' && JSON.stringify(cur[k]) !== JSON.stringify(row[k])) return false;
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
      [['script', 'Сценарий'], ['shots', 'Шот-лист'], ['board', 'Раскадровка'], ['cast', 'Ассеты'], ['library', 'Библиотека'], ['edit', 'Монтаж']].map(function (t) {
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
    var n = { script: scenes().length, shots: state.shots.length, board: state.shots.filter(function (s) { return s.image_path; }).length, cast: state.elements.length, edit: montage().clips.length,
      library: state.prompts.length + state.assets.filter(function (a) { return !a.shot_id && !a.element_id; }).length };
    var res = state.assets.filter(function (a) { return a.shot_id; }).length;
    var ps = $('#pstat'); if (ps) ps.textContent = [n.script + ' сцен', n.shots + ' кадров', res + ' результатов', n.cast + ' ассетов'].join(' · ');
    document.querySelectorAll('.tabs .tab').forEach(function (t) { $('.n', t).textContent = n[t.dataset.tab] || ''; });
  }
  function renderTab() {
    var box = $('#tab'); if (!box) return;
    box.textContent = '';
    if (state.tab === 'script') renderScript(box);
    else if (state.tab === 'shots') renderShots(box);
    else if (state.tab === 'cast') renderCast(box);
    else if (state.tab === 'library') renderLibrary(box);
    else if (state.tab === 'edit') renderEdit(box);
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
          ['№', 'Кадр', 'Размер', 'Ракурс', 'Движение', 'Объектив', 'Описание', 'Ассеты', 'Сек', 'Статус', 'Рез.', ''].map(function (t) { return h('th', { text: t }); }))),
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
      h('td', null, h('button', { class: 'thumb', type: 'button', title: 'Смотреть кадр и результаты', onclick: function () { previewShot(s); } })),
      field('size', h('select', null, opt(SIZES, s.size))),
      field('angle', h('select', null, opt(ANGLES, s.angle))),
      field('movement', h('select', null, opt(MOVES, s.movement))),
      field('lens', h('input', { value: s.lens, placeholder: '35mm', style: { width: '80px' } })),
      field('description', h('textarea', { rows: 1, class: 'desc', value: s.description, placeholder: 'Что в кадре', style: { minWidth: '240px' }, oninput: function (e) { autosize(e.target); } })),
      h('td', { class: 'elcell' }, elementChips(s)),
      field('duration', h('input', { value: s.duration, inputmode: 'decimal', style: { width: '56px' } })),
      field('status', h('select', { class: 'k st-' + s.status }, Object.keys(STATUS).map(function (k) { return h('option', { value: k, text: STATUS[k], selected: k === s.status }); }))),
      h('td', null, resButton(s)),
      h('td', { style: { whiteSpace: 'nowrap' } }, sceneSel, h('button', { class: 'x', title: 'Удалить кадр', 'aria-label': 'Удалить кадр', text: '×', onclick: function () { delShot(s); } })));
    $('.no', tr).title = 'Номер считается сам: сцена + буква';
    sceneSel.style.width = '104px'; sceneSel.className = 'k';
    setThumb($('.thumb', tr), s.image_path);
    requestAnimationFrame(function () { autosize($('.desc', tr)); });
    return tr;
  }

  function resButton(s) {
    var b = h('button', { class: 'res k num', type: 'button', title: 'Результаты кадра: рендеры и видео', onclick: function () { openShot(s.id); } });
    b._update = function () {
      var f = shotFiles(s.id), fin = f.some(function (a) { return a.is_final; });
      b.textContent = (fin ? '★ ' : '') + (f.length ? f.length : '+');
      b.classList.toggle('has', f.length > 0);
    };
    b._update();
    return b;
  }

  function addShot(sceneId) {
    var same = state.shots.filter(function (x) { return x.scene_id === sceneId; });
    var last = same[same.length - 1] || state.shots[state.shots.length - 1];
    var after = last && state.shots[state.shots.indexOf(last) + 1];
    var row = { id: crypto.randomUUID(), project_id: state.project.id, scene_id: sceneId, pos: between(last && last.pos, after && after.pos),
      size: '', angle: '', movement: '', lens: '', description: '', duration: '', status: 'plan', image_path: null, element_ids: [] };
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
    // results go with the shot (the database drops their rows by cascade)
    var paths = shotFiles(s.id).map(function (a) { return a.path; }).filter(Boolean);
    state.assets = state.assets.filter(function (a) { return a.shot_id !== s.id; });
    if (s.image_path) paths.push(s.image_path);
    if (paths.length) sb.storage.from('media').remove(paths);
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
  var boardMode = 'board';
  function renderBoard(box) {
    var any = false;
    add(box, h('div', { class: 'chips' }, [['board', 'Раскадровка'], ['final', 'Финальные кадры']].map(function (m) {
      return h('button', { class: 'tab k', 'aria-selected': String(boardMode === m[0]), onclick: function () { boardMode = m[0]; renderTab(); } }, m[1]);
    })));
    groups().forEach(function (g) {
      if (!g.shots.length) return;
      any = true;
      var n = g.scene ? sceneNo(g.scene.id) : 0;
      add(box, h('div', { class: 'scene-h' }, h('span', { class: 'k num', text: g.scene ? 'Сцена ' + n : '' }), h('b', { text: g.scene ? g.scene.text : 'Без сцены' })));
      add(box, h('div', { class: 'boards' }, g.shots.map(function (s) {
        var files = shotFiles(s.id);
        var fin = files.find(function (a) { return a.is_final && a.kind === 'image'; }) || null;
        var showFinal = boardMode === 'final' && fin;
        var img = h('div', { class: 'img', role: 'button', tabIndex: 0, 'data-drop': s.id, title: 'Открыть кадр: раскадровка и результаты',
          onclick: function () { openShot(s.id); }, onkeydown: function (e) { if (e.key === 'Enter') openShot(s.id); } },
          (s.image_path || showFinal) ? null : h('span', { class: 'ph k', text: '+ кадр' }));
        setThumb(img, showFinal ? fin.path : s.image_path);
        add(img, h('span', { class: 'tag k num', text: shotNo(s) }));
        if (files.length) add(img, h('span', { class: 'badge k num', text: (files.some(function (a) { return a.is_final; }) ? '★ ' : '') + files.length + ' рез.' }));
        return h('figure', { class: 'frame', style: { margin: 0 } }, img,
          h('div', { class: 'meta k' },
            h('span', { class: 'chip st-' + s.status, text: STATUS[s.status] }),
            h('span', { class: 'mute', text: [s.size.split(' ·')[0], s.angle, s.movement, s.lens && s.lens !== '—' ? s.lens : '', s.duration ? s.duration + ' с' : ''].filter(Boolean).join(' · ') })),
          h('p', { text: s.description || '' }),
          (s.element_ids || []).length ? elementChips(s) : null);
      })));
    });
    if (!any) add(box, h('p', { class: 'empty' }, 'Кадров пока нет. Добавьте их во вкладке «Шот-лист».'));
  }
  // thumbnails in the shot list accept drops too
  new MutationObserver(function () {
    document.querySelectorAll('tr[data-id] .thumb:not([data-drop])').forEach(function (t) { t.dataset.drop = t.closest('tr').dataset.id; });
  }).observe(app, { childList: true, subtree: true });

  // ── media: one uploader and one card for every place a file can live ──
  var KIND_LABEL = { image: 'Фото', audio: 'Звук', video: 'Видео', doc: 'Документ', link: 'Ссылка' };
  var MAX = 50 * 1024 * 1024;
  var uploading = 0;
  function busyIn(sel) { var a = document.activeElement, box = $(sel); return !!(box && a && box.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)); }
  function filesBusy() { return uploading > 0 || busyIn('#tab') || busyIn('#card'); }
  function kindOf(mime) { return /^image\//.test(mime) ? 'image' : /^audio\//.test(mime) ? 'audio' : /^video\//.test(mime) ? 'video' : 'doc'; }
  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ'; }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'ссылка'; } }
  // which files belong where
  function libFiles(section) { return state.assets.filter(function (a) { return !a.shot_id && !a.element_id && (a.section || 'files') === section; }); }
  function shotFiles(id) { return state.assets.filter(function (a) { return a.shot_id === id; }); }
  function elFiles(id) { return state.assets.filter(function (a) { return a.element_id === id; }); }

  function uploadFiles(files, fields, done) {
    files.forEach(function (f) {
      if (f.size > MAX) { toast(f.name + ': больше 50 МБ. Добавьте его ссылкой.', 4000); return; }
      var id = crypto.randomUUID();
      var ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
      var path = state.project.id + '/files/' + id + '.' + ext;
      uploading++; toast('Загружаю ' + f.name + '…');
      sb.storage.from('media').upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false }).then(function (r) {
        if (r.error) throw r.error;
        var row = Object.assign({ id: id, project_id: state.project.id, kind: kindOf(f.type), name: f.name, path: path, mime: f.type || '', size: f.size, note: '',
          section: 'files', shot_id: null, element_id: null, is_final: false, created_at: new Date().toISOString() }, fields);
        state.assets.unshift(row);
        return ins('assets', row).then(function (r2) { if (r2.error) throw r2.error; return row; });
      }).catch(fail).then(function (row) { uploading--; refreshMedia(); updateCounts(); if (done && row) done(row); });
    });
  }
  function addLink(u, fields) {
    if (!/^https?:\/\//i.test(u)) return toast('Ссылка должна начинаться с https://');
    var row = Object.assign({ id: crypto.randomUUID(), project_id: state.project.id, kind: 'link', name: hostOf(u), url: u, mime: '', size: 0, note: '',
      section: 'files', shot_id: null, element_id: null, is_final: false, created_at: new Date().toISOString() }, fields);
    state.assets.unshift(row); refreshMedia(); updateCounts();
    ins('assets', row).then(function (r) { if (r.error) fail(r.error); });
  }
  function delAsset(a) {
    if (!confirm('Удалить «' + a.name + '»?')) return;
    state.assets.splice(state.assets.indexOf(a), 1); refreshMedia(); updateCounts();
    sb.from('assets').delete().eq('id', a.id).then(function (r) { if (r.error) fail(r.error); });
    if (a.path) sb.storage.from('media').remove([a.path]);
  }
  // redraw whatever shows files right now
  function refreshMedia() {
    document.querySelectorAll('[data-media]').forEach(function (box) { box._render && box._render(); });
    if (state.tab === 'board' && !busyIn('#tab')) renderTab();
    if (state.tab === 'shots') document.querySelectorAll('tr[data-id] .res').forEach(function (b) { b._update && b._update(); });
    if (state.tab === 'edit') drawEdit();
    if (state.tab === 'cast') document.querySelectorAll('.el-card').forEach(function (c) { c._update && c._update(); });
  }

  // a drop zone with "choose files" and "add link"
  function dropZone(label, fields, accept) {
    var input = h('input', { type: 'file', multiple: true, hidden: true, accept: accept || null, onchange: function () { uploadFiles([].slice.call(input.files), fields); input.value = ''; } });
    var link = h('input', { class: 'field', type: 'url', placeholder: 'или ссылка: Google Drive, YouTube, Frame.io, Pinterest…' });
    var drop = h('div', { class: 'drop' },
      h('div', { class: 'row', style: { alignItems: 'center' } },
        h('button', { class: 'btn k', type: 'button', onclick: function () { input.click(); } }, '+ ' + label),
        h('span', { class: 'mute', text: 'или перетащите сюда · до 50 МБ' })),
      h('form', { class: 'row', style: { marginTop: '10px' }, onsubmit: function (e) { e.preventDefault(); addLink(link.value.trim(), fields); link.value = ''; } },
        link, h('button', { class: 'btn ghost k' }, 'Добавить ссылку')), input);
    drop.addEventListener('dragover', function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); uploadFiles([].slice.call(e.dataTransfer.files), fields); });
    return drop;
  }
  // a live grid of files; re-renders itself when files change
  function mediaGrid(filter, opts) {
    opts = opts || {};
    var box = h('div', { class: 'files' + (opts.compact ? ' compact' : ''), 'data-media': '1' });
    box._render = function () {
      if (box.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      box.textContent = '';
      var list = filter();
      if (opts.finalFirst) list = list.slice().sort(function (a, b) { return (b.is_final ? 1 : 0) - (a.is_final ? 1 : 0); });
      opts.gallery = list;
      list.forEach(function (a) { add(box, assetEl(a, opts)); });
      if (!list.length && opts.empty) add(box, h('p', { class: 'empty', text: opts.empty }));
    };
    box._render();
    return box;
  }
  function assetEl(a, opts) {
    opts = opts || {};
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
      if (a.kind === 'image' || a.kind === 'video') {
        var view = function () { var g = (opts.gallery || [a]).filter(isVisual); lightbox(g.map(assetItem), Math.max(0, g.indexOf(a))); };
        if (a.kind === 'image') { el.style.cursor = 'zoom-in'; el.addEventListener('click', view); }
        add(media, h('button', { class: 'zoom k', type: 'button', title: 'Смотреть на весь экран', onclick: view }, '⤢'));
      }
      signed(a.path).then(function (u) { if (el.tagName === 'A') { el.href = u; el.download = a.name; } else el.src = u; }).catch(function () {});
    }
    var note = h('textarea', { rows: 1, class: 'note', placeholder: opts.notePh || 'заметка', value: a.note,
      oninput: edit(a, 'note', 'assets') });
    note.addEventListener('input', function () { autosize(note); });
    requestAnimationFrame(function () { autosize(note); });
    var name = h('input', { class: 'fname', value: a.name, 'aria-label': 'Название',
      oninput: edit(a, 'name', 'assets') });
    var tools = [];
    if (opts.final) tools.push(h('button', { class: 'star k' + (a.is_final ? ' on' : ''), title: 'Отметить как финальный вариант', onclick: function () {
      a.is_final = !a.is_final; upd('assets', { is_final: a.is_final }, a.id); refreshMedia();
    } }, a.is_final ? '★ финал' : '☆ финал'));
    if (opts.cover && a.kind === 'image') tools.push(h('button', { class: 'star k', title: 'Сделать обложкой', onclick: function () { opts.cover(a); } }, 'обложка'));
    return h('figure', { class: 'file' + (a.is_final ? ' final' : ''), 'data-id': a.id }, media,
      h('div', { class: 'meta k' }, h('span', { text: KIND_LABEL[a.kind] }),
        h('span', { class: 'mute num', text: [a.size ? fmtSize(a.size) : '', a.updated_by].filter(Boolean).join(' · ') }),
        tools,
        h('button', { class: 'x', text: '×', title: 'Удалить', 'aria-label': 'Удалить', onclick: function () { delAsset(a); } })),
      name, note);
  }

  // ── library: shared prompts, moodboard, references, music, files ──
  var PROMPT_KINDS = { color: 'Колористика', detail: 'Детали', style: 'Стиль', light: 'Свет', camera: 'Камера', negative: 'Негатив', other: 'Другое' };
  var SECTIONS = [
    ['prompts', 'Промпты', null, null],
    ['moodboard', 'Мудборд', 'Картинки', 'image/*,video/*'],
    ['refs', 'Референсы', 'Файлы', null],
    ['music', 'Музыка', 'Трек', 'audio/*'],
    ['files', 'Файлы', 'Файлы', null]
  ];
  var libSection = 'prompts';
  function libCount(k) { return k === 'prompts' ? state.prompts.length : libFiles(k).length; }

  function renderLibrary(box) {
    var chips = h('div', { class: 'chips' }, SECTIONS.map(function (s) {
      return h('button', { class: 'tab k', 'aria-selected': String(libSection === s[0]), onclick: function () { libSection = s[0]; renderTab(); } },
        s[1], h('span', { class: 'n num', text: libCount(s[0]) || '' }));
    }));
    add(box, chips);
    var sec = SECTIONS.find(function (s) { return s[0] === libSection; });
    if (libSection === 'prompts') return renderPrompts(box);
    add(box, dropZone(sec[2], { section: sec[0] }, sec[3]),
      mediaGrid(function () { return libFiles(sec[0]); }, { empty: 'Пока пусто.', compact: sec[0] === 'moodboard' }));
  }

  function renderPrompts(box) {
    var list = h('div', { class: 'prompts', id: 'prompts' });
    var bar = h('div', { class: 'row', style: { marginBottom: '16px' } }, Object.keys(PROMPT_KINDS).map(function (k) {
      return h('button', { class: 'btn ghost k', onclick: function () { addPrompt(k); } }, '+ ' + PROMPT_KINDS[k]);
    }));
    add(box, bar, list);
    if (!state.prompts.length) add(list, h('p', { class: 'empty' }, 'Здесь живут общие промпты проекта: колористика, детали, стиль, свет. Их удобно копировать в генерацию одной кнопкой.'));
    state.prompts.forEach(function (p) { add(list, promptEl(p)); });
  }
  function promptEl(p) {
    var kind = h('select', { class: 'k', onchange: function () { p.kind = kind.value; upd('prompts', { kind: p.kind }, p.id); } },
      Object.keys(PROMPT_KINDS).map(function (k) { return h('option', { value: k, text: PROMPT_KINDS[k], selected: k === p.kind }); }));
    var title = h('input', { class: 'fname', value: p.title, placeholder: 'Название, например «Тёплый рассвет»',
      oninput: edit(p, 'title', 'prompts') });
    var body = h('textarea', { class: 'pbody', rows: 3, value: p.body, placeholder: 'Текст промпта',
      oninput: edit(p, 'body', 'prompts') });

    return h('article', { class: 'prompt', 'data-id': p.id },
      h('div', { class: 'meta k' }, kind, h('span', { class: 'mute', text: p.updated_by || '' }),
        expander(body),
        h('button', { class: 'btn ghost k', onclick: function () { copy(body.value); } }, 'Копировать'),
        h('button', { class: 'x', text: '×', title: 'Удалить промпт', onclick: function () {
          if (!confirm('Удалить промпт?')) return;
          state.prompts.splice(state.prompts.indexOf(p), 1); renderTab(); updateCounts();
          sb.from('prompts').delete().eq('id', p.id).then(function (r) { if (r.error) fail(r.error); });
        } })),
      title, body);
  }
  function addPrompt(kind) {
    var last = state.prompts[state.prompts.length - 1];
    var row = { id: crypto.randomUUID(), project_id: state.project.id, kind: kind, title: '', body: '', pos: last ? last.pos + 1024 : 1024 };
    state.prompts.push(row); renderTab(); updateCounts();
    var t = $('.prompt[data-id="' + row.id + '"] input'); if (t) t.focus();
    ins('prompts', row).then(function (r) { if (r.error) fail(r.error); });
  }
  // a long prompt stays in a fixed window; "Развернуть" shows all of it
  function expander(ta) {
    var b = h('button', { class: 'btn ghost k', type: 'button', onclick: function () {
      var open = !ta.classList.contains('open');
      ta.classList.toggle('open', open);
      if (open) autosize(ta); else ta.style.height = '';
      b.textContent = open ? 'Свернуть' : 'Развернуть';
    } }, 'Развернуть');
    ta.addEventListener('input', function () { if (ta.classList.contains('open')) autosize(ta); });
    return b;
  }
  function copy(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Скопировано'); }, function () {
      var t = h('textarea', { value: text }); document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast('Скопировано');
    });
  }

  // ── cast & assets: characters, locations, props, details ──────────
  var EL_KINDS = { character: 'Персонажи', location: 'Локации', prop: 'Предметы', detail: 'Детали', vehicle: 'Транспорт', other: 'Другое' };
  var EL_ONE = { character: 'Персонаж', location: 'Локация', prop: 'Предмет', detail: 'Деталь', vehicle: 'Транспорт', other: 'Другое' };
  function elementById(id) { return state.elements.find(function (e) { return e.id === id; }); }
  function shotsWith(id) { return state.shots.filter(function (s) { return (s.element_ids || []).indexOf(id) >= 0; }); }

  function renderCast(box) {
    add(box, h('div', { class: 'row', style: { marginBottom: '20px' } }, Object.keys(EL_ONE).map(function (k) {
      return h('button', { class: 'btn ghost k', onclick: function () { addElement(k); } }, '+ ' + EL_ONE[k]);
    })));
    if (!state.elements.length) add(box, h('p', { class: 'empty' }, 'Добавьте персонажей, локации и предметы. Потом в шот-листе отмечайте, кто и что есть в каждом кадре.'));
    Object.keys(EL_KINDS).forEach(function (k) {
      var list = state.elements.filter(function (e) { return e.kind === k; });
      if (!list.length) return;
      add(box, h('div', { class: 'scene-h' }, h('b', { text: EL_KINDS[k] }), h('span', { class: 'k mute num', text: String(list.length) })),
        h('div', { class: 'els' }, list.map(elCard)));
    });
  }
  function elCard(e) {
    var cover = h('button', { class: 'cover' + (e.kind === 'character' ? ' tall' : ''), type: 'button', title: 'Открыть: референсы, обложка',
      onclick: function () { openElement(e.id); } }, h('span', { class: 'ph k', text: '+ референсы' }));
    var name = h('input', { class: 'fname', value: e.name, placeholder: EL_ONE[e.kind] + ': имя',
      oninput: edit(e, 'name', 'elements') });
    var desc = h('textarea', { class: 'note', rows: 2, value: e.description, placeholder: 'Описание',
      oninput: edit(e, 'description', 'elements') });
    var meta = h('div', { class: 'meta k' });
    var card = h('article', { class: 'el-card', 'data-id': e.id }, cover, name, desc, meta);
    card._update = function () {
      var c = elementById(e.id) || e;
      var files = elFiles(c.id), set = c.cover_path && files.some(function (a) { return a.path === c.cover_path; });
      var path = set ? c.cover_path : (files.find(function (a) { return a.kind === 'image'; }) || {}).path;
      setThumb(cover, path); $('.ph', cover).hidden = !!path;
      meta.textContent = '';
      add(meta, h('span', { class: 'mute num', text: shotsWith(c.id).length + ' в кадрах · ' + elFiles(c.id).length + ' реф.' }),
        c.prompt ? h('button', { class: 'btn ghost k', onclick: function () { copy(c.prompt); } }, 'Промпт') : null,
        h('button', { class: 'btn ghost k', onclick: function () { openElement(c.id); } }, 'Открыть'));
    };
    card._update();
    [desc].forEach(function (t) { t.addEventListener('input', function () { autosize(t); }); requestAnimationFrame(function () { autosize(t); }); });
    return card;
  }
  function addElement(kind) {
    var last = state.elements[state.elements.length - 1];
    var row = { id: crypto.randomUUID(), project_id: state.project.id, kind: kind, name: '', description: '', prompt: '', cover_path: null, pos: last ? last.pos + 1024 : 1024 };
    state.elements.push(row); renderTab(); updateCounts();
    var t = $('.el-card[data-id="' + row.id + '"] input'); if (t) t.focus();
    ins('elements', row).then(function (r) { if (r.error) fail(r.error); });
  }

  function delElement(e) {
    if (!confirm('Удалить «' + (e.name || EL_ONE[e.kind]) + '» вместе с референсами?')) return;
    closeCard();
    var paths = elFiles(e.id).map(function (a) { return a.path; }).filter(Boolean);
    state.assets = state.assets.filter(function (a) { return a.element_id !== e.id; });
    state.elements.splice(state.elements.indexOf(e), 1);
    shotsWith(e.id).forEach(function (s) {
      s.element_ids = s.element_ids.filter(function (x) { return x !== e.id; });
      upd('shots', { element_ids: s.element_ids }, s.id);
    });
    renderTab(); updateCounts();
    sb.from('elements').delete().eq('id', e.id).then(function (r) { if (r.error) fail(r.error); });
    if (paths.length) sb.storage.from('media').remove(paths);
  }

  // ── side card (dialog) for one shot or one asset ──────────────────
  var card = null;
  function closeCard() { if (card) { card.close(); card.remove(); card = null; } }
  function sheet(title, body) {
    closeCard();
    card = h('dialog', { class: 'card-dlg', id: 'card', onclose: function () { if (card) { card.remove(); card = null; } } },
      h('div', { class: 'slug k' }, h('span', { class: 'a' }, h('i', { class: 'cross', 'aria-hidden': 'true' }), title),
        h('button', { class: 'btn ghost k', onclick: closeCard }, 'Закрыть ✕')), body);
    document.body.appendChild(card); card.showModal();
    card.addEventListener('click', function (ev) { if (ev.target === card) closeCard(); });
  }

  function openShot(id) {
    var s = state.shots.find(function (x) { return x.id === id; }); if (!s) return;
    var sc = s.scene_id && state.blocks.find(function (b) { return b.id === s.scene_id; });
    var board = h('div', { class: 'img big', role: 'button', tabIndex: 0, 'data-drop': s.id, title: 'Картинка раскадровки: нажмите или перетащите',
      onclick: function () { s.image_path ? previewShot(s) : pickImage(s.id); } }, s.image_path ? null : h('span', { class: 'ph k', text: '+ раскадровка' }));
    setThumb(board, s.image_path);
    var desc = h('textarea', { class: 'note', rows: 2, value: s.description, placeholder: 'Что в кадре',
      oninput: edit(s, 'description', 'shots') });
    var body = h('div', { class: 'card-body' },
      h('div', { class: 'card-top' },
        h('div', null, h('div', { class: 'meta k' }, h('span', { class: 'mute', text: 'Раскадровка' }), h('button', { class: 'btn ghost k', onclick: function () { pickImage(s.id); } }, s.image_path ? 'Заменить' : 'Загрузить')), board),
        h('div', null,
          h('h2', { class: 'card-h', text: shotNo(s) }),
          sc ? h('p', { class: 'k', text: 'Сцена ' + sceneNo(sc.id) + ' · ' + (sc.text || '') }) : null,
          h('p', { class: 'k mute', text: [s.size, s.angle, s.movement, s.lens, s.duration ? s.duration + ' с' : ''].filter(Boolean).join(' · ') || 'Параметры — в шот-листе' }),
          desc,
          h('p', { class: 'k mute', style: { marginTop: '12px' }, text: 'Ассеты в кадре' }), elementChips(s, true))),
      h('div', { class: 'slug k', style: { marginTop: '24px' } }, h('span', { class: 'a' }, 'Результаты'), h('span', { class: 'mute', text: 'рендеры, генерации, видео · ★ отметьте финал' })),
      dropZone('Результат', { shot_id: s.id, section: 'result' }, 'image/*,video/*'),
      mediaGrid(function () { return shotFiles(s.id); }, { final: true, finalFirst: true, notePh: 'промпт / сид / версия', empty: 'Пока нет результатов.' }));
    sheet('Кадр ' + shotNo(s), body);
    requestAnimationFrame(function () { autosize(desc); });
  }

  function openElement(id) {
    var e = elementById(id); if (!e) return;
    var prompt = h('textarea', { class: 'pbody', rows: 3, value: e.prompt, placeholder: 'Промпт ассета: внешность, одежда, материалы…',
      oninput: edit(e, 'prompt', 'elements') });
    var kind = h('select', { class: 'k', onchange: function () { e.kind = kind.value; upd('elements', { kind: e.kind }, e.id); if (state.tab === 'cast') renderTab(); } },
      Object.keys(EL_ONE).map(function (k) { return h('option', { value: k, text: EL_ONE[k], selected: k === e.kind }); }));
    var used = shotsWith(e.id);
    var body = h('div', { class: 'card-body' },
      h('div', { class: 'row', style: { alignItems: 'center' } }, kind, h('b', { class: 'card-h', text: e.name || 'Без имени' })),
      e.description ? h('p', { class: 'mute', text: e.description }) : null,
      h('div', { class: 'meta k', style: { marginTop: '12px' } }, h('span', { text: 'Промпт' }), expander(prompt), h('button', { class: 'btn ghost k', onclick: function () { copy(prompt.value); } }, 'Копировать')),
      prompt,
      h('p', { class: 'k mute', style: { marginTop: '12px' }, text: used.length ? 'В кадрах: ' + used.map(shotNo).join(', ') : 'Пока ни в одном кадре' }),
      h('div', { class: 'slug k', style: { marginTop: '20px' } }, h('span', { class: 'a' }, 'Референсы'), h('span', { class: 'mute', text: 'листы персонажа, фото локации, материалы' })),
      dropZone('Референсы', { element_id: e.id, section: 'element' }, null),
      mediaGrid(function () { return elFiles(e.id); }, { compact: true, empty: 'Пока нет референсов.', cover: function (a) {
        e.cover_path = a.path; upd('elements', { cover_path: a.path }, e.id); toast('Обложка обновлена'); refreshMedia();
      } }),
      h('div', { style: { marginTop: '28px' } }, h('button', { class: 'btn ghost k', onclick: function () { delElement(e); } }, 'Удалить ассет')));
    sheet(EL_ONE[e.kind], body);

  }

  // chips of the assets in a shot, with a picker
  function elementChips(s, big) {
    var box = h('div', { class: 'elchips' + (big ? ' big' : '') });
    function draw() {
      box.textContent = '';
      (s.element_ids || []).forEach(function (id) {
        var e = elementById(id); if (!e) return;
        add(box, h('span', { class: 'elchip k', title: EL_ONE[e.kind] }, h('i', { class: 'dot-' + e.kind }), e.name || EL_ONE[e.kind]));
      });
      add(box, h('button', { class: 'elchip add k', type: 'button', title: 'Выбрать ассеты кадра', onclick: function (ev) { picker(s, ev.currentTarget, draw); } }, '+'));
    }
    draw();
    return box;
  }
  function picker(s, anchor, redraw) {
    var old = $('#picker'); if (old) old.remove();
    if (!state.elements.length) { toast('Сначала добавьте ассеты во вкладке «Ассеты»'); return; }
    var pop = h('div', { class: 'picker', id: 'picker' });
    Object.keys(EL_KINDS).forEach(function (k) {
      var list = state.elements.filter(function (e) { return e.kind === k; }); if (!list.length) return;
      add(pop, h('p', { class: 'k mute', text: EL_KINDS[k] }));
      list.forEach(function (e) {
        var cb = h('input', { type: 'checkbox', checked: (s.element_ids || []).indexOf(e.id) >= 0, onchange: function () {
          var ids = (s.element_ids || []).filter(function (x) { return x !== e.id; });
          if (cb.checked) ids.push(e.id);
          s.element_ids = ids; upd('shots', { element_ids: ids }, s.id); redraw();
        } });
        add(pop, h('label', null, cb, h('span', { text: e.name || EL_ONE[e.kind] })));
      });
    });
    document.body.appendChild(pop);
    var r = anchor.getBoundingClientRect();
    pop.style.left = Math.min(r.left, innerWidth - 260) + 'px';
    if (card) card.appendChild(pop);
    var ph = pop.offsetHeight;
    pop.style.top = (r.bottom + 6 + ph > innerHeight - 8 ? Math.max(8, r.top - 6 - ph) : r.bottom + 6) + 'px';
    setTimeout(function () {
      document.addEventListener('mousedown', function off(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('mousedown', off); } });
    }, 0);
  }

  // ── full-screen preview for pictures and videos ───────────────────
  function isVisual(a) { return a && (a.kind === 'image' || a.kind === 'video') && a.path; }
  function assetItem(a) { return { path: a.path, kind: a.kind, title: a.name + (a.is_final ? ' · ★ финал' : ''), note: a.note }; }
  function shotItems(s) {
    var out = [];
    if (s.image_path) out.push({ path: s.image_path, kind: 'image', title: shotNo(s) + ' · раскадровка' });
    shotFiles(s.id).filter(isVisual).sort(function (a, b) { return (b.is_final ? 1 : 0) - (a.is_final ? 1 : 0); })
      .forEach(function (a) { var it = assetItem(a); it.title = shotNo(s) + ' · ' + it.title; out.push(it); });
    return out;
  }
  function previewShot(s) {
    var items = shotItems(s);
    if (!items.length) return pickImage(s.id);
    lightbox(items, 0, [h('button', { class: 'btn k', onclick: function () { closeLb(); openShot(s.id); } }, 'Открыть кадр'),
      h('button', { class: 'btn ghost k', onclick: function () { closeLb(); pickImage(s.id); } }, s.image_path ? 'Заменить раскадровку' : 'Загрузить раскадровку')]);
  }
  var lb = null;
  function closeLb() { if (lb) { lb.close(); lb.remove(); lb = null; } }
  function lightbox(items, i, actions) {
    closeLb();
    var stage = h('div', { class: 'lb-stage' }), cap = h('div', { class: 'lb-cap k' });
    function show() {
      var it = items[i]; stage.textContent = '';
      var el = it.kind === 'video' ? h('video', { controls: true, autoplay: true, playsInline: true }) : h('img', { alt: it.title });
      add(stage, el);
      signed(it.path).then(function (u) { el.src = u; }).catch(fail);
      cap.textContent = '';
      add(cap, h('span', { text: it.title }), it.note ? h('span', { class: 'mute', text: it.note }) : null, h('span', { class: 'mute num', text: items.length > 1 ? (i + 1) + ' / ' + items.length : '' }));
    }
    function go(d) { i = (i + d + items.length) % items.length; show(); }
    lb = h('dialog', { class: 'lb', onclose: function () { if (lb) { lb.remove(); lb = null; } } },
      h('div', { class: 'lb-bar' }, cap, h('div', { class: 'row' }, actions || [], h('button', { class: 'btn ghost k', onclick: closeLb }, 'Закрыть ✕'))),
      stage,
      items.length > 1 ? h('button', { class: 'lb-nav prev', 'aria-label': 'Назад', onclick: function () { go(-1); } }, '←') : null,
      items.length > 1 ? h('button', { class: 'lb-nav next', 'aria-label': 'Дальше', onclick: function () { go(1); } }, '→') : null);
    lb.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); });
    lb.addEventListener('click', function (e) { if (e.target === lb || e.target === stage) closeLb(); });
    document.body.appendChild(lb); lb.showModal(); show();
  }

  // ── montage: shots in shot-list order, music from the library ─────
  // shot.edit    = { asset_id, in, out }  (asset_id 'board' = the storyboard picture)
  // project.edit = { music: [{ id, in, out, vol }], off: [asset ids left out] }
  var ed = { t: 0, playing: false, sel: null, scale: 30, start: 0, raf: 0 };
  var durs = {};           // path → seconds, read from the media itself
  var durWant = {};
  function mediaDur(path, kind) {
    if (path in durs) return durs[path];
    if (!durWant[path]) {
      durWant[path] = 1;
      signed(path).then(function (u) {
        var m = document.createElement(kind === 'audio' ? 'audio' : 'video'); m.preload = 'metadata'; m.muted = true;
        m.onloadedmetadata = function () { durs[path] = isFinite(m.duration) ? m.duration : 0; m.src = ''; drawEditSoon(); };
        m.src = u;
      }).catch(function () {});
    }
    return null;
  }
  function num(v, d) { v = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(v) ? v : d; }
  function assetById(id) { return state.assets.find(function (a) { return a.id === id; }); }
  function clipSource(s) {
    var e = s.edit || {};
    if (e.asset_id === 'board' && s.image_path) return { kind: 'image', path: s.image_path, label: 'раскадровка' };
    var a = e.asset_id && assetById(e.asset_id);
    if (isVisual(a)) return { kind: a.kind, path: a.path, label: a.name, asset: a };
    var f = shotFiles(s.id).filter(isVisual);
    a = f.find(function (x) { return x.is_final && x.kind === 'video'; }) || f.find(function (x) { return x.kind === 'video'; }) ||
      f.find(function (x) { return x.is_final; }) || f[0];
    if (a) return { kind: a.kind, path: a.path, label: a.name, asset: a };
    if (s.image_path) return { kind: 'image', path: s.image_path, label: 'раскадровка' };
    return { kind: 'none', path: null, label: 'нет картинки' };
  }
  function montage() {
    var clips = [], t = 0;
    groups().forEach(function (g) { g.shots.forEach(function (s) {
      if (s.status === 'cut') return;
      var src = clipSource(s), e = s.edit || {}, full = null, a = 0, b;
      if (src.kind === 'video') {
        full = mediaDur(src.path, 'video');
        a = Math.max(0, num(e.in, 0)); b = num(e.out, full == null ? a + num(s.duration, 3) : full);
        if (full != null) b = Math.min(b, full);
      } else b = Math.max(.5, num(s.duration, 3));
      var len = Math.max(.2, b - a);
      clips.push({ shot: s, src: src, in: a, out: b, len: len, full: full, start: t });
      t += len;
    }); });
    var pe = (state.project && state.project.edit) || {}, off = pe.off || [];
    var lib = libFiles('music').filter(function (a) { return a.kind === 'audio' && a.path; }).slice().reverse();
    var items = (pe.music || []).filter(function (m) { return lib.some(function (a) { return a.id === m.id; }); });
    lib.forEach(function (a) { if (off.indexOf(a.id) < 0 && !items.some(function (m) { return m.id === a.id; })) items.push({ id: a.id }); });
    var music = [], mt = 0;
    items.forEach(function (m) {
      var a = assetById(m.id), full = mediaDur(a.path, 'audio');
      var i0 = Math.max(0, num(m.in, 0)), o = num(m.out, full == null ? i0 + 30 : full);
      if (full != null) o = Math.min(o, full);
      var len = Math.max(.2, o - i0);
      music.push({ m: m, asset: a, in: i0, out: o, len: len, full: full, start: mt, vol: num(m.vol, .8) });
      mt += len;
    });
    return { clips: clips, music: music, total: Math.max(t, 0), musicTotal: mt };
  }
  function saveMusic(list, off) {
    var pe = Object.assign({}, state.project.edit || {});
    pe.music = list.map(function (x) { var o = { id: x.m.id }; ['in', 'out', 'vol'].forEach(function (k) { if (x.m[k] != null) o[k] = x.m[k]; }); return o; });
    if (off) pe.off = off;
    saveProject({ edit: pe });
  }
  function saveClip(s, patch) {
    s.edit = Object.assign({}, s.edit || {}, patch);
    Object.keys(s.edit).forEach(function (k) { if (s.edit[k] == null) delete s.edit[k]; });
    upd('shots', { edit: s.edit }, s.id);
  }
  function fmtT(t) { t = Math.max(0, t); var m = Math.floor(t / 60), sec = t - m * 60; return (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1); }

  var edBox = null, edVideo = null, edImg = null, edAudio = null, edEmpty = null, edTime = null, edPlay = null, edTracks = null, edCap = null;
  function renderEdit(box) {
    stopPlay();
    edVideo = h('video', { playsInline: true, preload: 'auto' });
    edImg = h('img', { alt: '' });
    edAudio = h('audio', { preload: 'auto' });
    edEmpty = h('div', { class: 'ed-empty k' });
    edCap = h('div', { class: 'ed-cap k num' });
    edTime = h('span', { class: 'k num' });
    edPlay = h('button', { class: 'btn solid k', onclick: togglePlay }, '▶ Смотреть');
    var zoom = h('input', { type: 'range', min: 8, max: 120, value: ed.scale, 'aria-label': 'Масштаб', oninput: function () { ed.scale = +zoom.value; drawEdit(); } });
    var musicIn = h('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: true, onchange: function () { uploadFiles([].slice.call(musicIn.files), { section: 'music' }); musicIn.value = ''; } });
    edTracks = h('div', { class: 'ed-tracks' });
    edBox = h('div', { class: 'ed' },
      h('div', { class: 'ed-top' },
        h('div', { class: 'ed-stage' }, edImg, edVideo, edEmpty, edCap),
        h('div', { class: 'ed-side' },
          h('p', { class: 'mute' }, 'Кадры встают сюда сами в порядке шот-листа. Берётся видео со ★, если его нет, то любое видео кадра, потом картинка. Музыка из Библиотеки подтягивается сама.'),
          h('div', { class: 'row', style: { alignItems: 'center' } }, edPlay, h('button', { class: 'btn ghost k', onclick: function () { seek(0); } }, '⏮'), edTime),
          h('label', { class: 'k mute ed-zoom' }, 'Масштаб', zoom),
          h('button', { class: 'btn ghost k', onclick: function () { musicIn.click(); } }, '+ Музыка'), musicIn, edAudio)),
      edTracks, h('div', { class: 'ed-insp', id: 'insp' }));
    add(box, edBox);
    edVideo.addEventListener('ended', function () { if (ed.playing) tick(); });
    drawEdit();
    seek(Math.min(ed.t, montage().total));
  }
  var drawTimer = 0;
  function drawEditSoon() { clearTimeout(drawTimer); drawTimer = setTimeout(drawEdit, 120); }
  function drawEdit() {
    if (state.tab !== 'edit' || !edTracks || !document.body.contains(edTracks)) return;
    var insBusy = busyIn('#insp');
    var mo = montage(), sc = ed.scale, W = Math.max(mo.total, mo.musicTotal, 10) + 4;
    edTracks.textContent = '';
    var ruler = h('div', { class: 'ed-ruler', style: { width: W * sc + 'px' } });
    var step = sc >= 60 ? 1 : sc >= 25 ? 2 : sc >= 12 ? 5 : 10;
    for (var x = 0; x <= W; x += step) add(ruler, h('span', { class: 'k num', style: { left: x * sc + 'px' }, text: fmtT(x).replace(/\.0$/, '') }));
    ruler.addEventListener('pointerdown', function (e) { var r = ruler.getBoundingClientRect(); seek((e.clientX - r.left) / sc); });
    var vt = h('div', { class: 'ed-track video', style: { width: W * sc + 'px' } });
    if (!mo.clips.length) add(vt, h('span', { class: 'k mute ed-hint', text: 'Добавьте кадры в шот-лист' }));
    mo.clips.forEach(function (c, idx) {
      var el = h('div', { class: 'clip k' + (ed.sel === c.shot.id ? ' sel' : '') + (c.src.kind === 'video' ? ' vid' : c.src.kind === 'none' ? ' none' : ''), draggable: true,
        style: { left: c.start * sc + 'px', width: Math.max(4, c.len * sc - 2) + 'px' }, title: shotNo(c.shot) + ' · ' + c.src.label + ' · ' + c.len.toFixed(1) + ' с',
        onclick: function () { ed.sel = c.shot.id; seek(c.start + .01); drawEdit(); } },
        h('b', { class: 'num', text: shotNo(c.shot) }), h('span', { class: 'num', text: c.len.toFixed(1) + 'с' }));
      var thumb = c.src.kind === 'image' ? c.src.path : c.shot.image_path;
      if (thumb) setThumb(el, thumb);
      el.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/x-shot', c.shot.id); e.dataTransfer.effectAllowed = 'move'; });
      el.addEventListener('dragover', function (e) { if (e.dataTransfer.types.indexOf('text/x-shot') >= 0) { e.preventDefault(); el.classList.add('over'); } });
      el.addEventListener('dragleave', function () { el.classList.remove('over'); });
      el.addEventListener('drop', function (e) {
        e.preventDefault(); el.classList.remove('over');
        var id = e.dataTransfer.getData('text/x-shot'); if (!id || id === c.shot.id) return;
        var r = el.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
        placeShot(id, c.shot.id, after);
      });
      add(vt, el);
    });
    var at = h('div', { class: 'ed-track audio', style: { width: W * sc + 'px' } });
    if (!mo.music.length) add(at, h('span', { class: 'k mute ed-hint', text: 'Музыка: загрузите трек кнопкой «+ Музыка» или в Библиотеке' }));
    mo.music.forEach(function (m) {
      add(at, h('div', { class: 'clip aud k' + (ed.sel === 'm:' + m.m.id ? ' sel' : ''), style: { left: m.start * sc + 'px', width: Math.max(4, m.len * sc - 2) + 'px' }, title: m.asset.name,
        onclick: function () { ed.sel = 'm:' + m.m.id; seek(m.start + .01); drawEdit(); } }, h('b', { text: '♪ ' + m.asset.name }), h('span', { class: 'num', text: m.len.toFixed(1) + 'с' })));
    });
    var head = h('div', { class: 'ed-head', id: 'playhead', style: { left: ed.t * sc + 'px' } });
    var inner = h('div', { class: 'ed-inner', style: { width: W * sc + 'px' } }, ruler, h('div', { class: 'ed-lane' }, h('span', { class: 'k ed-lbl', text: 'Видео' }), vt), h('div', { class: 'ed-lane' }, h('span', { class: 'k ed-lbl', text: 'Музыка' }), at), head);
    add(edTracks, inner);
    if (!insBusy) drawInspector(mo);
    else { var ib = $('#insp'); if (ib && !ib._wait) { ib._wait = 1; ib.addEventListener('focusout', function f() { setTimeout(function () { if (!busyIn('#insp')) { ib._wait = 0; ib.removeEventListener('focusout', f); drawInspector(montage()); } }, 0); }); } }
    updateCounts();
    if (!ed.playing) showFrame(mo, false);
  }

  // move shot `id` before/after shot `refId`; the shot list follows
  function placeShot(id, refId, after) {
    var s = state.shots.find(function (x) { return x.id === id; }), ref = state.shots.find(function (x) { return x.id === refId; });
    if (!s || !ref) return;
    var same = state.shots.filter(function (x) { return x.scene_id === ref.scene_id && x.id !== id; });
    var i = same.indexOf(ref), a = after ? ref : same[i - 1], b = after ? same[i + 1] : ref;
    var moved = s.scene_id !== ref.scene_id;
    s.scene_id = ref.scene_id; s.pos = between(a && a.pos, b && b.pos);
    state.shots.sort(function (x, y) { return x.pos - y.pos; });
    upd('shots', { scene_id: s.scene_id, pos: s.pos }, s.id);
    if (moved) toast('Кадр перенесён в ' + (ref.scene_id ? 'сцену ' + sceneNo(ref.scene_id) : '«без сцены»'));
    ed.sel = s.id; drawEdit();
  }
  function nudge(s, d) {
    var list = montage().clips.map(function (c) { return c.shot; }), i = list.indexOf(s), j = i + d;
    if (i < 0 || j < 0 || j >= list.length) return;
    placeShot(s.id, list[j].id, d > 0);
  }
  // split the selected clip at the playhead: the shot gets a twin with the second half
  function splitAt(c) {
    var local = c.in + (ed.t - c.start);
    if (local <= c.in + .1 || local >= c.out - .1) return toast('Поставьте плейхед внутрь выбранного клипа');
    var s = c.shot, same = state.shots.filter(function (x) { return x.scene_id === s.scene_id; }), nx = same[same.indexOf(s) + 1];
    var twin = Object.assign({}, s, { id: crypto.randomUUID(), pos: between(s.pos, nx && nx.pos), element_ids: (s.element_ids || []).slice(),
      description: s.description, edit: { asset_id: c.src.asset ? c.src.asset.id : (c.src.kind === 'image' ? 'board' : null), in: +local.toFixed(2), out: c.full != null || c.src.kind === 'video' ? +c.out.toFixed(2) : null } });
    delete twin.created_at; delete twin.updated_at; delete twin.updated_by;
    if (c.src.kind !== 'video') { var l1 = +(local - c.in).toFixed(1), l2 = +(c.out - local).toFixed(1); s.duration = String(l1); twin.duration = String(l2); upd('shots', { duration: s.duration }, s.id); delete twin.edit.in; delete twin.edit.out; }
    else saveClip(s, { out: +local.toFixed(2), asset_id: c.src.asset ? c.src.asset.id : null });
    Object.keys(twin.edit).forEach(function (k) { if (twin.edit[k] == null) delete twin.edit[k]; });
    state.shots.push(twin); state.shots.sort(function (x, y) { return x.pos - y.pos; });
    ins('shots', twin).then(function (r) { if (r.error) fail(r.error); });
    ed.sel = twin.id; drawEdit(); toast('Разрезано: ' + shotNo(s) + ' и ' + shotNo(twin));
  }

  function rangeRow(label, val, max, onset) {
    var n = h('input', { class: 'field num', type: 'number', step: '0.1', min: 0, max: max != null ? max.toFixed(2) : null, value: (+val).toFixed(1), style: { width: '90px', minHeight: '32px' } });
    var r = max != null ? h('input', { type: 'range', min: 0, max: max, step: .05, value: val }) : null;
    var save = debounce(function (v) { onset(v); }, 350);
    n.addEventListener('input', function () { var v = num(n.value, 0); if (r) r.value = v; save(v); });
    if (r) r.addEventListener('input', function () { n.value = (+r.value).toFixed(1); save(+r.value); });
    return h('label', { class: 'ed-rng k' }, h('span', { class: 'mute', text: label }), r, n);
  }
  function drawInspector(mo) {
    var box = $('#insp'); if (!box) return;
    box.textContent = '';
    var c = mo.clips.find(function (x) { return x.shot.id === ed.sel; });
    var m = !c && ed.sel && mo.music.find(function (x) { return 'm:' + x.m.id === ed.sel; });
    if (c) {
      var s = c.shot, opts = [];
      if (s.image_path) opts.push({ id: 'board', kind: 'image', path: s.image_path, name: 'раскадровка' });
      shotFiles(s.id).filter(isVisual).forEach(function (a) { opts.push({ id: a.id, kind: a.kind, path: a.path, name: a.name, fin: a.is_final }); });
      var cur = c.src.asset ? c.src.asset.id : (c.src.kind === 'image' ? 'board' : null);
      var up = h('input', { type: 'file', accept: 'video/*,image/*', hidden: true, onchange: function () {
        uploadFiles([].slice.call(up.files), { shot_id: s.id, section: 'result' }, function (row) { saveClip(s, { asset_id: row.id, in: null, out: null }); drawEdit(); }); up.value = '';
      } });
      add(box,
        h('div', { class: 'slug k' }, h('span', { class: 'a' }, h('i', { class: 'cross', 'aria-hidden': 'true' }), 'Кадр ' + shotNo(s)),
          h('span', { class: 'mute', text: (s.description || '').slice(0, 80) })),
        h('div', { class: 'row', style: { alignItems: 'center', margin: '10px 0' } },
          h('button', { class: 'btn ghost k', onclick: function () { nudge(s, -1); } }, '← Раньше'),
          h('button', { class: 'btn ghost k', onclick: function () { nudge(s, 1); } }, 'Позже →'),
          h('button', { class: 'btn ghost k', onclick: function () { splitAt(c); } }, '✂ Разрезать по плейхеду'),
          h('button', { class: 'btn ghost k', onclick: function () { openShot(s.id); } }, 'Открыть кадр'),
          h('button', { class: 'btn ghost k mute', title: 'Статус «Вырезан»: кадр уйдёт из монтажа, но останется в шот-листе', onclick: function () {
            s.status = 'cut'; upd('shots', { status: 'cut' }, s.id); ed.sel = null; drawEdit(); toast('Кадр убран из монтажа (статус «Вырезан»)');
          } }, 'Убрать из монтажа')),
        c.src.kind === 'video'
          ? h('div', { class: 'row' },
              rangeRow('Начало, с', c.in, c.full, function (v) { saveClip(s, { in: v, asset_id: cur === 'board' ? null : cur }); drawEdit(); }),
              rangeRow('Конец, с', c.out, c.full, function (v) { saveClip(s, { out: v, asset_id: cur === 'board' ? null : cur }); drawEdit(); }),
              h('span', { class: 'k mute', style: { alignSelf: 'center' }, text: c.full != null ? 'исходник ' + c.full.toFixed(1) + ' с' : 'читаю длину…' }))
          : h('div', { class: 'row' }, rangeRow('Длительность, с', c.len, null, function (v) { s.duration = String(v); upd('shots', { duration: s.duration }, s.id); drawEdit(); })),
        h('p', { class: 'k mute', style: { margin: '14px 0 6px' }, text: 'Заменить: что показывать в этом кадре' }),
        h('div', { class: 'ed-pick' }, opts.map(function (o) {
          var b = h('button', { class: 'ed-opt k' + (o.id === cur ? ' on' : ''), title: o.name, onclick: function () { saveClip(s, { asset_id: o.id, in: null, out: null }); drawEdit(); } },
            h('span', { class: 'num', text: (o.fin ? '★ ' : '') + (o.kind === 'video' ? '▶ видео' : 'фото') }));
          if (o.kind === 'image') setThumb(b, o.path);
          return b;
        }), h('button', { class: 'ed-opt add k', onclick: function () { up.click(); } }, '+ новое видео'), up));
    } else if (m) {
      var mo2 = mo.music, idx = mo2.indexOf(m);
      var swap = h('select', { class: 'k', onchange: function () {
        var other = mo2.find(function (x) { return x.m.id === swap.value; });
        var list = mo2.slice(); var nm = { m: { id: swap.value } };
        if (other) list.splice(list.indexOf(other), 1);
        list[list.indexOf(m)] = nm; ed.sel = 'm:' + swap.value; saveMusic(list); drawEdit();
      } }, libFiles('music').filter(function (a) { return a.kind === 'audio'; }).map(function (a) { return h('option', { value: a.id, text: a.name, selected: a.id === m.m.id }); }));
      add(box,
        h('div', { class: 'slug k' }, h('span', { class: 'a' }, h('i', { class: 'cross', 'aria-hidden': 'true' }), 'Музыка'), h('span', { class: 'mute', text: m.asset.name })),
        h('div', { class: 'row', style: { alignItems: 'center', margin: '10px 0' } },
          h('span', { class: 'k mute', text: 'Трек' }), swap,
          h('button', { class: 'btn ghost k', onclick: function () { if (idx > 0) { var l = mo2.slice(); l.splice(idx, 1); l.splice(idx - 1, 0, m); saveMusic(l); drawEdit(); } } }, '← Раньше'),
          h('button', { class: 'btn ghost k', onclick: function () { if (idx < mo2.length - 1) { var l = mo2.slice(); l.splice(idx, 1); l.splice(idx + 1, 0, m); saveMusic(l); drawEdit(); } } }, 'Позже →'),
          h('button', { class: 'btn ghost k mute', onclick: function () {
            var l = mo2.filter(function (x) { return x !== m; }); var off = ((state.project.edit || {}).off || []).concat([m.m.id]);
            ed.sel = null; saveMusic(l, off); drawEdit(); toast('Трек убран из монтажа, в Библиотеке он остался');
          } }, 'Убрать из монтажа')),
        h('div', { class: 'row' },
          rangeRow('Начало, с', m.in, m.full, function (v) { m.m.in = v; saveMusic(mo2); drawEdit(); }),
          rangeRow('Конец, с', m.out, m.full, function (v) { m.m.out = v; saveMusic(mo2); drawEdit(); }),
          rangeRow('Громкость', m.vol, 1, function (v) { m.m.vol = v; saveMusic(mo2); if (edAudio) edAudio.volume = v; })));
      var offList = ((state.project.edit || {}).off || []).map(assetById).filter(Boolean);
      if (offList.length) add(box, h('p', { class: 'k mute', style: { marginTop: '12px' } }, 'Вернуть: ', offList.map(function (a) {
        return h('button', { class: 'btn ghost k', onclick: function () { var pe = state.project.edit || {}; saveMusic(mo2, (pe.off || []).filter(function (x) { return x !== a.id; })); drawEdit(); } }, '+ ' + a.name);
      })));
    } else add(box, h('p', { class: 'k mute', text: 'Выберите клип на дорожке: его можно обрезать, разрезать, двигать и заменить. Клипы можно перетаскивать мышкой.' }));
  }

  // playback: one clock, the video and the music follow it
  function seek(t) {
    var mo = montage();
    ed.t = Math.max(0, Math.min(t, Math.max(mo.total, mo.musicTotal)));
    if (ed.playing) ed.start = performance.now() - ed.t * 1000;
    showFrame(mo, ed.playing);
  }
  function togglePlay() { if (ed.playing) stopPlay(); else startPlay(); }
  function startPlay() {
    var mo = montage(); if (!mo.clips.length && !mo.music.length) return;
    if (ed.t >= Math.max(mo.total, mo.musicTotal) - .05) ed.t = 0;
    ed.playing = true; ed.start = performance.now() - ed.t * 1000;
    if (edPlay) edPlay.textContent = '❚❚ Пауза';
    cancelAnimationFrame(ed.raf); ed.raf = requestAnimationFrame(tick);
  }
  function stopPlay() {
    ed.playing = false; cancelAnimationFrame(ed.raf);
    if (edVideo) edVideo.pause(); if (edAudio) edAudio.pause();
    if (edPlay) edPlay.textContent = '▶ Смотреть';
  }
  function tick() {
    if (!ed.playing) return;
    if (!edBox || !document.body.contains(edBox)) return stopPlay();
    var mo = montage();
    ed.t = (performance.now() - ed.start) / 1000;
    if (ed.t >= Math.max(mo.total, mo.musicTotal)) { ed.t = Math.max(mo.total, mo.musicTotal); showFrame(mo, false); return stopPlay(); }
    showFrame(mo, true);
    ed.raf = requestAnimationFrame(tick);
  }
  function syncMedia(el, path, local, play, vol) {
    if (!path) { el.pause(); el.hidden = true; el.dataset.path = ''; return; }
    el.hidden = false;
    if (vol != null) el.volume = Math.max(0, Math.min(1, vol));
    if (el.dataset.path !== path) {
      el.dataset.path = path; el.dataset.ready = '';
      signed(path).then(function (u) {
        if (el.dataset.path !== path) return;
        el.src = u;
        el.onloadedmetadata = function () { el.dataset.ready = '1'; el.currentTime = local; if (ed.playing) el.play().catch(function () {}); };
      });
      return;
    }
    if (!el.dataset.ready) return;
    if (Math.abs(el.currentTime - local) > (play ? .3 : .04)) el.currentTime = local;
    if (play && el.paused) el.play().catch(function () {});
    if (!play && !el.paused) el.pause();
  }
  function showFrame(mo, play) {
    if (!edVideo) return;
    var ph = $('#playhead'); if (ph) ph.style.left = ed.t * ed.scale + 'px';
    if (edTime) edTime.textContent = fmtT(ed.t) + ' / ' + fmtT(Math.max(mo.total, mo.musicTotal));
    var c = mo.clips.find(function (x) { return ed.t >= x.start && ed.t < x.start + x.len; }) || (ed.t >= mo.total && mo.clips.length && !play ? mo.clips[mo.clips.length - 1] : null);
    edCap.textContent = c ? shotNo(c.shot) + ' · ' + c.src.label : '';
    if (c && c.src.kind === 'video') {
      edImg.hidden = true; edEmpty.hidden = true;
      syncMedia(edVideo, c.src.path, Math.min(c.out - .01, c.in + (ed.t - c.start)), play, 1);
    } else {
      syncMedia(edVideo, null);
      if (c && c.src.path) {
        edEmpty.hidden = true; edImg.hidden = false;
        if (edImg.dataset.path !== c.src.path) { edImg.dataset.path = c.src.path; var p = c.src.path; signed(p).then(function (u) { if (edImg.dataset.path === p) edImg.src = u; }); }
      } else { edImg.hidden = true; edEmpty.hidden = false; edEmpty.textContent = c ? shotNo(c.shot) + ' · нет картинки' : (mo.clips.length ? 'конец' : 'Монтаж пуст: добавьте кадры в шот-лист'); }
    }
    var m = mo.music.find(function (x) { return ed.t >= x.start && ed.t < x.start + x.len; });
    if (m) syncMedia(edAudio, m.asset.path, m.in + (ed.t - m.start), play, m.vol); else syncMedia(edAudio, null);
  }
  document.addEventListener('keydown', function (e) {
    if (state.tab !== 'edit' || !edBox || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || card || lb) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  });
  window.addEventListener('hashchange', function () { if (state.tab !== 'edit') stopPlay(); });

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
