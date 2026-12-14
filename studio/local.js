/* knji.art/studio — режим «без сервера».
   Повторяет ту часть клиента Supabase, которой пользуется app.js, но хранит всё в браузере (IndexedDB).
   Пароль проверяется прямо на странице (PBKDF2), поэтому это лёгкий замок, а не защита:
   код сайта открыт, и данные в любом случае лежат только на этом устройстве.
   Как только в config.js появятся адрес и ключ Supabase, app.js переключится на общую базу сам. */
(function () {
  'use strict';
  var cfg = window.KNJI_APPS || {};
  if (cfg.supabaseUrl && cfg.supabaseAnonKey) return;

  var TABLES = ['projects', 'script_blocks', 'shots', 'assets', 'elements', 'prompts'];
  var data = { projects: [], script_blocks: [], shots: [], assets: [], elements: [], prompts: [] };
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open('knji-apps', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('tables'); r.result.createObjectStore('files'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function idb(store, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(store, mode), st = tx.objectStore(store), out = fn(st);
        tx.oncomplete = function () { res(out && 'result' in out ? out.result : undefined); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  var loaded = null;
  function load() {
    if (loaded) return loaded;
    loaded = Promise.all(TABLES.map(function (t) {
      return idb('tables', 'readonly', function (st) { return st.get(t); }).then(function (v) { data[t] = v || []; });
    }));
    return loaded;
  }
  function persist(t) { return idb('tables', 'readwrite', function (st) { st.put(data[t], t); }); }

  // other tabs of the same browser see changes live
  var bc = 'BroadcastChannel' in window ? new BroadcastChannel('knji-apps') : null;
  var listeners = [];
  function emit(table, eventType, row, old) {
    var ev = { table: table, eventType: eventType, new: row || {}, old: old || {} };
    listeners.forEach(function (l) { l(ev); });
    if (bc) bc.postMessage(ev);
  }
  if (bc) bc.onmessage = function (m) {
    var ev = m.data, arr = data[ev.table];
    // keep this tab's copy in step, then tell the app
    loaded = null; load().then(function () { listeners.forEach(function (l) { l(ev); }); });
    void arr;
  };

  function now() { return new Date().toISOString(); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  var DEFAULTS = {
    projects: function () { return { title: 'Без названия', logline: '', format: 'short', edit: {}, created_by: '', created_at: now(), updated_at: now() }; },
    script_blocks: function () { return { kind: 'action', text: '', updated_by: '', updated_at: now() }; },
    assets: function () { return { kind: 'doc', name: '', path: null, url: null, mime: '', size: 0, note: '', section: 'files', shot_id: null, element_id: null, is_final: false, updated_by: '', created_at: now(), updated_at: now() }; },
    elements: function () { return { kind: 'character', name: '', description: '', prompt: '', cover_path: null, updated_by: '', created_at: now(), updated_at: now() }; },
    prompts: function () { return { kind: 'color', title: '', body: '', updated_by: '', created_at: now(), updated_at: now() }; },
    shots: function () { return { scene_id: null, size: '', angle: '', movement: '', lens: '', description: '', duration: '', status: 'plan', image_path: null, element_ids: [], edit: {}, updated_by: '', updated_at: now() }; }
  };

  function Query(table) { this.t = table; this.op = 'select'; this.filters = []; this.ord = null; this.one = 0; this.ret = false; }
  Query.prototype.select = function () { if (this.op !== 'select') this.ret = true; return this; };
  Query.prototype.eq = function (c, v) { this.filters.push([c, v]); return this; };
  Query.prototype.order = function (c, o) { this.ord = [c, !o || o.ascending !== false]; return this; };
  Query.prototype.single = function () { this.one = 1; return this; };
  Query.prototype.maybeSingle = function () { this.one = 2; return this; };
  Query.prototype.insert = function (rows) { this.op = 'insert'; this.rows = Array.isArray(rows) ? rows : [rows]; return this; };
  Query.prototype.update = function (p) { this.op = 'update'; this.patch = p; return this; };
  Query.prototype.delete = function () { this.op = 'delete'; return this; };
  Query.prototype.then = function (ok, bad) { return this.run().then(ok, bad); };
  Query.prototype.match = function (r) { return this.filters.every(function (f) { return r[f[0]] === f[1]; }); };
  Query.prototype.run = function () {
    var q = this, t = q.t;
    if (!session) return Promise.resolve({ data: null, error: { message: 'not signed in' } });
    return load().then(function () {
      var arr = data[t], out;
      if (q.op === 'select') {
        out = arr.filter(q.match, q);
        if (q.ord) { var c = q.ord[0], asc = q.ord[1]; out.sort(function (a, b) { return (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1); }); }
        return finish(clone(out));
      }
      if (q.op === 'insert') {
        out = q.rows.map(function (r) {
          var row = Object.assign(DEFAULTS[t](), { id: r.id || crypto.randomUUID() }, clone(r));
          arr.push(row); return row;
        });
        return persist(t).then(function () { out.forEach(function (r) { emit(t, 'INSERT', clone(r)); }); return finish(clone(out)); });
      }
      if (q.op === 'update') {
        out = arr.filter(q.match, q);
        out.forEach(function (r) { Object.assign(r, clone(q.patch)); r.updated_at = now(); });
        return persist(t).then(function () { out.forEach(function (r) { emit(t, 'UPDATE', clone(r)); }); return finish(clone(out)); });
      }
      out = arr.filter(q.match, q);
      data[t] = arr.filter(function (r) { return out.indexOf(r) < 0; });
      var also = [];
      if (t === 'projects') out.forEach(function (p) {
        ['script_blocks', 'shots', 'assets', 'elements', 'prompts'].forEach(function (c) {
          var gone = data[c].filter(function (r) { return r.project_id === p.id; });
          data[c] = data[c].filter(function (r) { return r.project_id !== p.id; });
          gone.forEach(function (r) { if (r.image_path) also.push(r.image_path); if (r.path) also.push(r.path); });
          persist(c);
        });
      });
      if (t === 'shots' || t === 'elements') {
        var key = t === 'shots' ? 'shot_id' : 'element_id';
        var gone = data.assets.filter(function (a) { return out.some(function (r) { return r.id === a[key]; }); });
        if (gone.length) {
          data.assets = data.assets.filter(function (a) { return gone.indexOf(a) < 0; });
          gone.forEach(function (a) { if (a.path) also.push(a.path); });
          persist('assets').then(function () { gone.forEach(function (a) { emit('assets', 'DELETE', null, { id: a.id }); }); });
        }
      }
      if (t === 'elements') data.shots.forEach(function (s) { if (s.element_ids && s.element_ids.some(function (id) { return out.some(function (e) { return e.id === id; }); })) s.element_ids = s.element_ids.filter(function (id) { return !out.some(function (e) { return e.id === id; }); }); });
      if (t === 'script_blocks') data.shots.forEach(function (s) { if (out.some(function (b) { return b.id === s.scene_id; })) s.scene_id = null; });
      if (also.length) storageApi.from('media').remove(also);
      return Promise.all([persist(t), persist('shots')]).then(function () {
        out.forEach(function (r) { emit(t, 'DELETE', null, { id: r.id }); });
        return finish(null);
      });
    }).catch(function (e) { return { data: null, error: { message: String(e && e.message || e) } }; });
    function finish(rows) {
      if (!q.one) return { data: q.op === 'select' || q.ret ? rows : null, error: null };
      if (!rows || !rows.length) return q.one === 2 ? { data: null, error: null } : { data: null, error: { message: 'not found' } };
      return { data: rows[0], error: null };
    }
  };

  // ── images: blobs in IndexedDB, shown through object URLs ──
  var urls = {};
  var storageApi = {
    from: function () {
      return {
        upload: function (path, file) { return idb('files', 'readwrite', function (st) { st.put(file, path); }).then(function () { return { data: { path: path }, error: null }; }); },
        remove: function (paths) {
          paths.forEach(function (p) { if (urls[p]) { URL.revokeObjectURL(urls[p]); delete urls[p]; } });
          return idb('files', 'readwrite', function (st) { paths.forEach(function (p) { st.delete(p); }); }).then(function () { return { data: null, error: null }; });
        },
        createSignedUrl: function (path) {
          if (urls[path]) return Promise.resolve({ data: { signedUrl: urls[path] }, error: null });
          return idb('files', 'readonly', function (st) { return st.get(path); }).then(function (b) {
            if (!b) return { data: null, error: { message: 'no file' } };
            urls[path] = URL.createObjectURL(b);
            return { data: { signedUrl: urls[path] }, error: null };
          });
        }
      };
    }
  };

  // ── password ──
  var SKEY = 'knji-apps-session';
  var session = sessionStorage.getItem(SKEY) || localStorage.getItem(SKEY) ? { user: { id: 'team', email: 'team' } } : null;
  var authCbs = [];
  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function check(password) {
    var p = cfg.localPassword || {};
    if (!p.salt || !p.hash) return Promise.resolve(false);
    var salt = Uint8Array.from(atob(p.salt), function (c) { return c.charCodeAt(0); });
    return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (k) { return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: p.iterations || 210000 }, k, 256); })
      .then(function (bits) { return b64(bits) === p.hash; });
  }
  var auth = {
    getSession: function () { return Promise.resolve({ data: { session: session }, error: null }); },
    onAuthStateChange: function (cb) { authCbs.push(cb); setTimeout(function () { cb('INITIAL_SESSION', session); }, 0); return { data: { subscription: { unsubscribe: function () {} } } }; },
    signInWithPassword: function (o) {
      return check(o.password).then(function (ok) {
        if (!ok) return { data: null, error: { message: 'bad password', status: 400 } };
        localStorage.setItem(SKEY, '1');
        session = { user: { id: 'team', email: 'team' } };
        authCbs.forEach(function (cb) { cb('SIGNED_IN', session); });
        return { data: { session: session }, error: null };
      });
    },
    signOut: function () {
      localStorage.removeItem(SKEY); sessionStorage.removeItem(SKEY); session = null;
      authCbs.forEach(function (cb) { cb('SIGNED_OUT', null); });
      return Promise.resolve({ error: null });
    }
  };

  // ── "realtime" for app.js ──
  function channel() {
    var subs = [], fn;
    var ch = {
      on: function (_, f, cb) { subs.push([f, cb]); return ch; },
      subscribe: function (st) {
        fn = function (ev) {
          subs.forEach(function (s) {
            var f = s[0];
            if (f.table !== ev.table) return;
            if (f.event !== '*' && f.event !== ev.eventType) return;
            if (f.filter) {
              var m = f.filter.match(/^(\w+)=eq\.(.+)$/), r = ev.eventType === 'DELETE' ? null : ev.new;
              if (m && r && String(r[m[1]]) !== m[2]) return;
            }
            s[1](ev);
          });
        };
        listeners.push(fn);
        if (st) setTimeout(function () { st('SUBSCRIBED'); }, 0);
        return ch;
      },
      _off: function () { listeners = listeners.filter(function (l) { return l !== fn; }); }
    };
    return ch;
  }

  // ── export / import of everything as one file ──
  function blobToData(b) { return new Promise(function (res) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.readAsDataURL(b); }); }
  function exportAll() {
    return load().then(function () {
      var paths = data.shots.map(function (s) { return s.image_path; }).concat(data.assets.map(function (a) { return a.path; })).filter(Boolean);
      return Promise.all(paths.map(function (p) {
        return idb('files', 'readonly', function (st) { return st.get(p); }).then(function (b) { return b ? blobToData(b).then(function (d) { return [p, d]; }) : null; });
      })).then(function (files) {
        return { app: 'knji-studio', version: 1, exported_at: now(), tables: clone(data), files: Object.fromEntries(files.filter(Boolean)) };
      });
    });
  }
  function importAll(obj) {
    if (!obj || obj.app !== 'knji-studio') return Promise.reject(new Error('Это не файл студии'));
    return load().then(function () {
      TABLES.forEach(function (t) {
        (obj.tables[t] || []).forEach(function (row) {
          var i = data[t].findIndex(function (r) { return r.id === row.id; });
          if (i < 0) data[t].push(row);
          else if ((row.updated_at || '') >= (data[t][i].updated_at || '')) data[t][i] = row;
        });
      });
      var files = Object.keys(obj.files || {});
      return Promise.all(files.map(function (p) {
        return fetch(obj.files[p]).then(function (r) { return r.blob(); }).then(function (b) { return idb('files', 'readwrite', function (st) { st.put(b, p); }); });
      })).then(function () { return Promise.all(TABLES.map(persist)); });
    });
  }

  window.KNJI_LOCAL = { exportAll: exportAll, importAll: importAll };
  window.supabase = {
    createClient: function () {
      return {
        local: true,
        auth: auth,
        from: function (t) { return new Query(t); },
        storage: storageApi,
        channel: channel,
        removeChannel: function (ch) { if (ch && ch._off) ch._off(); }
      };
    }
  };
})();
