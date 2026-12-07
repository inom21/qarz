/* ===== calc.js — калькулятор погашения ===== */
(function () {
  'use strict';
  const A = () => window.App;

  const ORDER_LABELS = {
    priority: 'по моему приоритету',
    small: 'сначала маленькие (снежный ком)',
    due: 'сначала с ближайшим сроком',
    big: 'сначала крупные'
  };

  function ordered(active, strategy) {
    const arr = active.slice();
    if (strategy === 'small') arr.sort((a, b) => A().balanceOf(a) - A().balanceOf(b));
    else if (strategy === 'big') arr.sort((a, b) => A().balanceOf(b) - A().balanceOf(a));
    else if (strategy === 'due') arr.sort((a, b) => (a.dueDate || '9999-99') < (b.dueDate || '9999-99') ? -1 : 1);
    else arr.sort((a, b) => (A().num(a.priority) - A().num(b.priority)) || (A().balanceOf(b) - A().balanceOf(a)));
    return arr;
  }

  /**
   * Симуляция выплат по месяцам.
   * budget — сколько всего в месяц готов платить
   */
  function simulate(opts) {
    const { budget, strategy, startISO } = opts;
    const A_ = A();
    const active = A_.state.sources.filter(s => s.direction !== 'in' && !A_.isClosed(s));
    const order = ordered(active, strategy);
    const start = A_.parseISO(startISO || A_.todayISO()) || new Date();

    const rows = order.map((s, i) => ({
      id: s.id, name: s.name, counterparty: s.counterparty || '',
      balance: A_.balanceOf(s), order: i + 1,
      closedMonth: null, paid: 0
    }));

    const total = A_.round2(rows.reduce((a, r) => a + r.balance, 0));
    const result = {
      rows, total, budget: A_.num(budget), months: 0, feasible: false,
      closedDate: '', schedule: [], perMonth: 0,
      leftover: 0, totalPaid: 0, startISO: A_.iso(start),
      strategyLabel: ORDER_LABELS[strategy] || ORDER_LABELS.priority
    };
    if (total <= 0.009) { result.feasible = true; result.months = 0; return result; }
    if (A_.num(budget) <= 0.009) return result;

    const rem = rows.map(r => r.balance);
    let guard = 0;
    while (rem.some(v => v > 0.009) && guard < 1200) {
      let left = A_.num(budget);
      for (let i = 0; i < rem.length; i++) {
        if (rem[i] <= 0.009) continue;
        const pay = Math.min(rem[i], left);
        rem[i] = A_.round2(rem[i] - pay);
        rows[i].paid = A_.round2(rows[i].paid + pay);
        left = A_.round2(left - pay);
        if (rem[i] <= 0.009 && rows[i].closedMonth === null) rows[i].closedMonth = guard + 1;
        if (left <= 0.009) break;
      }
      const monthDate = A_.addMonths(start, guard);
      result.schedule.push({
        monthIndex: guard + 1,
        date: A_.iso(monthDate),
        balance: A_.round2(rem.reduce((a, v) => a + Math.max(0, v), 0)),
        paidThisMonth: A_.round2(A_.num(budget) - left)
      });
      guard++;
    }

    result.months = guard;
    result.feasible = rem.every(v => v <= 0.009);
    result.leftover = A_.round2(rem.reduce((a, v) => a + Math.max(0, v), 0));
    result.totalPaid = A_.round2(rows.reduce((a, r) => a + r.paid, 0));
    if (result.feasible && guard > 0) {
      result.closedDate = A_.iso(A_.addMonths(start, guard - 1));
      result.perMonth = A_.round2(result.total / guard);
    }
    rows.forEach(r => {
      if (r.closedMonth) r.closedDate = A_.iso(A_.addMonths(start, r.closedMonth - 1));
      else r.closedDate = '';
    });
    return result;
  }

  /** Обратный расчёт: сколько нужно в месяц, чтобы закрыть всё к дате */
  function requiredPayment(targetISO) {
    const A_ = A();
    const active = A_.state.sources.filter(s => s.direction !== 'in' && !A_.isClosed(s));
    const total = A_.round2(active.reduce((a, s) => a + A_.balanceOf(s), 0));
    const start = A_.parseISO(A_.todayISO());
    const target = A_.parseISO(targetISO);
    if (!target || total <= 0) return { total, months: 0, perMonth: 0, feasible: false, targetISO };
    const months = Math.max(1, (target.getFullYear() - start.getFullYear()) * 12 + (target.getMonth() - start.getMonth()) + 1);
    const past = target < start;
    return {
      total, months, perMonth: Math.ceil(total / months / 100) * 100,
      perMonthExact: A_.round2(total / months),
      feasible: !past, targetISO, past
    };
  }

  /** План «по приоритету»: сколько нужно накопить, чтобы закрыть первые N долгов */
  function priorityLadder() {
    const A_ = A();
    const active = A_.activeOf('out');
    let acc = 0, months = 0;
    return active.map((s, i) => {
      const bal = A_.balanceOf(s);
      acc = A_.round2(acc + bal);
      return { source: s, index: i + 1, balance: bal, cumulative: acc };
    });
  }

  window.Calc = { simulate, requiredPayment, priorityLadder, ordered, ORDER_LABELS };
})();
