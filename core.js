/* ===== core.js — состояние, хранилище, расчёты ===== */
(function () {
  'use strict';

  const KEY = 'debt_tracker_v1';

  const state = {
    sources: [],   // долги и «мне должны»
    tx: [],        // операции
    rewards: [],   // призы
    settings: {
      monthlyBudget: 0,
      strategy: 'priority',
      clientId: '',
      sheetId: '',
      autoSync: false,
      calcStart: ''
    },
    meta: { updatedAt: 0 }
  };

  const ui = {}; // временное состояние интерфейса (не сохраняется)

  /* ---------- утилиты ---------- */
  const uid = (p = 'id') => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    const n = parseFloat(String(v).replace(/\u00a0/g, '').replace(/\s/g, '').replace(',', '.'));
    return isFinite(n) ? n : 0;
  }
  const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

  const iso = d => {
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  const todayISO = () => iso(new Date());
  function parseISO(s) {
    if (!s) return null;
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }
  function fmtDate(s) {
    const d = parseISO(s);
    return d ? d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
  }
  const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  function fmtMonth(s, short) {
    const d = parseISO(s);
    if (!d) return '—';
    const arr = short ? MONTHS_SHORT : MONTHS;
    return arr[d.getMonth()] + ' ' + d.getFullYear();
  }
  function money(n) {
    const v = round2(num(n));
    const frac = Math.abs(v % 1) > 0.004 ? 2 : 0;
    return v.toLocaleString('ru-RU', { minimumFractionDigits: frac, maximumFractionDigits: frac }) + ' ₽';
  }
  function moneyShort(n) {
    const v = Math.abs(num(n));
    if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace('.', ',') + ' млн';
    if (v >= 1e3) return Math.round(v / 1e3) + ' тыс';
    return String(Math.round(v));
  }
  const daysBetween = (a, b) => Math.round((b - a) / 86400000);
  function humanDays(n) {
    n = Math.max(0, Math.round(n));
    if (n < 31) return n + ' дн.';
    const years = Math.floor(n / 365);
    const months = Math.round((n - years * 365) / 30.44);
    let out = '';
    if (years) out += years + ' г.';
    if (months || !years) out += (out ? ' ' : '') + months + ' мес.';
    return out.trim();
  }
  function addMonths(d, m) {
    const out = new Date(d.getFullYear(), d.getMonth() + m, 1);
    return out;
  }

  /* ---------- сохранение ---------- */
  let saveTimer = null;
  function save(opts = {}) {
    state.meta.updatedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Не удалось сохранить', e);
    }
    if (!opts.silent && window.Sheets) window.Sheets.schedulePush();
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      state.sources = Array.isArray(data.sources) ? data.sources : [];
      state.tx = Array.isArray(data.tx) ? data.tx : [];
      state.rewards = Array.isArray(data.rewards) ? data.rewards : [];
      state.settings = Object.assign(state.settings, data.settings || {});
      state.meta = Object.assign(state.meta, data.meta || {});
      return true;
    } catch (e) {
      console.warn('Не удалось прочитать данные', e);
      return false;
    }
  }
  function replaceAll(data) {
    state.sources = Array.isArray(data.sources) ? data.sources : [];
    state.tx = Array.isArray(data.tx) ? data.tx : [];
    state.rewards = Array.isArray(data.rewards) ? data.rewards : [];
    if (data.settings) state.settings = Object.assign(state.settings, data.settings);
    if (data.meta) state.meta = Object.assign(state.meta, data.meta);
  }

  /* ---------- источники и операции ---------- */
  const getSource = id => state.sources.find(s => s.id === id) || null;
  const byDateAsc = (a, b) => (a.date || '').localeCompare(b.date || '');
  function txOf(sourceId) {
    return state.tx.filter(t => t.sourceId === sourceId).sort(byDateAsc);
  }
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const chargesOf = src => round2(sum(txOf(src.id).filter(t => t.kind === 'charge'), t => num(t.amount)));
  const paidOf = src => round2(sum(txOf(src.id).filter(t => t.kind === 'pay'), t => num(t.amount)));
  function startAmountOf(src) {
    return round2(num(src.principal) + chargesOf(src));
  }
  function balanceOf(src) {
    return round2(startAmountOf(src) - paidOf(src));
  }
  const isClosed = src => balanceOf(src) <= 0.009;

  function closeDateOf(src) {
    let bal = num(src.principal);
    let closedAt = '';
    txOf(src.id).forEach(t => {
      bal = round2(bal + (t.kind === 'charge' ? num(t.amount) : -num(t.amount)));
      if (bal <= 0.009 && t.date) closedAt = t.date;
    });
    return closedAt;
  }

  function activeOf(direction) {
    return state.sources
      .filter(s => s.direction === direction && !isClosed(s))
      .sort((a, b) => (num(a.priority) - num(b.priority)) || (balanceOf(b) - balanceOf(a)));
  }
  function closedOf(direction) {
    return state.sources
      .filter(s => s.direction === direction && isClosed(s))
      .sort((a, b) => (closeDateOf(b) || '').localeCompare(closeDateOf(a) || ''));
  }

  /* ---------- общая статистика ---------- */
  function stats() {
    const out = state.sources.filter(s => s.direction !== 'in');
    const inn = state.sources.filter(s => s.direction === 'in');
    const active = out.filter(s => !isClosed(s));
    const closed = out.filter(s => isClosed(s));

    const totalDebt = round2(sum(active, balanceOf));
    const totalPaid = round2(sum(out, paidOf));
    const totalStart = round2(sum(out, startAmountOf));
    const percent = totalStart > 0 ? Math.min(100, (totalPaid / totalStart) * 100) : (totalPaid > 0 ? 100 : 0);

    const dates = out.map(s => s.startDate || s.createdAt).filter(Boolean).sort();
    const firstDate = dates[0] || '';
    const lastNewDate = dates[dates.length - 1] || '';
    const now = new Date();
    const debtAgeDays = firstDate ? Math.max(0, daysBetween(parseISO(firstDate), now)) : 0;
    const streakDays = lastNewDate ? Math.max(0, daysBetween(parseISO(lastNewDate), now)) : 0;
    const freeDays = (active.length === 0 && firstDate) ? debtAgeDays : 0;

    const durations = closed.map(s => {
      const end = closeDateOf(s) || s.startDate;
      return { source: s, days: Math.max(0, daysBetween(parseISO(s.startDate), parseISO(end))) };
    }).filter(x => x.days >= 0);
    const avgClose = durations.length ? durations.reduce((a, b) => a + b.days, 0) / durations.length : 0;
    const longest = durations.slice().sort((a, b) => b.days - a.days)[0] || null;
    const fastest = durations.slice().sort((a, b) => a.days - b.days)[0] || null;

    const owedToMe = round2(sum(inn.filter(s => !isClosed(s)), balanceOf));
    const owedToMeAll = round2(sum(inn, balanceOf));

    // выплаты по месяцам: последние 12 месяцев
    const nowM = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthly = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(nowM.getFullYear(), nowM.getMonth() - i, 1);
      const key = iso(d).slice(0, 7);
      monthly.push({ key, label: MONTHS_SHORT[d.getMonth()], value: 0 });
    }
    const idx = {};
    monthly.forEach((m, i) => { idx[m.key] = i; });
    state.tx.filter(t => t.kind === 'pay' && t.date).forEach(t => {
      const s = getSource(t.sourceId);
      if (!s || s.direction === 'in') return;
      const k = String(t.date).slice(0, 7);
      if (k in idx) monthly[idx[k]].value = round2(monthly[idx[k]].value + num(t.amount));
    });

    // динамика: накопительно выплачено по месяцам (вся история)
    let lastPayMonth = '';
    state.tx.filter(t => t.kind === 'pay' && t.date).forEach(t => {
      const k = String(t.date).slice(0, 7);
      if (k > lastPayMonth) lastPayMonth = k;
    });

    return {
      totalDebt, totalPaid, totalStart, percent,
      activeCount: active.length, closedCount: closed.length,
      firstDate, lastNewDate, debtAgeDays, streakDays, freeDays,
      avgClose, longest, fastest,
      owedToMe, owedToMeAll,
      monthly, hasData: state.sources.length > 0
    };
  }

  /* ---------- прогресс награды ---------- */
  function rewardProgress(r) {
    const st = stats();
    if (r.type === 'source') {
      const s = getSource(r.ref);
      if (!s) return { pct: 0, done: false, label: 'долг удалён' };
      const start = startAmountOf(s);
      const pct = start > 0 ? Math.min(100, (paidOf(s) / start) * 100) : 0;
      return { pct, done: isClosed(s), label: isClosed(s) ? 'долг закрыт' : money(balanceOf(s)) + ' осталось' };
    }
    if (r.type === 'percent') {
      const target = num(r.ref) || 50;
      return { pct: Math.min(100, st.percent / target * 100), done: st.percent >= target, label: Math.min(100, Math.round(st.percent)) + '% из ' + target + '%' };
    }
    if (r.type === 'closed') {
      const target = num(r.ref) || 1;
      return { pct: Math.min(100, st.closedCount / target * 100), done: st.closedCount >= target, label: st.closedCount + ' из ' + target + ' закрыто' };
    }
    if (r.type === 'streak') {
      const target = num(r.ref) || 30;
      return { pct: Math.min(100, st.streakDays / target * 100), done: st.streakDays >= target, label: st.streakDays + ' из ' + target + ' дн.' };
    }
    return { pct: 0, done: !!r.claimed, label: '' };
  }

  function nextReward() {
    const list = state.rewards
      .map(r => ({ r, p: rewardProgress(r) }))
      .filter(x => !x.p.done && !x.r.claimed)
      .sort((a, b) => b.p.pct - a.p.pct);
    return list[0] || null;
  }

  /* ---------- демо-данные ---------- */
  function seedDemo() {
    const d = (monthsAgo, day) => {
      const n = new Date();
      const dt = new Date(n.getFullYear(), n.getMonth() - monthsAgo, day || 10);
      return iso(dt);
    };
    const demo = { sources: [], tx: [], rewards: [] };
    const mk = (name, counterparty, kind, principal, startDate, dueDate, priority, plan, note, reward) => {
      const s = {
        id: uid('s'), name, counterparty, direction: 'out', kind, principal,
        startDate, dueDate: dueDate || '', priority, monthlyPlan: plan || 0,
        note: note || '', reward: reward || '', createdAt: startDate
      };
      demo.sources.push(s);
      return s;
    };
    const s1 = mk('Кредитная карта', 'Сбербанк', 'card', 120000, d(14), '', 1, 10000, 'Лимит 120 000, гашу по 10к', 'Наушники');
    const s2 = mk('Займ у Марата', 'Марат', 'friend', 60000, d(11), '', 2, 5000, 'Без процентов, договорились до конца года', 'Ужин в ресторане');
    const s3 = mk('Рассрочка на телефон', 'МТС', 'installment', 48000, d(8), '', 3, 4000, '');
    const s4 = mk('Долг за ремонт', 'Отец', 'family', 90000, d(5), '', 4, 0, 'Вернуть, когда смогу');
    const s5 = mk('Старый долг', 'Ирина', 'friend', 25000, d(22), '', 5, 0, '');
    // закрытый долг
    const closedList = [];
    [[s5, [[d(20), 25000]]]].forEach(() => {});
    const pay = (s, date, amount, kind, note) => demo.tx.push({ id: uid('t'), sourceId: s.id, date, amount, kind: kind || 'pay', note: note || '' });
    // Кредитка: платил помесячно
    for (let i = 13; i >= 1; i--) pay(s1, d(i, 12), 10000 - (i % 3) * 1000);
    // Марат: несколько платежей
    pay(s2, d(10, 5), 10000); pay(s2, d(7, 8), 15000); pay(s2, d(3, 3), 10000);
    // Рассрочка
    for (let i = 7; i >= 1; i--) pay(s3, d(i, 20), 4000);
    // Ремонт
    pay(s4, d(4, 15), 20000); pay(s4, d(1, 15), 15000);
    // Старый закрытый
    pay(s5, d(20, 20), 10000); pay(s5, d(16, 20), 15000);
    // Долг мне
    const inn = { id: uid('s'), name: 'Занял Алексею', counterparty: 'Алексей', direction: 'in', kind: 'friend', principal: 30000, startDate: d(3), dueDate: '', priority: 1, monthlyPlan: 0, note: 'Обещал вернуть в течение пары месяцев', reward: '', createdAt: d(3) };
    demo.sources.push(inn);
    pay(inn, d(1, 22), 10000);
    demo.rewards = [
      { id: uid('r'), type: 'source', ref: s1.id, title: 'Наушники', note: 'Закрыл кредитку — купил те самые', claimed: false },
      { id: uid('r'), type: 'source', ref: s2.id, title: 'Ужин в ресторане', note: 'Расчёт с Маратом', claimed: false },
      { id: uid('r'), type: 'closed', ref: 3, title: 'Три закрытых долга', note: 'Награди себя за темп', claimed: false },
      { id: uid('r'), type: 'percent', ref: 50, title: 'Половина пути', note: 'Выплачено 50% всего долга', claimed: false },
      { id: uid('r'), type: 'streak', ref: 90, title: '90 дней без новых долгов', note: 'Стрик — это тоже достижение', claimed: false }
    ];
    replaceAll(demo);
    save({ silent: true });
  }

  function wipe() {
    state.sources = []; state.tx = []; state.rewards = [];
    state.meta.updatedAt = 0;
    save({ silent: true });
  }

  window.App = {
    KEY, state, ui, MONTHS, MONTHS_SHORT,
    uid, num, round2, iso, todayISO, parseISO, fmtDate, fmtMonth, money, moneyShort,
    daysBetween, humanDays, addMonths,
    save, load, replaceAll, getSource, txOf, sum, chargesOf, paidOf, startAmountOf,
    balanceOf, isClosed, closeDateOf, activeOf, closedOf, stats, rewardProgress, nextReward,
    seedDemo, wipe
  };
})();
