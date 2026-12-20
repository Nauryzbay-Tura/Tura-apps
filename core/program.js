/* TURA — построение программы курса по общей оценке.
 * 10 дней: день 1 — оценка и исходные тесты, дни 2–9 — тренировка, день 5 — короткая проверка,
 * день 10 — повторные тесты и переоценка. Минуты делятся между модулями по тяжести нарушений;
 * если всё не помещается, менее срочные модули чередуются через день.
 * Инструктор может выключить модуль или поменять минуты (overrides), программа пересобирается.
 */
(function (root) {
  'use strict';
  var COURSE = 10;
  var BASE_MIN = { motion: 15, hand: 10, neglect: 10, vor: 6, phrase: 10, cog: 10, face: 6, diet: 5 };
  var ORDER = ['motion', 'hand', 'neglect', 'phrase', 'cog', 'vor', 'face', 'diet'];

  var MOTION_EX = {
    flex: 'Подъём руки вперёд', abd: 'Отведение руки в сторону', elbow: 'Сгибание локтя', sts: 'Вставание со стула',
    knee: 'Подъём колена сидя', shift: 'Перенос веса стоя', vert: 'Вертикаль', g_fruit: 'Игра «Фрукты»', g_balloon: 'Игра «Шары»',
    g_rocket: 'Игра «Ракета»', g_boat: 'Игра «Лодка»', g_jug: 'Игра «Кувшины»'
  };
  var HAND_GAMES = {
    trace: ['«Росток»', '«Сок»', '«Шлагбаум»', '«Чистый стол»'],
    grip: ['«Сок»', '«Шлагбаум»', '«Чистый стол»'],
    fingers: ['«Машинка»', '«Яблоки»', '«Сок»'],
    raised: ['«Яблоки»', '«Ягоды»', '«Пианино»']
  };

  // Упражнения Motion по уровню ходьбы и руки с учётом модификаторов
  function motionPlan(r) {
    var legs = [], arm = [], noCam = null;
    var M = r.M, R = r.Rprog, high = r.balance === 'high';
    if (M === 1) noCam = 'Лёжа без камеры (TURA Дома): повороты на бок, «мост», скольжение пятки, укладка. Смена положения каждые 2 часа.';
    if (M === 2) legs = ['g_boat', 'knee'];
    if (M === 3) legs = high ? ['sts', 'g_rocket', 'g_boat'] : ['sts', 'g_rocket', 'shift'];
    if (M >= 4) legs = high ? ['sts', 'g_rocket', 'shift'] : ['sts', 'g_jug', 'shift', 'g_rocket'];
    if (r.pusher && M >= 2) legs.unshift('vert');
    if (R >= 2) arm = r.shoulderPain ? ['elbow', 'g_fruit'] : (R >= 3 ? ['flex', 'g_balloon', 'elbow', 'g_fruit', 'abd'] : ['elbow', 'flex', 'g_fruit']);
    return { legs: legs, arm: arm, noCam: noCam };
  }

  function budgetFor(r) {
    if (r.barthel == null) return 45;
    if (r.barthel < 40) return 30;
    if (r.barthel < 70) return 40;
    return 50;
  }

  function testsFor(r, day) {
    var out = [];
    if (r.M >= 3 && r.standSelf && !r.calf) out.push({ module: 'motion', t: '5 вставаний со стула (5xSTS)' });
    if (r.M >= 4 && !r.calf) { out.push({ module: 'motion', t: '«Встань и иди» (TUG)' }); out.push({ module: 'motion', t: 'Ходьба 10 м' }); }
    if (r.Rprog >= 2) out.push({ module: 'motion', t: 'Эталон руки (подъём поражённой руки)' });
    if (r.domains.neglect && r.domains.neglect.on) { out.push({ module: 'neglect', t: 'Тест вычёркивания и шкала CBS' }); }
    if (r.domains.cog && r.domains.cog.on && day === 1) out.push({ module: 'cog', t: 'Скрининг когнитивных функций в модуле' });
    if (r.domains.face && r.domains.face.on) out.push({ module: 'face', t: 'Замер симметрии улыбки' });
    if (r.domains.vor && r.domains.vor.on) out.push({ module: 'vor', t: 'Тест стабилизации взора' });
    if (day === 1) out.push({ module: 'diet', t: 'Анкета питания' });
    return out;
  }

  function block(module, minutes, title, detail, extra) {
    return Object.assign({ id: module + ':' + title, module: module, minutes: minutes, title: title, detail: detail || '' }, extra || {});
  }

  function trainingBlocks(r, mins, dayIdx) {
    var out = [];
    if (mins.motion) {
      var mp = motionPlan(r);
      if (mp.noCam) out.push(block('motion', mins.motion, 'Упражнения в постели', mp.noCam, { noLaunch: true }));
      else {
        // чередуем: в нечётные дни больше ног, в чётные — больше руки
        var legs = mp.legs.slice(), arm = mp.arm.slice();
        var shift = dayIdx % Math.max(1, Math.max(legs.length, arm.length));
        function rot(list) { return list.length ? list.slice(shift % list.length).concat(list.slice(0, shift % list.length)) : list; }
        var pick = rot(legs).slice(0, 2).concat(rot(arm).slice(0, r.Rprog >= 2 ? 2 : 0));
        if (r.calf) pick = rot(arm).slice(0, 3);
        out.push(block('motion', mins.motion, 'Движение: ' + (r.Mname || ''), pick.map(function (k) { return MOTION_EX[k]; }).join(', '), { items: pick }));
      }
    }
    if (mins.hand) {
      var g = HAND_GAMES[r.handStage] || HAND_GAMES.trace;
      out.push(block('hand', mins.hand, 'Кисть: занятие на сегодня', 'Этап: ' + (r.handStageName || '') + '. Игры: ' + g.join(', ') + '. Модуль сам собирает занятие.'));
    }
    if (mins.neglect) out.push(block('neglect', mins.neglect, 'Внимание: занятие по плану', 'Сканирование, слежение и поиск предметов в комнате. Уровни подстраиваются сами.'));
    if (mins.phrase) out.push(block('phrase', mins.phrase, 'Общение: практика с собеседником', 'Режим собеседника: да/нет, выбор из картинок, фразы. В остальное время приложение под рукой.'));
    if (mins.cog) out.push(block('cog', mins.cog, 'Память и внимание: занятие курса', 'Задания курса на сегодня, сложность подстраивается.'));
    if (mins.vor) {
      var vp = r.vor && r.vor.preset;
      out.push(block('vor', mins.vor, 'Взор: VOR×1', vp ? ('Старт ' + vp.bpm + ' поворотов в минуту, ' + vp.sets + ' × ' + vp.setSec + ' с, потолок ' + vp.maxBpm + (vp.gentle ? '. Бережный режим: темп растёт по 5 только после 3 спокойных тренировок за 2 дня' : '') + '. Сидя, рядом опора.') : '3 раза в день по 1–2 минуты, темп по назначению. Сидя, рядом опора.'));
    }
    if (mins.face) out.push(block('face', mins.face, 'Лицо: тренировка улыбки', r.face && r.face.grade >= 4 ? 'Модуль откроет тренировку только после разрешения врача.' : 'Упражнения для мимики и игра «Фонарик».'));
    if (mins.diet) out.push(block('diet', mins.diet, 'Питание: дневник дня', 'Отметить еду и воду. Цель: белок и вода по норме.'));
    return out;
  }

  function build(patient, result, overrides) {
    var r = result;
    overrides = overrides || {};
    var start = patient.courseStart || (root.TuraCore ? root.TuraCore.iso() : new Date().toISOString().slice(0, 10));
    var budget = overrides.budget || budgetFor(r);
    var domains = {};
    ORDER.forEach(function (k) {
      var d = r.domains[k] || { on: false, sev: 0 };
      var o = overrides.domains && overrides.domains[k] || {};
      var on = o.on != null ? o.on : d.on;
      if (r.paused) on = false;
      domains[k] = { on: on, sev: d.sev || 0, minutes: o.minutes != null ? o.minutes : null, why: d.why, level: d.level, manual: o.on != null || o.minutes != null };
    });
    // минуты по тяжести: базовые × (0,6 + 0,25 × тяжесть)
    var active = ORDER.filter(function (k) { return domains[k].on; });
    active.forEach(function (k) {
      if (domains[k].minutes == null) domains[k].minutes = Math.max(4, Math.round(BASE_MIN[k] * (0.6 + 0.25 * domains[k].sev)));
    });
    // Каждый день: движение и питание. Остальные — по тяжести, пока помещаются в бюджет;
    // что не поместилось, делится на две группы и идёт через день.
    var daily = active.filter(function (k) { return k === 'motion' || k === 'diet'; });
    var sumDaily = daily.reduce(function (s, k) { return s + domains[k].minutes; }, 0);
    var others = active.filter(function (k) { return daily.indexOf(k) < 0; })
      .sort(function (x, y) { return (domains[y].sev - domains[x].sev) || (ORDER.indexOf(x) - ORDER.indexOf(y)); });
    var rest = [];
    others.forEach(function (k) { if (sumDaily + domains[k].minutes <= budget) { daily.push(k); sumDaily += domains[k].minutes; } else rest.push(k); });
    var groups = [[], []], gsum = [0, 0];
    rest.forEach(function (k) { var g = gsum[0] <= gsum[1] ? 0 : 1; groups[g].push(k); gsum[g] += domains[k].minutes; });
    var alternate = rest;

    function dayMinutes(keys) {
      // если день не помещается в бюджет, сокращаем минуты модулей без ручной настройки (не меньше 4)
      var mins = {}, total = 0, flexible = 0;
      keys.forEach(function (k) { mins[k] = domains[k].minutes; total += mins[k]; if (!domains[k].manual) flexible += mins[k]; });
      if (total > budget && flexible > 0) {
        var fixedPart = total - flexible, scale = Math.max(0.3, (budget - fixedPart) / flexible);
        keys.forEach(function (k) { if (!domains[k].manual) mins[k] = Math.max(4, Math.round(mins[k] * scale)); });
      }
      return mins;
    }

    var days = [];
    for (var d = 1; d <= COURSE; d++) {
      var date = root.TuraCore ? root.TuraCore.addDays(start, d - 1) : start;
      var kind = d === 1 ? 'assess' : d === COURSE ? 'reassess' : d === 5 ? 'check' : 'train';
      var keys = daily.concat(groups[d % 2]);
      var mins = dayMinutes(ORDER.filter(function (k) { return keys.indexOf(k) >= 0; }));
      var blocks = [];
      if (kind === 'assess') {
        blocks.push(block('core', 25, 'Первичная оценка', 'Опросник TURA: безопасность, уровни М и Р, Бартел, направления.', { noLaunch: true, core: 'assess' }));
        testsFor(r, 1).forEach(function (t) { blocks.push(block(t.module, 3, 'Исходный тест: ' + t.t, 'Сохраните как день 1.', { test: true })); });
      } else if (kind === 'reassess') {
        testsFor(r, COURSE).forEach(function (t) { blocks.push(block(t.module, 3, 'Повторный тест: ' + t.t, 'Сохраните как день 10 для отчёта «до/после».', { test: true })); });
        blocks.push(block('core', 15, 'Переоценка', 'Повторить опросник: уровни М и Р, Бартел, направления. Дерево прогресса обновится.', { noLaunch: true, core: 'reassess' }));
      } else {
        blocks = trainingBlocks(r, mins, d);
        if (kind === 'check') blocks.unshift(block('core', 5, 'Короткая проверка', 'Безопасность и самочувствие: давление, боль, падения, новые симптомы.', { noLaunch: true, core: 'check' }));
      }
      days.push({ day: d, date: date, kind: kind, blocks: blocks, minutes: blocks.reduce(function (s, b) { return s + (b.minutes || 0); }, 0) });
    }
    return {
      built: root.TuraCore ? root.TuraCore.iso() : null, start: start, budget: budget, domains: domains, alternate: alternate,
      days: days, paused: !!r.paused, route: r.route, modifiers: r.modifiers.slice()
    };
  }

  root.TuraProgram = { COURSE: COURSE, BASE_MIN: BASE_MIN, ORDER: ORDER, MOTION_EX: MOTION_EX, build: build, budgetFor: budgetFor, motionPlan: motionPlan };
})(typeof window !== 'undefined' ? window : this);
