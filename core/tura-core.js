/* TURA Core — общий профиль пациента для всех модулей TURA.
 *
 * Все приложения TURA лежат на одном адресе, поэтому делят одно хранилище браузера (localStorage).
 * Ядро хранит список пациентов, оценки, программу курса и отчёты модулей в ключе 'tura-core-v1'.
 *
 * Модули, рассчитанные на одного пациента (Неглект, VOR×1, Диетолог, Smart Phrase, Когнитив, Лицо),
 * продолжают хранить данные в своём ключе. Когда инструктор переключает пациента, ядро откладывает
 * эти ключи в 'tura-core-stash:<id>' и достаёт ключи нового пациента. Motion и Кисть хранят много
 * пациентов сами: ядро только добавляет туда пациента с тем же id и делает его текущим.
 *
 * Подключение в модуле:
 *   <script src="../core/tura-core.js"></script>
 *   const pt = window.TuraCore ? TuraCore.attach('diet') : null;   // {id, name, side, ...} или null
 *   TuraCore.report('diet', {level: 2, label: 'Неделя без сладкого', metrics: {streak: 7}});
 *
 * Данные не покидают телефон.
 */
(function (root) {
  'use strict';
  var KEY = 'tura-core-v1';
  var STASH = 'tura-core-stash:';

  // Модули: папка, ключи хранилища (для переключения пациента), название и направление
  var MODULES = {
    motion:  { path: 'motion/',  title: 'TURA Motion',   sub: 'Ходьба, равновесие и рука по камере', domain: 'move',  multi: true, keys: ['tura-motion-v1'] },
    hand:    { path: 'hand/',    title: 'TURA Кисть',    sub: 'Игры для кисти по камере',            domain: 'hand',  multi: true, keys: ['tura-motion-v1'] },
    neglect: { path: 'neglect/', title: 'Неглект',       sub: 'Внимание к игнорируемой стороне',      domain: 'neglect', keys: ['tura_neglect_v0'] },
    vor:     { path: 'vor1/',    title: 'VOR×1',         sub: 'Стабилизация взора, головокружение',   domain: 'vor',   keys: ['tura_vor1_v0', 'tura_vor1_draft'] },
    phrase:  { path: 'phrase/',  title: 'Smart Phrase',  sub: 'Общение при афазии',                   domain: 'speech', keys: ['tura-phrase-v1'] },
    cog:     { path: 'cognitive/', title: 'Когнитив',    sub: 'Память, внимание, мышление',           domain: 'cog',   keys: ['tura-cog-v1'] },
    face:    { path: 'face/',    title: 'Лицо',          sub: 'Мимика при парезе лица',               domain: 'face',  keys: ['tura-face-v1'] },
    diet:    { path: 'diet/',    title: 'Диетолог',      sub: 'Питание и ежедневная привычка',        domain: 'diet',  keys: ['tura-diet-v1'] }
  };
  var SWAP_KEYS = [];
  Object.keys(MODULES).forEach(function (m) { if (!MODULES[m].multi) SWAP_KEYS = SWAP_KEYS.concat(MODULES[m].keys); });

  function ls() { try { return root.localStorage; } catch (e) { return null; } }
  function read(k) { var s = ls(); if (!s) return null; try { var v = s.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } }
  function readRaw(k) { var s = ls(); if (!s) return null; try { return s.getItem(k); } catch (e) { return null; } }
  function writeRaw(k, v) { var s = ls(); if (!s) return false; try { if (v == null) s.removeItem(k); else s.setItem(k, v); return true; } catch (e) { return false; } }
  function write(k, obj) { return writeRaw(k, JSON.stringify(obj)); }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(isoStr, n) { var p = isoStr.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return iso(d); }
  function dayDiff(a, b) { var pa = a.split('-'), pb = b.split('-'); return Math.round((new Date(+pb[0], +pb[1] - 1, +pb[2]) - new Date(+pa[0], +pa[1] - 1, +pa[2])) / 864e5); }
  function uid(p) { return (p || 'p') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var memory = null;
  function fresh() { return { v: 1, current: null, patients: {}, order: [] }; }
  function load() {
    var d = read(KEY) || memory;
    if (!d || typeof d !== 'object' || !d.patients) d = fresh();
    if (!Array.isArray(d.order)) d.order = Object.keys(d.patients);
    return d;
  }
  var state = load();
  function save() { if (!write(KEY, state)) memory = state; emit(); }
  var listeners = [];
  function emit() { listeners.forEach(function (f) { try { f(state); } catch (e) { } }); }

  function normPatient(p) {
    p.assessments = Array.isArray(p.assessments) ? p.assessments : [];
    p.reports = p.reports && typeof p.reports === 'object' ? p.reports : {};
    p.program = p.program || null;
    p.done = p.done && typeof p.done === 'object' ? p.done : {};
    return p;
  }

  // ---------- Переключение пациента в модулях «на одного пациента» ----------
  function stashCurrent(id) {
    if (!id) return;
    var bag = {};
    SWAP_KEYS.forEach(function (k) { var v = readRaw(k); if (v != null) bag[k] = v; });
    writeRaw(STASH + id, JSON.stringify(bag));
  }
  function restore(id) {
    var bag = read(STASH + id) || {};
    SWAP_KEYS.forEach(function (k) { writeRaw(k, bag[k] == null ? null : bag[k]); });
    writeRaw(STASH + id, null);
  }

  // Имя и сторона пациента в данных модулей
  function syncModules(p) {
    if (!p) return;
    // Motion и Кисть: общий список пациентов
    var m = read('tura-motion-v1');
    if (m && m.patients) {
      var mp = m.patients[p.id];
      if (!mp) mp = m.patients[p.id] = { id: p.id, name: p.name, side: p.side || 'L', start: p.courseStart || iso(), tests: [], dose: {}, sessions: [], baseline: {} };
      mp.name = p.name; mp.side = p.side || mp.side; if (p.courseStart) mp.start = p.courseStart;
      if (p.handStage && !mp.handStage) mp.handStage = p.handStage;
      m.current = p.id;
      write('tura-motion-v1', m);
    } else {
      var mp2 = { id: p.id, name: p.name, side: p.side || 'L', start: p.courseStart || iso(), tests: [], dose: {}, sessions: [], baseline: {} };
      if (p.handStage) mp2.handStage = p.handStage;
      var pats = {}; pats[p.id] = mp2;
      write('tura-motion-v1', { current: p.id, patients: pats });
    }
    // Неглект: имя и игнорируемая сторона (обычно совпадает со стороной пареза)
    var n = read('tura_neglect_v0');
    if (n && n.cfg) { n.cfg.patient = p.name; if (p.neglectSide || p.side) n.cfg.side = p.neglectSide || p.side; write('tura_neglect_v0', n); }
    else if (p.neglectSide || p.side) write('tura_neglect_v0', { cfg: { patient: p.name, side: p.neglectSide || p.side } });
    // VOR×1: имя в назначении
    // VOR×1: имя в назначении. Стартовое назначение по тяжести из оценки ставится, только пока
    // специалист не сохранил своё назначение и тренировок ещё не было.
    var v = read('tura_vor1_v0') || { sessions: [], tests: [] };
    v.rx = v.rx || {};
    v.rx.patient = p.name;
    var preset = p.vor && p.vor.preset;
    var untouched = !v.rx.setAt && !(Array.isArray(v.sessions) && v.sessions.length);
    if (preset && untouched) {
      ['bpm', 'maxBpm', 'setSec', 'maxSetSec', 'sets', 'restSec', 'bg', 'size', 'pos', 'dist', 'auto', 'gentle'].forEach(function (k) { v.rx[k] = preset[k]; });
      v.rx.presetTier = preset.tier;
    }
    write('tura_vor1_v0', v);
  }

  var api = {
    MODULES: MODULES,
    iso: iso, addDays: addDays, dayDiff: dayDiff, uid: uid,

    state: function () { return state; },
    reload: function () { state = load(); return state; },
    onChange: function (f) { listeners.push(f); },

    list: function () {
      return state.order.map(function (id) { return state.patients[id]; }).filter(Boolean).map(normPatient);
    },
    get: function (id) { var p = state.patients[id]; return p ? normPatient(p) : null; },
    current: function () { return state.current ? api.get(state.current) : null; },

    create: function (data) {
      var id = uid('p');
      var p = normPatient(Object.assign({ id: id, name: 'Пациент', side: 'L', created: iso(), courseStart: iso() }, data || {}, { id: id }));
      // данные модулей текущего пациента откладываем, у нового пациента модули начинают с нуля
      if (state.current) stashCurrent(state.current);
      SWAP_KEYS.forEach(function (k) { writeRaw(k, null); });
      state.patients[id] = p; state.order.unshift(id); state.current = id;
      save(); syncModules(p);
      return p;
    },
    update: function (id, patch) {
      var p = state.patients[id]; if (!p) return null;
      Object.assign(p, patch || {}); save();
      if (id === state.current) syncModules(p);
      return normPatient(p);
    },
    remove: function (id) {
      if (!state.patients[id]) return;
      if (state.current === id) {
        SWAP_KEYS.forEach(function (k) { writeRaw(k, null); });
        state.current = null;
      } else writeRaw(STASH + id, null);
      var m = read('tura-motion-v1'); if (m && m.patients && m.patients[id]) { delete m.patients[id]; if (m.current === id) m.current = Object.keys(m.patients)[0] || null; write('tura-motion-v1', m); }
      delete state.patients[id]; state.order = state.order.filter(function (x) { return x !== id; });
      save();
    },
    select: function (id) {
      if (!state.patients[id]) return null;
      if (state.current !== id) {
        if (state.current && state.patients[state.current]) stashCurrent(state.current);
        restore(id);
        state.current = id; save();
      }
      var p = api.get(id); syncModules(p); return p;
    },

    // Вызывается модулем при открытии. ?pt=<id> в адресе выбирает пациента.
    attach: function (module) {
      var id = null;
      try { id = new URLSearchParams(root.location.search).get('pt'); } catch (e) { }
      var p = id && state.patients[id] ? api.select(id) : api.current();
      if (p) { syncModules(p); api.backBar(module, p); }
      return p;
    },

    // Отчёт модуля о результате: уровень, метрики, подпись.
    report: function (module, data) {
      var p = api.current(); if (!p) return false;
      var list = p.reports[module] = p.reports[module] || [];
      var r = Object.assign({ date: iso(), ts: Date.now() }, data || {});
      list.push(r); if (list.length > 300) list.splice(0, list.length - 300);
      save(); return true;
    },
    reports: function (p, module) { return (p && p.reports && p.reports[module]) || []; },

    // Отметка «сделано» по блоку программы
    markDone: function (pid, day, blockId, val) {
      var p = state.patients[pid]; if (!p) return;
      p.done = p.done || {};
      var k = day + ':' + blockId;
      if (val === false) delete p.done[k]; else p.done[k] = Date.now();
      save();
    },

    moduleUrl: function (module, base) {
      var m = MODULES[module]; if (!m) return '#';
      var p = api.current();
      return (base || '') + m.path + (p ? '?pt=' + encodeURIComponent(p.id) : '');
    },

    // Данные модулей для дерева прогресса (только чтение). Для текущего пациента — живые ключи,
    // для остальных — отложенные.
    moduleData: function (pid) {
      var isCur = pid === state.current;
      var bag = isCur ? null : (read(STASH + pid) || {});
      function get(k) { if (isCur) return read(k); try { return bag[k] ? JSON.parse(bag[k]) : null; } catch (e) { return null; } }
      var out = {};
      var m = read('tura-motion-v1');
      var mp = m && m.patients ? m.patients[pid] : null;
      if (mp) {
        var tests = Array.isArray(mp.tests) ? mp.tests : [];
        var sess = Array.isArray(mp.sessions) ? mp.sessions : [];
        out.motion = {
          tests: tests,
          sessions: sess.filter(function (s) { return !/^k_/.test(s.ex || ''); }),
          games: mp.games || {}
        };
        out.hand = {
          stage: mp.handStage || null,
          sessions: sess.filter(function (s) { return /^k_/.test(s.ex || ''); }),
          games: mp.hand || {}
        };
      }
      var n = get('tura_neglect_v0');
      if (n) out.neglect = { levels: n.levels || {}, tests: n.tests || [], cbs: n.cbs || [], sessions: n.sessions || [] };
      var v = get('tura_vor1_v0');
      if (v) out.vor = { rx: v.rx || {}, sessions: v.sessions || [], tests: v.tests || [] };
      return out;
    },

    // Узкая полоса «← TURA» сверху страницы модуля
    backBar: function (module, p) {
      var doc = root.document; if (!doc || !doc.body || doc.getElementById('tura-core-bar')) return;
      if (root.self !== root.top) return;
      var bar = doc.createElement('a');
      bar.id = 'tura-core-bar';
      bar.href = '../#/patient';
      bar.setAttribute('aria-label', 'Вернуться в TURA: программа пациента');
      bar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:calc(6px + env(safe-area-inset-top,0px)) 14px 6px;background:#0B6E6E;color:#fff;font:600 14px/1.3 Manrope,system-ui,sans-serif;text-decoration:none;position:relative;z-index:50';
      bar.innerHTML = '<span aria-hidden="true">←</span><span>TURA</span><span style="opacity:.8;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">· ' +
        String(p.name).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }) + '</span>';
      doc.body.insertBefore(bar, doc.body.firstChild);
    }
  };

  // Первый запуск: перенести пациентов, которые уже есть в Motion/Кисти, Неглекте и VOR×1
  api.migrate = function () {
    if (state.migrated) return 0;
    var added = 0;
    var m = read('tura-motion-v1');
    if (m && m.patients) Object.keys(m.patients).forEach(function (id) {
      var mp = m.patients[id]; if (!mp || mp.example || state.patients[id]) return;
      state.patients[id] = normPatient({ id: id, name: mp.name || 'Пациент', side: mp.side || 'L', created: iso(), courseStart: mp.start || iso(), handStage: mp.handStage || null, imported: 'motion' });
      state.order.push(id); added++;
    });
    var n = read('tura_neglect_v0');
    var v = read('tura_vor1_v0');
    var single = (n && n.cfg && n.cfg.patient) || (v && v.rx && v.rx.patient);
    if (single && !(n && n.demo)) {
      // данные Неглекта и VOR×1 привязываем к пациенту с тем же именем или к новому
      var match = null;
      Object.keys(state.patients).forEach(function (id) { if (state.patients[id].name === single) match = id; });
      if (!match) {
        match = uid('p');
        state.patients[match] = normPatient({ id: match, name: single, side: (n && n.cfg && n.cfg.side) || 'L', created: iso(), courseStart: iso(), imported: 'neglect' });
        state.order.push(match); added++;
      }
      state.current = match;
    } else if (!state.current && state.order.length) state.current = state.order[0];
    state.migrated = true;
    save();
    return added;
  };

  root.TuraCore = api;
})(typeof window !== 'undefined' ? window : this);
