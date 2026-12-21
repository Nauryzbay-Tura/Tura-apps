/* TURA — дерево прогресса по всем направлениям.
 * Ветви — направления, узлы — уровни и пороги шкал по порядку. Узел открыт, если критерий выполнен
 * хотя бы в одной оценке, тесте модуля или отчёте модуля. Узлы, которых не было на первой оценке,
 * отмечаются как новые за курс. Первый закрытый узел ветви — ближайшая цель.
 */
(function (root) {
  'use strict';

  function byDate(a, b) { return String(a.date || '').localeCompare(String(b.date || '')); }
  function isoOfTs(ts) { if (!ts) return null; var d = new Date(ts); return root.TuraCore ? root.TuraCore.iso(d) : d.toISOString().slice(0, 10); }
  function firstDate(list, fn) {
    var hit = null;
    list.forEach(function (x) { if (fn(x) && (!hit || String(x.date) < hit)) hit = x.date; });
    return hit;
  }

  function ctxFor(patient) {
    var C = root.TuraCore;
    var md = C ? C.moduleData(patient.id) : {};
    var as = (patient.assessments || []).slice().sort(byDate);
    var reports = patient.reports || {};
    var motionTests = (md.motion && md.motion.tests) || [];
    var neg = md.neglect || {};
    var negCbs = (neg.cbs || []).map(function (c) { return { date: isoOfTs(c.ts), total: c.total, who: c.who }; }).filter(function (c) { return c.total != null; });
    var negTests = (neg.tests || []).map(function (t) { return { date: isoOfTs(t.ts), coc: t.r ? t.r.coc : null }; });
    var vor = md.vor || {};
    var vorBpm = (vor.sessions || []).map(function (s) { return { date: isoOfTs(s.ts), bpm: s.bpm }; });
    if (vor.rx && vor.rx.bpm && vor.rx.setAt) vorBpm.push({ date: isoOfTs(vor.rx.setAt), bpm: vor.rx.bpm });
    var handStages = [];
    as.forEach(function (x) { if (x.result && x.result.handStage) handStages.push({ date: x.date, stage: x.result.handStage }); });
    if (md.hand && md.hand.stage) handStages.push({ date: (patient.handStageDate || (as.length ? as[as.length - 1].date : null) || (C ? C.iso() : null)), stage: md.hand.stage });
    return { as: as, base: as[0] || null, last: as[as.length - 1] || null, reports: reports, motionTests: motionTests, negCbs: negCbs, negTests: negTests, vorBpm: vorBpm, handStages: handStages, md: md };
  }

  function A(fn) { return function (c) { return firstDate(c.as, function (x) { return x.result && fn(x.result); }); }; }
  function MT(type, fn) { return function (c) { return firstDate(c.motionTests, function (t) { return t.type === type && t.v && fn(t.v); }); }; }
  function REP(mod, lv) { return function (c) { return firstDate(c.reports[mod] || [], function (r) { return (r.level || 0) >= lv; }); }; }
  function any() { var fs = [].slice.call(arguments); return function (c) { var best = null; fs.forEach(function (f) { var d = f(c); if (d && (!best || d < best)) best = d; }); return best; }; }

  var STAGE_ORDER = { trace: 0, grip: 1, fingers: 2, raised: 3 };

  var BRANCHES = [
    { id: 'life', t: 'Независимость в быту', domain: null, nodes: [
      { id: 'b21', t: 'Бартел 21+', d: 'Выраженная, но не полная зависимость', f: A(function (r) { return r.barthel != null && r.barthel >= 21; }) },
      { id: 'b61', t: 'Бартел 61+', d: 'Умеренная зависимость', f: A(function (r) { return r.barthel != null && r.barthel >= 61; }) },
      { id: 'b91', t: 'Бартел 91+', d: 'Лёгкая зависимость', f: A(function (r) { return r.barthel != null && r.barthel >= 91; }) },
      { id: 'b100', t: 'Бартел 100', d: 'Независим в быту', f: A(function (r) { return r.barthel === 100; }) }
    ] },
    { id: 'move', t: 'Ходьба и равновесие', domain: 'motion', nodes: [
      { id: 'm2', t: 'Сидит', d: 'М2: сидит без опоры, пересаживается с помощью', f: A(function (r) { return r.Mreal >= 2; }) },
      { id: 'm3', t: 'Встаёт', d: 'М3: встаёт со стула с опорой', f: A(function (r) { return r.Mreal >= 3; }) },
      { id: 'sts15', t: '5 вставаний ≤ 15 с', d: '5xSTS не дольше 15 секунд', f: MT('sts5', function (v) { return v.t5 != null && v.t5 <= 15; }) },
      { id: 'm4', t: 'Ходит с опорой', d: 'М4: ходит по квартире с тростью, ходунками или за руку', f: A(function (r) { return r.Mreal >= 4; }) },
      { id: 'w04', t: 'Скорость ≥ 0,4 м/с', d: 'Ходьба 10 м: передвижение по дому', f: MT('walk10', function (v) { return v.speed != null && v.speed >= 0.4; }) },
      { id: 'tug', t: 'TUG < 13,5 с', d: '«Встань и иди» быстрее порога риска падений', f: MT('tug', function (v) { return v.total != null && v.total < 13.5; }) },
      { id: 'm5', t: 'Ходит сам', d: 'М5: самостоятельная ходьба по квартире', f: A(function (r) { return r.Mreal >= 5; }) },
      { id: 'w08', t: 'Скорость ≥ 0,8 м/с', d: 'Ходьба 10 м: передвижение по улице', f: MT('walk10', function (v) { return v.speed != null && v.speed >= 0.8; }) }
    ] },
    { id: 'arm', t: 'Рука', domain: 'motion', nodes: [
      { id: 'r2', t: 'Плечо и локоть', d: 'Р2: активные движения в плече и локте', f: A(function (r) { return r.R >= 2; }) },
      { id: 'fm23', t: 'Фугл-Мейер ≥ 23', d: 'Появляется ловкость', f: A(function (r) { return r.fma != null && r.fma >= 23; }) },
      { id: 'r3', t: 'Захват', d: 'Р3: сжимает предмет', f: A(function (r) { return r.R >= 3; }) },
      { id: 'fm32', t: 'Фугл-Мейер ≥ 32', d: 'Ограниченная ловкость', f: A(function (r) { return r.fma != null && r.fma >= 32; }) },
      { id: 'arm90', t: 'Подъём руки ≥ 90°', d: 'Эталон руки в Motion: рука до уровня плеча', f: MT('arm', function (v) { return v.max != null && v.max >= 90; }) },
      { id: 'r4', t: 'Рука помогает в быту', d: 'Р4: придерживает тарелку, держит чашку', f: A(function (r) { return r.R >= 4; }) },
      { id: 'fm48', t: 'Фугл-Мейер ≥ 48', d: 'Заметная ловкость', f: A(function (r) { return r.fma != null && r.fma >= 48; }) },
      { id: 'fm53', t: 'Фугл-Мейер ≥ 53', d: 'Почти полная ловкость', f: A(function (r) { return r.fma != null && r.fma >= 53; }) }
    ] },
    { id: 'hand', t: 'Кисть', domain: 'hand', nodes: [
      { id: 'grip', t: 'Сжатие', d: 'Сжимает кисть', f: function (c) { return firstDate(c.handStages, function (s) { return STAGE_ORDER[s.stage] >= 1; }); } },
      { id: 'fingers', t: 'Разгибание пальцев', d: 'Разжимает пальцы, отпускает предмет', f: function (c) { return firstDate(c.handStages, function (s) { return STAGE_ORDER[s.stage] >= 2; }); } },
      { id: 'raised', t: 'Кисть на весу', d: 'Держит кисть разогнутой без опоры', f: function (c) { return firstDate(c.handStages, function (s) { return STAGE_ORDER[s.stage] >= 3; }); } }
    ] },
    { id: 'neglect', t: 'Внимание к стороне', domain: 'neglect', nodes: [
      { id: 'cbs20', t: 'CBS ≤ 20', d: 'Неглект не выше умеренного', f: any(A(function (r) { return r.domains.neglect && r.domains.neglect.on && r.cbs != null && r.cbs <= 20; }), function (c) { return firstDate(c.negCbs, function (x) { return x.total <= 20; }); }) },
      { id: 'cbs10', t: 'CBS ≤ 10', d: 'Лёгкий неглект', f: function (c) { return firstDate(c.negCbs.concat(c.as.filter(function (x) { return x.result && x.result.cbs != null; }).map(function (x) { return { date: x.date, total: x.result.cbs }; })), function (x) { return x.total <= 10; }); } },
      { id: 'coc', t: 'Поиск по центру', d: 'Тест вычёркивания: центр в пределах ±0,08', f: function (c) { return firstDate(c.negTests, function (t) { return t.coc != null && Math.abs(t.coc) <= 0.08; }); } },
      { id: 'cbs0', t: 'Без неглекта в быту', d: 'CBS 0 по наблюдению куратора', f: function (c) { return firstDate(c.negCbs.concat(c.as.filter(function (x) { return x.result && x.result.cbs != null; }).map(function (x) { return { date: x.date, total: x.result.cbs }; })), function (x) { return x.total === 0; }); } }
    ] },
    { id: 'vor', t: 'Взор и головокружение', domain: 'vor', nodes: [
      { id: 'v40', t: 'Темп 40', d: 'VOR×1: 40 поворотов в минуту без усиления симптомов', f: function (c) { return firstDate(c.vorBpm, function (x) { return x.bpm >= 40; }); } },
      { id: 'v60', t: 'Темп 60', d: 'VOR×1: 60 поворотов в минуту', f: function (c) { return firstDate(c.vorBpm, function (x) { return x.bpm >= 60; }); } },
      { id: 'v80', t: 'Темп 80', d: 'VOR×1: 80 ударов в минуту', f: function (c) { return firstDate(c.vorBpm, function (x) { return x.bpm >= 80; }); } },
      { id: 'v100', t: 'Темп 100', d: 'VOR×1: 100 ударов в минуту', f: function (c) { return firstDate(c.vorBpm, function (x) { return x.bpm >= 100; }); } },
      { id: 'v120', t: 'Темп 120', d: 'VOR×1: 120 ударов в минуту', f: function (c) { return firstDate(c.vorBpm, function (x) { return x.bpm >= 120; }); } },
      { id: 'nodizzy', t: 'Без головокружения', d: 'Переоценка: нет головокружения при движениях', f: A(function (r) { return r.domains.vor && !r.domains.vor.on; }), afterBase: true }
    ] },
    { id: 'speech', t: 'Общение', domain: 'phrase', nodes: [
      { id: 'p1', t: 'Отвечает да / нет', d: 'Smart Phrase: ответ на панели или в режиме собеседника', f: REP('phrase', 1) },
      { id: 'p2', t: 'Выбирает из картинок', d: 'Выбор из 2–4 картинок', f: REP('phrase', 2) },
      { id: 'p3', t: 'Сообщает нужду', d: 'Фраза из одной картинки, карта тела или шкала чувств', f: REP('phrase', 3) },
      { id: 'p4', t: 'Фраза из 2 картинок', d: 'Озвученная фраза из двух символов', f: REP('phrase', 4) },
      { id: 'p5', t: 'Фраза из 3+ картинок', d: 'Озвученная фраза из трёх и более символов', f: REP('phrase', 5) }
    ] },
    { id: 'cog', t: 'Память и мышление', domain: 'cog', nodes: [
      { id: 'c2', t: 'Лёгкий уровень', d: 'Средний уровень тренажёров ≈ 2', f: REP('cog', 2) },
      { id: 'c3', t: 'Средний уровень', d: 'Средний уровень тренажёров ≈ 3', f: REP('cog', 3) },
      { id: 'c4', t: 'Продвинутый', d: 'Средний уровень тренажёров ≈ 4', f: REP('cog', 4) },
      { id: 'c5', t: 'Максимальный', d: 'Средний уровень тренажёров ≈ 5', f: REP('cog', 5) },
      { id: 'or3', t: 'Ориентирован полностью', d: 'Переоценка: год, месяц и место — 3 из 3', f: A(function (r) { return r.cog && r.cog.orientation === 3; }), afterBase: true }
    ] },
    { id: 'face', t: 'Лицо', domain: 'face', nodes: [
      { id: 'f2', t: 'Уголок рта двигается', d: 'Симметрия улыбки ≥ 25%', f: REP('face', 2) },
      { id: 'f3', t: 'Половина движения', d: 'Симметрия ≥ 50%', f: REP('face', 3) },
      { id: 'f4', t: 'Почти ровная улыбка', d: 'Симметрия ≥ 75%', f: REP('face', 4) },
      { id: 'f5', t: 'Симметричная улыбка', d: 'Симметрия ≥ 90%', f: REP('face', 5) }
    ] },
    { id: 'diet', t: 'Питание', domain: 'diet', nodes: [
      { id: 'd1', t: 'Анкета питания', d: 'Анкета заполнена, рассчитаны нормы', f: REP('diet', 1) },
      { id: 'd2', t: 'Первый день цели', d: 'Белок и вода ≥ 80% нормы', f: REP('diet', 2) },
      { id: 'd3', t: '3 дня подряд', d: 'Цель дня 3 дня подряд', f: REP('diet', 3) },
      { id: 'd4', t: '7 дней подряд', d: 'Цель дня неделю подряд', f: REP('diet', 4) },
      { id: 'd5', t: '10 дней курса', d: 'Цель дня все 10 дней', f: REP('diet', 5) }
    ] }
  ];

  function build(patient) {
    var c = ctxFor(patient);
    var lastR = c.last && c.last.result;
    var baseDate = c.base ? c.base.date : null;
    // что уже было на первой оценке: все данные не позже её даты
    var upTo = function (list) { return baseDate ? list.filter(function (x) { return x.date && x.date <= baseDate; }) : []; };
    var baseCtx = { as: c.base ? [c.base] : [], reports: {}, motionTests: upTo(c.motionTests), negCbs: upTo(c.negCbs), negTests: upTo(c.negTests), vorBpm: upTo(c.vorBpm), handStages: upTo(c.handStages).slice(0, 1) };
    Object.keys(c.reports).forEach(function (k) { baseCtx.reports[k] = upTo(c.reports[k]); });
    var branches = BRANCHES.map(function (b) {
      var nodes = b.nodes.map(function (n) {
        // узлы «после переоценки» считаются только по повторным оценкам
        var date = n.afterBase ? n.f(Object.assign({}, c, { as: c.as.slice(1) })) : n.f(c);
        var isNew = !!(date && baseDate && c.as.length && (date > baseDate || (!n.afterBase && !n.f(baseCtx))));
        return { id: n.id, t: n.t, d: n.d, done: !!date, date: date, isNew: isNew };
      });
      var nextSet = false;
      nodes.forEach(function (n) { n.state = n.done ? 'done' : !nextSet ? (nextSet = true, 'next') : 'locked'; });
      var onNow = !b.domain || (lastR && lastR.domains && lastR.domains[b.domain] && lastR.domains[b.domain].on);
      var hasData = nodes.some(function (n) { return n.done; });
      return { id: b.id, t: b.t, domain: b.domain, on: !!onNow, show: !!(onNow || hasData), nodes: nodes,
        doneCount: nodes.filter(function (n) { return n.done; }).length, newCount: nodes.filter(function (n) { return n.isNew; }).length };
    });
    return { branches: branches, base: c.base, last: c.last, ctx: c };
  }

  // Таблица «день 1 — сейчас»
  function compare(patient) {
    var c = ctxFor(patient);
    var rows = [];
    var b = c.base && c.base.result, l = c.last && c.last.result;
    function row(t, f, fmt, better) {
      var v0 = b ? f(b) : null, v1 = l && c.as.length > 1 ? f(l) : null;
      if (v0 == null && v1 == null) return;
      var trend = v0 != null && v1 != null && v0 !== v1 ? (better(v1, v0) ? 'up' : 'down') : null;
      rows.push({ t: t, a: v0 == null ? '—' : fmt(v0), b: v1 == null ? '—' : fmt(v1), trend: trend });
    }
    var id = function (x) { return String(x).replace('.', ','); };
    var hi = function (x, y) { return x > y; }, lo = function (x, y) { return x < y; };
    row('Ходьба, уровень М', function (r) { return r.Mreal; }, function (v) { return 'М' + v; }, hi);
    row('Рука, уровень Р', function (r) { return r.R; }, function (v) { return 'Р' + v; }, hi);
    row('Бартел', function (r) { return r.barthel; }, id, hi);
    row('Фугл-Мейер, рука', function (r) { return r.fma; }, id, hi);
    var ashRank = { '0': 0, '1': 1, '1+': 2, '2': 3, '3': 4, '4': 5 };
    row('Ашворт, локоть', function (r) { return r.ashworth && r.ashworth.elbow != null ? ashRank[r.ashworth.elbow] : null; }, function (v) { return Object.keys(ashRank).filter(function (k) { return ashRank[k] === v; })[0]; }, lo);
    row('CBS (неглект)', function (r) { return r.cbs != null ? r.cbs : null; }, id, lo);
    row('Мини-Ког', function (r) { return r.cog ? r.cog.miniCog : null; }, id, hi);
    row('Ориентировка', function (r) { return r.cog ? r.cog.orientation : null; }, id, hi);
    // тесты Motion: день 1 и день 10
    function mt(type, key, t, fmt, better) {
      var list = c.motionTests.filter(function (x) { return x.type === type && x.v && x.v[key] != null; });
      var d1 = list.filter(function (x) { return x.day === 1; })[0] || list[0];
      var d10 = list.filter(function (x) { return x.day === 10; }).slice(-1)[0] || (list.length > 1 ? list[list.length - 1] : null);
      if (!d1 && !d10) return;
      var v0 = d1 ? d1.v[key] : null, v1 = d10 && d10 !== d1 ? d10.v[key] : null;
      rows.push({ t: t, a: v0 == null ? '—' : fmt(v0), b: v1 == null ? '—' : fmt(v1), trend: v0 != null && v1 != null && v0 !== v1 ? (better(v1, v0) ? 'up' : 'down') : null });
    }
    var sec = function (v) { return id(Math.round(v * 10) / 10) + ' с'; };
    mt('sts5', 't5', '5 вставаний со стула', sec, lo);
    mt('tug', 'total', '«Встань и иди»', sec, lo);
    mt('walk10', 'speed', 'Скорость ходьбы', function (v) { return id(Math.round(v * 100) / 100) + ' м/с'; }, hi);
    mt('arm', 'max', 'Подъём руки', function (v) { return Math.round(v) + '°'; }, hi);
    return rows;
  }

  root.TuraTree = { BRANCHES: BRANCHES, build: build, compare: compare };
})(typeof window !== 'undefined' ? window : this);
