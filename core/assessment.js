/* TURA — общая первичная оценка пациента.
 * Опросник инструктора на первом визите: красные флаги → функция (уровни М и Р по логике TURA Дома,
 * Бартел, Ашворт, Фугл-Мейер) → особенности → короткие проверки по направлениям.
 * Итог: светофор маршрута, уровни, включённые модули со стартовым уровнем и тяжестью.
 * Вся логика — заданные правила, без ИИ. Пороги стартовые и требуют клинической проверки.
 */
(function (root) {
  'use strict';

  var YN = [['yes', 'Да'], ['no', 'Нет']];
  var ASH = [['0', '0'], ['1', '1'], ['1+', '1+'], ['2', '2'], ['3', '3'], ['4', '4']];

  // Индекс Бартел (10 пунктов)
  var BARTHEL = [
    { id: 'b_feed', t: 'Приём пищи', o: [[10, 'Сам'], [5, 'Нужна помощь (нарезать, намазать)'], [0, 'Не может сам']] },
    { id: 'b_bath', t: 'Мытьё (ванна или душ)', o: [[5, 'Сам'], [0, 'С помощью']] },
    { id: 'b_groom', t: 'Личная гигиена (умыться, причесаться, побриться)', o: [[5, 'Сам'], [0, 'С помощью']] },
    { id: 'b_dress', t: 'Одевание', o: [[10, 'Сам'], [5, 'Наполовину сам'], [0, 'Не может сам']] },
    { id: 'b_bowel', t: 'Контроль кишечника', o: [[10, 'Полный'], [5, 'Случайные эпизоды'], [0, 'Нет контроля']] },
    { id: 'b_blad', t: 'Контроль мочевого пузыря', o: [[10, 'Полный'], [5, 'Случайные эпизоды'], [0, 'Нет контроля или катетер']] },
    { id: 'b_toilet', t: 'Пользование туалетом', o: [[10, 'Сам'], [5, 'Нужна помощь'], [0, 'Не может']] },
    { id: 'b_transfer', t: 'Перемещение кровать — стул', o: [[15, 'Сам'], [10, 'Небольшая помощь или присмотр'], [5, 'Сидит, но пересаживают'], [0, 'Не может сидеть']] },
    { id: 'b_mob', t: 'Передвижение по ровной поверхности', o: [[15, 'Ходит 50 м сам или с тростью'], [10, 'Ходит с помощью одного человека'], [5, 'Сам на коляске'], [0, 'Не передвигается']] },
    { id: 'b_stairs', t: 'Подъём по лестнице', o: [[10, 'Сам'], [5, 'С помощью или присмотром'], [0, 'Не может']] }
  ];

  // Разделы опросника. Поле show(a) прячет вопрос, пока он не нужен.
  var SECTIONS = [
    {
      id: 'profile', title: 'Пациент', note: 'Кто перед вами и когда был инсульт.',
      items: [
        { id: 'name', t: 'Имя или код пациента', type: 'text', req: true },
        { id: 'sex', t: 'Пол', type: 'choice', o: [['m', 'Мужской'], ['f', 'Женский']] },
        { id: 'age', t: 'Возраст, лет', type: 'num', min: 18, max: 110 },
        { id: 'side', t: 'Сторона пареза', type: 'choice', o: [['L', 'Левая'], ['R', 'Правая'], ['none', 'Нет пареза']], req: true },
        { id: 'strokeType', t: 'Тип инсульта', type: 'choice', o: [['isch', 'Ишемический'], ['hem', 'Геморрагический'], ['unk', 'Не знаю']] },
        { id: 'strokeDate', t: 'Дата инсульта', type: 'date' },
        { id: 'courseStart', t: 'Первый день курса', type: 'date' },
        { id: 'heightCm', t: 'Рост, см', type: 'num', min: 120, max: 220 },
        { id: 'weightKg', t: 'Вес, кг', type: 'num', min: 30, max: 250 },
        { id: 'conditions', t: 'Сопутствующие заболевания', type: 'multi', o: [['htn', 'Гипертония'], ['dm2', 'Сахарный диабет 2 типа'], ['dyslip', 'Повышенный холестерин'], ['af', 'Фибрилляция предсердий'], ['obesity', 'Ожирение']] }
      ]
    },
    {
      id: 'safety', title: 'Безопасность', note: 'Сначала то, что угрожает жизни. Красный флаг останавливает занятия.',
      items: [
        { id: 'newSymptoms', t: 'Новые слабость, перекос лица, нарушение речи, двоение, сильная головная боль или головокружение за последние дни?', type: 'choice', o: YN, req: true },
        { id: 'acute', t: 'Температура, боль в груди, одышка в покое?', type: 'choice', o: YN, req: true },
        { id: 'calf', t: 'Отёк, боль или покраснение голени?', type: 'choice', o: YN, req: true },
        { id: 'restrict', t: 'Врач запретил вставать или ограничил нагрузку?', type: 'choice', o: [['yes', 'Да'], ['no', 'Нет'], ['unk', 'Не знаем']] },
        { id: 'bpSys', t: 'Давление сидя: верхнее', type: 'num', min: 60, max: 260 },
        { id: 'bpDia', t: 'Давление сидя: нижнее', type: 'num', min: 30, max: 160 },
        { id: 'pulse', t: 'Пульс в покое', type: 'num', min: 30, max: 200 }
      ]
    },
    {
      id: 'move', title: 'Ходьба и туловище', note: 'От туловища к ногам. Уровень М1–М5 считается сам.',
      items: [
        { id: 'sit', t: 'Сидит без опоры спиной 1 минуту?', type: 'choice', o: YN, req: true },
        { id: 'transfer', t: 'Пересаживается с кровати на стул хотя бы с помощью?', type: 'choice', o: YN, req: true, show: function (a) { return a.sit === 'yes'; } },
        { id: 'stand', t: 'Встаёт со стула?', type: 'choice', o: [['no', 'Не встаёт'], ['help', 'С опорой или помощью'], ['self', 'Сам']], req: true, show: function (a) { return a.sit === 'yes' && a.transfer === 'yes'; } },
        { id: 'walk', t: 'Как передвигается по квартире?', type: 'choice', o: [['no', 'Не ходит'], ['aid', 'С ходунками, тростью, за руку'], ['self', 'Сам']], req: true, show: function (a) { return a.stand === 'self'; } },
        { id: 'stand30', t: 'Стоит без опоры 30 секунд?', type: 'choice', o: YN, show: function (a) { return a.stand === 'help' || a.stand === 'self'; } },
        { id: 'balanceLoss', t: 'Теряет равновесие при поворотах и наклонах?', type: 'choice', o: [['often', 'Часто'], ['sometimes', 'Иногда'], ['no', 'Нет']], show: function (a) { return a.sit === 'yes' && a.transfer === 'yes'; } },
        { id: 'pusher', t: 'Отталкивается в сторону пареза, «заваливается» и сопротивляется выпрямлению (латеропульсия)?', type: 'choice', o: YN, show: function (a) { return a.sit === 'yes'; } },
        { id: 'ash_ankle', t: 'Ашворт: подошвенные сгибатели стопы', type: 'choice', o: ASH }
      ]
    },
    {
      id: 'arm', title: 'Рука и кисть', note: 'Уровень Р1–Р4 считается сам. Фугл-Мейер — если провели.',
      items: [
        { id: 'armMoves', t: 'Двигает слабой рукой (плечо, локоть)?', type: 'choice', o: YN, req: true },
        { id: 'grip', t: 'Сжимает ваш палец?', type: 'choice', o: YN, req: true, show: function (a) { return a.armMoves === 'yes'; } },
        { id: 'release', t: 'Разжимает пальцы, отпускает предмет?', type: 'choice', o: YN, req: true, show: function (a) { return a.grip === 'yes'; } },
        { id: 'armUse', t: 'Помогает рукой в быту (придерживает тарелку, держит чашку)?', type: 'choice', o: YN, req: true, show: function (a) { return a.release === 'yes'; } },
        { id: 'handHold', t: 'Держит кисть на весу (разогнута в запястье без опоры)?', type: 'choice', o: YN, show: function (a) { return a.release === 'yes'; } },
        { id: 'fma', t: 'Фугл-Мейер, верхняя конечность (0–66)', type: 'num', min: 0, max: 66 },
        { id: 'ash_elbow', t: 'Ашворт: сгибатели локтя', type: 'choice', o: ASH },
        { id: 'ash_wrist', t: 'Ашворт: сгибатели запястья', type: 'choice', o: ASH },
        { id: 'ash_fingers', t: 'Ашворт: сгибатели пальцев', type: 'choice', o: ASH },
        { id: 'shoulderPain', t: 'Боль в плече?', type: 'choice', o: YN },
        { id: 'sensation', t: 'Чувствительность слабой руки и ноги', type: 'choice', o: [['ok', 'Как на здоровой'], ['worse', 'Хуже'], ['absent', 'Почти не чувствует']] }
      ]
    },
    {
      id: 'barthel', title: 'Бартел', note: 'Что пациент делает сам в быту сейчас.',
      items: BARTHEL.map(function (b) { return { id: b.id, t: b.t, type: 'score', o: b.o, req: true }; })
    },
    {
      id: 'screens', title: 'Направления', note: 'Короткие проверки. Каждая включает свой модуль и задаёт стартовый уровень.',
      items: [
        { group: 'Внимание и неглект' },
        { id: 'neglectSigns', t: 'Не замечает одну сторону: еду на тарелке, людей, натыкается на предметы?', type: 'choice', o: YN, req: true },
        { id: 'cbs', t: 'Шкала Catherine Bergego (0–30), если провели', type: 'num', min: 0, max: 30, show: function (a) { return a.neglectSigns === 'yes'; } },
        { group: 'Речь и понимание' },
        { id: 'comprehension', t: 'Выполняет простую просьбу («поднимите руку», «закройте глаза»)?', type: 'choice', o: [['ok', 'Да'], ['partial', 'Не всегда'], ['poor', 'Нет']], req: true },
        { id: 'expression', t: 'Может сказать, что ему нужно?', type: 'choice', o: [['ok', 'Да, словами'], ['partial', 'Отдельными словами, с трудом'], ['poor', 'Почти не говорит']], req: true },
        { id: 'naming', t: 'Называет 5 предметов (часы, ручка, ключ, чашка, телефон): сколько назвал', type: 'num', min: 0, max: 5, show: function (a) { return a.expression && a.expression !== 'ok'; } },
        { id: 'reading', t: 'Читает и понимает короткие слова?', type: 'choice', o: [['ok', 'Да'], ['poor', 'Нет или с трудом']], show: function (a) { return (a.expression && a.expression !== 'ok') || (a.comprehension && a.comprehension !== 'ok'); } },
        { group: 'Головокружение и взор' },
        { id: 'dizzy', t: 'Головокружение', type: 'choice', o: [['stand', 'При вставании'], ['move', 'При поворотах головы и движении'], ['no', 'Нет']], req: true },
        { id: 'nystagmus', t: 'Нистагм, двоение, «плывёт» картинка', type: 'choice', o: [['old', 'С момента инсульта'], ['new', 'Появилось недавно'], ['no', 'Нет']], req: true },
        { id: 'dizzyScore', t: 'Головокружение после 10 поворотов головы в удобном темпе, 0–10', type: 'num', min: 0, max: 10, req: true, show: function (a) { return (a.dizzy === 'move' || a.nystagmus === 'old') && a.nystagmus !== 'new'; } },
        { id: 'oscillopsia', t: 'Картинка «прыгает» при ходьбе или поворотах головы?', type: 'choice', o: YN, show: function (a) { return (a.dizzy === 'move' || a.nystagmus === 'old') && a.nystagmus !== 'new'; } },
        { group: 'Память и мышление' },
        { id: 'orientation', t: 'Ориентировка: называет год, месяц и где находится (сколько из 3)', type: 'num', min: 0, max: 3, req: true },
        { id: 'recall', t: 'Мини-Ког: вспомнил слов из 3 через 3 минуты', type: 'num', min: 0, max: 3, show: function (a) { return a.comprehension !== 'poor'; } },
        { id: 'clock', t: 'Мини-Ког: рисунок часов (11:10)', type: 'choice', o: [['ok', 'Правильно'], ['bad', 'С ошибками или не смог']], show: function (a) { return a.comprehension !== 'poor'; } },
        { id: 'cogComplaint', t: 'Семья замечает забывчивость, растерянность, медлительность?', type: 'choice', o: YN },
        { group: 'Лицо' },
        { id: 'facial', t: 'Асимметрия лица при улыбке', type: 'choice', o: [['no', 'Нет'], ['mild', 'Лёгкая'], ['moderate', 'Заметная'], ['severe', 'Выраженная']], req: true },
        { id: 'eyeClose', t: 'Глаз на стороне пареза закрывается полностью?', type: 'choice', o: YN, show: function (a) { return a.facial && a.facial !== 'no'; } },
        { group: 'Питание и глотание' },
        { id: 'choking', t: 'Поперхивается при еде или питье?', type: 'choice', o: YN, req: true },
        { id: 'weightLoss', t: 'Похудел после инсульта больше чем на 5%?', type: 'choice', o: [['yes', 'Да'], ['no', 'Нет'], ['unk', 'Не знаем']] },
        { id: 'appetite', t: 'Ест меньше половины обычной порции?', type: 'choice', o: YN },
        { group: 'Прочее' },
        { id: 'falls', t: 'Падения за последнюю неделю?', type: 'choice', o: YN, req: true }
      ]
    },
    {
      id: 'goals', title: 'Цели', note: 'Что пациент и семья хотят вернуть за курс. Своими словами.',
      items: [
        { id: 'goal1', t: 'Главная цель', type: 'text' },
        { id: 'goal2', t: 'Вторая цель', type: 'text' },
        { id: 'goal3', t: 'Третья цель', type: 'text' }
      ]
    }
  ];

  var ITEMS = {};
  SECTIONS.forEach(function (s) { s.items.forEach(function (it) { if (it.id) ITEMS[it.id] = it; }); });

  function visible(it, a) { return !it.show || it.show(a); }
  function num(v) { return v === '' || v == null || isNaN(+v) ? null : +v; }

  function missing(a) {
    var out = [];
    SECTIONS.forEach(function (s) {
      s.items.forEach(function (it) {
        if (!it.id || !it.req || !visible(it, a)) return;
        var v = a[it.id];
        if (v == null || v === '' || (Array.isArray(v) && !v.length && it.type !== 'multi')) out.push({ section: s.id, id: it.id, t: it.t });
      });
    });
    return out;
  }

  // Стартовое назначение VOR×1 по тяжести. Темп — поворотов головы в минуту.
  var VOR_PRESET = {
    severe: { tier: 'severe', name: 'тяжёлое', bpm: 20, maxBpm: 60, setSec: 20, maxSetSec: 60, sets: 2, restSec: 45, bg: 'plain', size: 'xl', pos: 'sit', dist: 'near', auto: true, gentle: true },
    moderate: { tier: 'moderate', name: 'умеренное', bpm: 30, maxBpm: 100, setSec: 30, maxSetSec: 60, sets: 2, restSec: 30, bg: 'plain', size: 'l', pos: 'sit', dist: 'near', auto: true, gentle: true },
    mild: { tier: 'mild', name: 'лёгкое', bpm: 40, maxBpm: 140, setSec: 30, maxSetSec: 90, sets: 2, restSec: 30, bg: 'plain', size: 'l', pos: 'sit', dist: 'near', auto: true, gentle: false }
  };
  var BAND = [[100, 'Независим'], [91, 'Лёгкая зависимость'], [61, 'Умеренная зависимость'], [21, 'Выраженная зависимость'], [0, 'Полная зависимость']];
  var M_NAME = { 1: 'М1 · Лежит', 2: 'М2 · Сидит с помощью', 3: 'М3 · Встаёт с опорой', 4: 'М4 · Ходит с опорой', 5: 'М5 · Ходит сам' };
  var R_NAME = { 1: 'Р1 · Рука не двигается', 2: 'Р2 · Плечо и локоть', 3: 'Р3 · Есть захват', 4: 'Р4 · Помогает в быту' };
  var HAND_STAGE = { trace: 'Почти нет движений, только следы', grip: 'Сжатие есть, разгибания пальцев нет', fingers: 'Есть разгибание пальцев', raised: 'Кисть держится на весу' };
  var ROUTE = {
    red: { t: 'Красный · 103 сейчас', d: 'Занятия не начинаются. Вызовите скорую помощь, запомните время начала симптомов.' },
    orange: { t: 'Оранжевый · врач за 1–3 дня', d: 'Занятия на паузе или в облегчённом виде до осмотра врача.' },
    yellow: { t: 'Жёлтый · консультация TURA', d: 'Программа идёт, но нужна плановая консультация специалиста.' },
    green: { t: 'Зелёный · программа', d: 'Сигналов нет, программа по плану.' }
  };

  function compute(a) {
    a = a || {};
    var r = { flags: [], route: 'green', modifiers: [], domains: {} };
    function flag(level, t, d) { r.flags.push({ k: level, t: t, d: d || '' }); }

    // --- безопасность ---
    if (a.newSymptoms === 'yes') flag('red', 'Новые неврологические симптомы', 'Может быть повторный инсульт: 103.');
    if (a.nystagmus === 'new') flag('red', 'Недавно появились нистагм или двоение', '103 или срочный осмотр невролога.');
    if (a.acute === 'yes') flag('orange', 'Температура, боль в груди или одышка', 'Занятия на паузе до осмотра врача.');
    if (a.calf === 'yes') flag('orange', 'Отёк или боль голени', 'Риск тромбоза: упражнения для ног убраны, показать врачу сегодня.');
    if (a.choking === 'yes') flag('orange', 'Поперхивание', 'Нужна оценка глотания. Диетолог предложит безопасную консистенцию.');
    if (a.falls === 'yes') flag('orange', 'Падения за неделю', 'Разобрать причину падений, страховка на всех упражнениях стоя.');
    var sys = num(a.bpSys), dia = num(a.bpDia), pulse = num(a.pulse);
    if ((sys != null && sys >= 180) || (dia != null && dia >= 110)) flag('orange', 'Давление ' + (sys || '—') + '/' + (dia || '—'), 'Без нагрузки сегодня, связаться с врачом.');
    if (sys != null && sys < 90) flag('yellow', 'Низкое давление ' + sys, 'Без упражнений стоя сегодня.');
    if (pulse != null && (pulse < 50 || pulse > 110)) flag('orange', 'Пульс ' + pulse, 'Повторить измерение и связаться с врачом.');
    if (a.restrict === 'unk') flag('yellow', 'Ограничения врача неясны', 'Уточнить у лечащего врача.');

    // --- уровень М ---
    var M = 1;
    if (a.sit === 'yes' && a.transfer === 'yes') {
      if (a.stand === 'no') M = 2;
      else if (a.stand === 'help') M = 3;
      else if (a.stand === 'self') M = a.walk === 'aid' ? 4 : a.walk === 'self' ? 5 : 3;
    }
    var Mreal = M;
    if (a.restrict === 'yes') { M = 1; r.modifiers.push('Врач ограничил нагрузку: только уровни М1 и Р1.'); }
    r.M = M; r.Mreal = Mreal; r.Mname = M_NAME[M]; r.calf = a.calf === 'yes'; r.standSelf = a.stand === 'self';
    if (a.calf === 'yes') r.modifiers.push('Упражнения для ног убраны до разрешения врача.');

    var balance = 'low';
    if (Mreal >= 3 && a.stand30 === 'no') balance = 'high';
    if (a.balanceLoss === 'often') balance = 'high';
    else if (a.balanceLoss === 'sometimes' && balance !== 'high') balance = 'moderate';
    r.balance = balance;
    if (balance === 'high') { flag('yellow', 'Высокий риск по равновесию', 'Упражнения на баланс только у опоры со страховкой.'); r.modifiers.push('Высокий риск падения: стоя только у опоры, страховка со стороны пареза.'); }
    if (Mreal <= 2) flag('yellow', 'Уровень ' + M_NAME[Mreal], 'Обучение семьи перемещениям и смене положения каждые 2 часа.');
    r.pusher = a.pusher === 'yes';
    if (r.pusher) r.modifiers.push('Латеропульсия: не выпрямлять силой, упражнение «Вертикаль».');

    // --- уровень Р и кисть ---
    var R = 1;
    if (a.armMoves === 'yes') { R = 2; if (a.grip === 'yes') { R = 3; if (a.release === 'yes' && a.armUse === 'yes') R = 4; } }
    var Rprog = R;
    if (M === 1) Rprog = 1; else if (M === 2) Rprog = Math.min(R, 2);
    r.R = R; r.Rprog = Rprog; r.Rname = R_NAME[R];
    if (Rprog < R) r.modifiers.push('Правило проксимальной стабильности: рука в программе на уровне Р' + Rprog + ', пока туловище на ' + M_NAME[M].split(' ·')[0] + '.');
    var stage = 'trace';
    if (a.grip === 'yes') stage = a.release === 'yes' ? (a.handHold === 'yes' ? 'raised' : 'fingers') : 'grip';
    r.handStage = stage; r.handStageName = HAND_STAGE[stage];
    r.fma = num(a.fma);
    r.ashworth = { elbow: a.ash_elbow || null, wrist: a.ash_wrist || null, fingers: a.ash_fingers || null, ankle: a.ash_ankle || null };
    var ashHigh = ['elbow', 'wrist', 'fingers', 'ankle'].filter(function (k) { var v = r.ashworth[k]; return v === '2' || v === '3' || v === '4'; });
    if (ashHigh.length) r.modifiers.push('Спастичность ≥2 по Ашворту: медленные движения, растяжение перед упражнениями.');
    r.shoulderPain = a.shoulderPain === 'yes';
    if (r.shoulderPain) { flag('yellow', 'Боль в плече', 'Убраны упражнения с подъёмом руки выше плеча.'); r.modifiers.push('Боль в плече: без подъёма руки выше плеча и опоры на руку.'); }
    if (a.sensation === 'absent') flag('yellow', 'Почти не чувствует руку или ногу', 'Ежедневное сенсорное упражнение, смотреть на конечность во время движения.');
    if (a.sensation === 'worse' || a.sensation === 'absent') r.modifiers.push('Нарушение чувствительности: смотреть на руку во время движения.');

    // --- Бартел ---
    var bt = 0, bn = 0;
    BARTHEL.forEach(function (b) { var v = num(a[b.id]); if (v != null) { bt += v; bn++; } });
    r.barthel = bn ? bt : null; r.barthelComplete = bn === BARTHEL.length;
    if (r.barthel != null) for (var i = 0; i < BAND.length; i++) if (r.barthel >= BAND[i][0]) { r.barthelBand = BAND[i][1]; break; }

    // --- модули ---
    function dom(key, on, level, sev, why) { r.domains[key] = { on: !!on, level: level, sev: sev, why: why }; }
    // sev: 0 нет, 1 лёгкая, 2 умеренная, 3 выраженная

    dom('motion', true, M, Mreal <= 2 ? 3 : Mreal === 3 ? 2 : Mreal === 4 ? 2 : 1, M_NAME[M] + (balance !== 'low' ? ', равновесие: ' + (balance === 'high' ? 'высокий риск' : 'умеренный риск') : ''));
    dom('hand', R <= 3 || a.handHold !== 'yes', stage, R <= 2 ? 3 : R === 3 ? 2 : 1, HAND_STAGE[stage]);

    var cbs = num(a.cbs);
    r.cbs = cbs;
    var negOn = a.neglectSigns === 'yes' || (cbs != null && cbs > 0);
    var negSev = !negOn ? 0 : cbs == null ? 2 : cbs > 20 ? 3 : cbs > 10 ? 2 : 1;
    dom('neglect', negOn, negSev, negSev, negOn ? (cbs != null ? 'CBS ' + cbs + ' из 30' : 'Признаки неглекта по наблюдению семьи') : 'Нет признаков');
    if (negOn) { flag('yellow', 'Неглект', 'Начинать со стороны, которую замечает, затем переводить внимание.'); r.modifiers.push('Неглект: подходить и ставить предметы сначала со стороны, которую замечает.'); }

    var compr = a.comprehension || 'ok', expr = a.expression || 'ok';
    var spOn = compr !== 'ok' || expr !== 'ok';
    var spSev = !spOn ? 0 : (compr === 'poor' || expr === 'poor') ? 3 : 2;
    dom('phrase', spOn, spSev, spSev, spOn ? 'Понимание: ' + ({ ok: 'сохранено', partial: 'не всегда', poor: 'нарушено' }[compr]) + ', речь: ' + ({ ok: 'сохранена', partial: 'отдельные слова', poor: 'почти не говорит' }[expr]) : 'Речь сохранена');
    r.speech = { comprehension: compr, expression: expr, reading: a.reading || (spOn ? 'poor' : 'ok'), naming: num(a.naming) };
    if (compr !== 'ok') { flag('yellow', 'Трудности с пониманием', 'Одна короткая просьба за раз, сначала показать.'); r.modifiers.push('Трудности с пониманием: одна короткая просьба, сначала показать жестом.'); }

    var vorOn = a.dizzy === 'move' || a.nystagmus === 'old';
    // Тяжесть для VOR×1: определяет стартовый темп, потолок и бережный режим
    var dz = num(a.dizzyScore), tier = null;
    if (vorOn) {
      if ((dz != null && dz >= 7) || Mreal <= 2 || (a.oscillopsia === 'yes' && balance === 'high')) tier = 'severe';
      else if ((dz != null && dz >= 4) || a.oscillopsia === 'yes' || balance === 'high') tier = 'moderate';
      else tier = 'mild';
    }
    r.vor = { tier: tier, dizzyScore: dz, preset: tier ? VOR_PRESET[tier] : null };
    dom('vor', vorOn && a.nystagmus !== 'new', vorOn ? 1 : 0, tier === 'severe' ? 3 : vorOn ? 2 : 0, a.nystagmus === 'new' ? 'Новые симптомы: сначала осмотр врача' : vorOn ? (a.dizzy === 'move' ? 'Головокружение при движениях головы' : 'Нистагм или двоение с момента инсульта') : 'Нет головокружения при движениях');
    if (vorOn) { flag('yellow', 'Головокружение или нистагм', 'Без резких поворотов головы в других упражнениях.'); r.modifiers.push('Головокружение при движении: без поворотов головы и смены темпа в упражнениях на ходьбу.'); }
    if (a.dizzy === 'stand') { flag('yellow', 'Головокружение при вставании', 'Посидеть 1–2 минуты перед вставанием, проверить давление.'); r.modifiers.push('Головокружение при вставании: посидеть 1–2 минуты перед тем, как встать.'); }

    var orient = num(a.orientation), recall = num(a.recall);
    var miniCog = recall == null ? null : recall + (a.clock === 'ok' ? 2 : 0);
    var cogOn = (orient != null && orient < 3) || (miniCog != null && miniCog <= 3) || a.cogComplaint === 'yes';
    var cogSev = !cogOn ? 0 : (orient != null && orient <= 1) || (miniCog != null && miniCog <= 1) ? 3 : 2;
    dom('cog', cogOn, cogSev, cogSev, cogOn ? 'Ориентировка ' + (orient == null ? '—' : orient) + '/3' + (miniCog != null ? ', Мини-Ког ' + miniCog + '/5' : '') : 'Без явных нарушений');
    r.cog = { orientation: orient, miniCog: miniCog };

    var fg = { no: 1, mild: 3, moderate: 4, severe: 5 }[a.facial || 'no'];
    if (a.eyeClose === 'no' && fg < 4) fg = 4;
    var faceOn = a.facial && a.facial !== 'no';
    dom('face', faceOn, fg, faceOn ? (fg >= 4 ? 3 : 2) : 0, faceOn ? 'Хаус–Бракманн ≈ ' + fg + (fg >= 4 ? ': тренировка после разрешения врача' : '') : 'Лицо симметрично');
    r.face = { grade: fg };

    var h = num(a.heightCm), w = num(a.weightKg);
    r.bmi = h && w ? Math.round(w / Math.pow(h / 100, 2) * 10) / 10 : null;
    var dietRisk = a.choking === 'yes' || a.weightLoss === 'yes' || a.appetite === 'yes' || (r.bmi != null && (r.bmi < 20 || r.bmi >= 30)) || (Array.isArray(a.conditions) && a.conditions.some(function (c) { return c === 'dm2' || c === 'dyslip' || c === 'obesity'; }));
    dom('diet', true, 1, dietRisk ? 2 : 1, dietRisk ? 'Есть пищевые риски' + (r.bmi != null ? ', ИМТ ' + String(r.bmi).replace('.', ',') : '') : 'Вторичная профилактика инсульта');

    // --- маршрут ---
    ['red', 'orange', 'yellow'].some(function (k) { if (r.flags.some(function (f) { return f.k === k; })) { r.route = k; return true; } return false; });
    r.routeInfo = ROUTE[r.route];
    r.paused = r.route === 'red' || a.acute === 'yes';
    r.goals = [a.goal1, a.goal2, a.goal3].filter(function (g) { return g && String(g).trim(); });
    return r;
  }

  // Поля профиля пациента, которые модули берут из ядра
  function profilePatch(a, r) {
    var side = a.side === 'R' ? 'R' : 'L';
    return {
      name: (a.name || '').trim() || 'Пациент', sex: a.sex || null, age: num(a.age), side: side, neglectSide: side,
      strokeType: a.strokeType || null, strokeDate: a.strokeDate || null, courseStart: a.courseStart || null,
      heightCm: num(a.heightCm), weightKg: num(a.weightKg), conditions: Array.isArray(a.conditions) ? a.conditions : [],
      dysphagia: a.choking === 'yes', handStage: r.handStage, speech: r.speech, cog: r.cog, face: { grade: r.face.grade }, faceSide: side, vor: r.vor
    };
  }

  root.TuraAssessment = {
    SECTIONS: SECTIONS, ITEMS: ITEMS, VOR_PRESET: VOR_PRESET, BARTHEL: BARTHEL, ROUTE: ROUTE, M_NAME: M_NAME, R_NAME: R_NAME, HAND_STAGE: HAND_STAGE, BAND: BAND,
    visible: visible, missing: missing, compute: compute, profilePatch: profilePatch
  };
})(typeof window !== 'undefined' ? window : this);
