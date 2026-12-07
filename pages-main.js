/* ===== pages-main.js — обзор, расчёт, награды, настройки ===== */
(function () {
  'use strict';
  const A = () => window.App;
  const UI = () => window.UI;
  window.Views = window.Views || {};

  /* ================= ОБЗОР ================= */
  window.Views.overview = function () {
    const st = A().stats();
    if (!st.hasData) {
      return '<div class="stack">' +
        '<div class="hero"><div class="hero-label">Учёт личных долгов</div>' +
        '<div class="hero-value" style="font-size:26px">С чего начнём?</div>' +
        '<div class="hero-sub">Добавьте источники долгов — дальше всё посчитается само: сколько выплачено, сколько осталось, когда закроете и что за это получите.</div></div>' +
        '<button class="btn btn-primary btn-block" data-act="new-debt">+ Добавить первый долг</button>' +
        '<button class="btn btn-block" data-act="demo">Посмотреть на демо-данных</button>' +
        '<div class="notice">Данные хранятся <b>на этом устройстве</b> и никуда не отправляются. Синхронизацию с Google Sheets можно включить позже в разделе «Ещё».</div>' +
        '</div>';
    }

    const active = A().activeOf('out');
    const top = active.slice(0, 3);
    const nr = A().nextReward();

    let html = '<div class="stack">';

    html += '<div class="hero">' +
      '<div class="hero-label">' + (active.length ? 'Я должен сейчас' : 'Долгов нет') + '</div>' +
      '<div class="hero-value' + (active.length ? '' : ' zero') + '">' + A().money(st.totalDebt) + '</div>' +
      '<div class="hero-sub">' + (active.length ? active.length + ' ' + UI().plural(active.length, 'активный источник', 'активных источника', 'активных источников') : 'Чисто. Так и держать.') + '</div>' +
      '<div style="margin-top:14px">' + UI().progress(st.percent, 'green') + '</div>' +
      '<div class="spread" style="margin-top:6px;font-size:12px;color:var(--muted)">' +
      '<span>выплачено ' + A().money(st.totalPaid) + ' из ' + A().money(st.totalStart) + '</span>' +
      '<span class="mono">' + st.percent.toFixed(0) + '%</span></div></div>';

    html += '<div class="metrics">' +
      '<div class="metric"><div class="metric-label">Выплачено всего</div><div class="metric-value sm">' + A().money(st.totalPaid) + '</div><div class="metric-note">за всё время</div></div>' +
      '<div class="metric"><div class="metric-label">Закрыто долгов</div><div class="metric-value">' + st.closedCount + '</div><div class="metric-note">' + (st.avgClose ? 'в среднем за ' + A().humanDays(st.avgClose) : 'пока ни одного') + '</div></div>' +
      '<div class="metric"><div class="metric-label">' + (active.length ? 'В долгах' : 'Выбирался') + '</div><div class="metric-value sm">' + A().humanDays(st.debtAgeDays) + '</div><div class="metric-note">с ' + A().fmtDate(st.firstDate) + '</div></div>' +
      '<div class="metric"><div class="metric-label">Без новых долгов</div><div class="metric-value sm">' + A().humanDays(st.streakDays) + '</div><div class="metric-note">с ' + A().fmtDate(st.lastNewDate) + '</div></div>' +
      '</div>';

    /* график выплат */
    html += '<div class="card"><div class="spread"><h2 style="font-size:15px">Выплаты по месяцам</h2>' +
      '<span class="tag">12 мес</span></div>' + UI().barChart(st.monthly) +
      '<div class="hint" style="font-size:11.5px;color:var(--muted-2);margin-top:6px">Сумма всех погашений за календарный месяц</div></div>';

    /* приоритеты */
    if (top.length) {
      html += '<div class="card"><div class="spread" style="margin-bottom:10px">' +
        '<h2 style="font-size:15px">Приоритет погашения</h2><a href="#/debts" style="font-size:12.5px">все →</a></div>' +
        '<div class="stack" style="gap:10px">' + top.map((s, i) => {
          const bal = A().balanceOf(s), start = A().startAmountOf(s);
          const pct = start > 0 ? (A().paidOf(s) / start) * 100 : 0;
          return '<button class="debt-item" data-act="open-debt" data-id="' + s.id + '" style="display:block">' +
            '<div class="spread"><div class="debt-main"><div class="debt-name"><span class="prio-badge">' + (i + 1) + '</span> ' + UI().esc(s.name) + '</div>' +
            '<div class="debt-meta">' + (s.counterparty ? UI().esc(s.counterparty) + ' · ' : '') + (s.reward ? '🎁 ' + UI().esc(s.reward) : 'без приза') + '</div></div>' +
            '<div class="debt-amount"><b>' + A().money(bal) + '</b><span>осталось</span></div></div>' +
            '<div style="margin-top:9px">' + UI().progress(pct) + '</div></button>';
        }).join('') + '</div></div>';
    }

    /* проекция */
    const budget = A().num(A().state.settings.monthlyBudget) ||
      A().state.sources.filter(s => s.direction !== 'in' && !A().isClosed(s)).reduce((a, s) => a + A().num(s.monthlyPlan), 0);
    if (budget > 0 && active.length) {
      const sim = window.Calc.simulate({ budget, strategy: A().state.settings.strategy, startISO: A().todayISO() });
      if (sim.months > 0) {
        const pts = sim.schedule.filter((p, i) => i === 0 || i % Math.max(1, Math.ceil(sim.schedule.length / 12)) === 0 || i === sim.schedule.length - 1)
          .map(p => ({ v: p.balance, label: A().fmtMonth(p.date, true) }));
        html += '<div class="card"><div class="spread"><h2 style="font-size:15px">Путь к нулю</h2>' +
          '<span class="tag blue">' + A().money(budget) + ' / мес</span></div>' +
          UI().lineChart(pts) +
          '<div class="notice" style="margin-top:10px">При ' + A().money(budget) + ' в месяц всё закроется к <b>' +
          A().fmtMonth(sim.closedDate) + '</b> — это ' + sim.months + ' ' + UI().plural(sim.months, 'месяц', 'месяца', 'месяцев') + '.</div></div>';
      }
    }

    /* награда */
    if (nr) {
      html += '<div class="card"><div class="spread" style="margin-bottom:8px"><h2 style="font-size:15px">Следующая награда</h2>' +
        '<a href="#/rewards" style="font-size:12.5px">все →</a></div>' +
        '<div class="reward"><div class="reward-icon">🎁</div><div class="reward-body">' +
        '<div class="reward-title">' + UI().esc(nr.r.title) + '</div>' +
        '<div class="reward-note">' + UI().esc(nr.p.label || nr.r.note || '') + '</div>' +
        '<div style="margin-top:8px">' + UI().progress(nr.p.pct, 'amber') + '</div></div></div></div>';
    }

    if (st.owedToMe > 0) {
      html += '<a class="card" href="#/debts" style="display:block"><div class="spread">' +
        '<div><div style="font-weight:650;font-size:14px">Мне должны</div>' +
        '<div style="font-size:12px;color:var(--muted)">учтено ' + A().state.sources.filter(s => s.direction === 'in' && !A().isClosed(s)).length + '</div></div>' +
        '<div style="font-weight:720;font-size:17px;color:var(--green)">' + A().money(st.owedToMe) + '</div></div></a>';
    }

    html += '</div>';
    return html;
  };

  /* ================= РАСЧЁТ ================= */
  window.Views.calc = function () {
    const s = A().state.settings;
    const active = A().activeOf('out');
    const total = active.reduce((a, x) => a + A().balanceOf(x), 0);
    const planSum = active.reduce((a, x) => a + A().num(x.monthlyPlan), 0);
    const budget = A().num(s.monthlyBudget) || planSum;
    const res = A().ui.calc;
    const rev = A().ui.calcRev;

    let html = '<div class="stack">';
    html += '<div class="hero"><div class="hero-label">Калькулятор погашения</div>' +
      '<div class="hero-value">' + A().money(total) + '</div>' +
      '<div class="hero-sub">' + active.length + ' ' + UI().plural(active.length, 'активный долг', 'активных долга', 'активных долгов') +
      (planSum ? ' · плановые платежи ' + A().money(planSum) + ' / мес' : '') + '</div></div>';

    if (!active.length) {
      html += '<div class="card empty"><b>Считать нечего</b>Все долги закрыты.</div></div>';
      return html;
    }

    html += '<div class="card"><h2 style="font-size:15px;margin-bottom:12px">Сколько я могу платить в месяц?</h2>' +
      '<form data-form="calc">' +
      '<div class="grid2">' +
      UI().field('Бюджет на погашение, ₽/мес', UI().input('budget', budget || '', { inputmode: 'decimal', placeholder: '0', required: true })) +
      UI().field('Стратегия', '<select name="strategy">' +
        '<option value="priority"' + (s.strategy === 'priority' ? ' selected' : '') + '>По моему приоритету</option>' +
        '<option value="small"' + (s.strategy === 'small' ? ' selected' : '') + '>Сначала маленькие</option>' +
        '<option value="big"' + (s.strategy === 'big' ? ' selected' : '') + '>Сначала крупные</option>' +
        '<option value="due"' + (s.strategy === 'due' ? ' selected' : '') + '>Сначала с ближайшим сроком</option>' +
        '</select>') +
      '</div>' +
      UI().field('Начать с', UI().input('startISO', s.calcStart || A().todayISO(), { type: 'date' })) +
      '<button class="btn btn-primary btn-block" type="submit">Рассчитать</button>' +
      '</form></div>';

    if (res && res.rows) {
      if (!res.feasible) {
        html += '<div class="card"><div class="notice"><b>Не хватает на погашение.</b> При ' + A().money(res.budget) +
          ' в месяц остаток уходит в ноль только частично. Увеличьте бюджет.</div></div>';
      } else {
        const pts = res.schedule.length > 1
          ? res.schedule.filter((p, i) => i === 0 || i % Math.max(1, Math.ceil(res.schedule.length / 12)) === 0 || i === res.schedule.length - 1)
            .map(p => ({ v: p.balance, label: A().fmtMonth(p.date, true) }))
          : [{ v: res.total, label: '' }, { v: 0, label: '' }];

        html += '<div class="card"><div class="spread"><h2 style="font-size:15px">Результат</h2>' +
          '<span class="tag blue">' + UI().esc(res.strategyLabel) + '</span></div>' +
          '<div class="metrics" style="margin-top:12px;grid-template-columns:1fr 1fr">' +
          '<div class="metric"><div class="metric-label">Свобода</div><div class="metric-value sm">' + A().fmtMonth(res.closedDate) + '</div><div class="metric-note">через ' + res.months + ' мес.</div></div>' +
          '<div class="metric"><div class="metric-label">Средний платёж</div><div class="metric-value sm">' + A().money(res.perMonth) + '</div><div class="metric-note">в месяц</div></div>' +
          '</div>' + UI().lineChart(pts) + '</div>';

        html += '<div class="card"><h2 style="font-size:15px;margin-bottom:10px">График по источникам</h2>' +
          '<table class="tbl"><thead><tr><th>№</th><th>Источник</th><th class="num">Остаток</th><th class="num">Закрытие</th></tr></thead><tbody>' +
          res.rows.map(r => '<tr><td class="dim">' + r.order + '</td>' +
            '<td>' + UI().esc(r.name) + '</td>' +
            '<td class="num">' + A().money(r.balance) + '</td>' +
            '<td class="num">' + (r.closedDate ? A().fmtMonth(r.closedDate, true) : '—') + '</td></tr>').join('') +
          '</tbody></table></div>';
      }
    }

    /* накопительная лестница приоритетов */
    const ladder = window.Calc.priorityLadder();
    if (ladder.length) {
      html += '<div class="card"><h2 style="font-size:15px;margin-bottom:4px">Сколько нужно, чтобы закрыть первые N</h2>' +
        '<div style="font-size:12px;color:var(--muted);margin-bottom:10px">По вашему приоритету — накопительная сумма</div>' +
        '<table class="tbl"><thead><tr><th>№</th><th>Источник</th><th class="num">Итого нужно</th></tr></thead><tbody>' +
        ladder.map(l => '<tr><td class="dim">' + l.index + '</td><td>' + UI().esc(l.source.name) + '</td>' +
          '<td class="num">' + A().money(l.cumulative) + '</td></tr>').join('') +
        '</tbody></table></div>';
    }

    /* обратный расчёт */
    html += '<div class="card"><h2 style="font-size:15px;margin-bottom:12px">Хочу закрыть всё к дате</h2>' +
      '<form data-form="calc-rev">' +
      UI().field('Целевая дата', UI().input('targetISO', (rev && rev.targetISO) || '', { type: 'date', required: true })) +
      '<button class="btn btn-block" type="submit">Сколько нужно в месяц</button></form>';
    if (rev) {
      if (!rev.feasible) {
        html += '<div class="notice" style="margin-top:12px">Дата уже прошла — выберите будущую.</div>';
      } else {
        html += '<div class="notice" style="margin-top:12px">Нужно <b>' + A().money(rev.perMonth) + '</b> в месяц (' +
          rev.months + ' ' + UI().plural(rev.months, 'месяц', 'месяца', 'месяцев') + '), чтобы закрыть ' + A().money(rev.total) + ' к ' + A().fmtDate(rev.targetISO) + '.</div>';
      }
    }
    html += '</div>';

    html += '</div>';
    return html;
  };

  /* ================= НАГРАДЫ ================= */
  window.Views.rewards = function () {
    const list = A().state.rewards.map(r => ({ r, p: A().rewardProgress(r) }));
    const done = list.filter(x => x.p.done || x.r.claimed);
    const open = list.filter(x => !x.p.done && !x.r.claimed).sort((a, b) => b.p.pct - a.p.pct);

    let html = '<div class="stack">';
    html += '<div class="spread"><h1 style="font-size:19px">Награды</h1>' +
      '<button class="btn btn-primary btn-sm" data-act="new-reward">+ Награда</button></div>';
    html += '<div class="notice">Приз — это не расход, а <b>топливо</b>. Привяжите его к закрытию долга или к рубежу — прогресс считается сам.</div>';

    if (!list.length) {
      html += '<div class="card empty"><b>Наград пока нет</b>Добавьте первую — например, за закрытие ближайшего по приоритету долга.</div>';
    }

    if (open.length) {
      html += '<div class="section-title">В процессе</div>';
      html += open.map(x => {
        const r = x.r;
        return '<div class="card"><div class="reward"><div class="reward-icon">🎁</div><div class="reward-body">' +
          '<div class="spread"><div class="reward-title">' + UI().esc(r.title) + '</div>' +
          '<span class="tag amber">' + Math.round(x.p.pct) + '%</span></div>' +
          (r.note ? '<div class="reward-note">' + UI().esc(r.note) + '</div>' : '') +
          '<div style="margin-top:8px">' + UI().progress(x.p.pct, 'amber') + '</div>' +
          '<div class="spread" style="margin-top:6px"><span style="font-size:11.5px;color:var(--muted-2)">' + UI().esc(x.p.label) + '</span>' +
          '<button class="btn btn-sm" data-act="claim-reward" data-id="' + r.id + '">Забрать</button></div>' +
          '</div></div></div>';
      }).join('');
    }

    if (done.length) {
      html += '<div class="section-title">Получено · ' + done.length + '</div>';
      html += done.map(x => {
        const r = x.r;
        return '<div class="card tight reward done" style="align-items:center"><div class="reward-icon">✓</div><div class="reward-body">' +
          '<div class="reward-title" style="text-decoration:line-through;color:var(--muted)">' + UI().esc(r.title) + '</div>' +
          (r.note ? '<div class="reward-note">' + UI().esc(r.note) + '</div>' : '') + '</div>' +
          '<button class="op-del" data-act="del-reward" data-id="' + r.id + '">×</button></div>';
      }).join('');
    }

    html += '</div>';
    return html;
  };

  window.Views.rewardModal = function () {
    const out = A().state.sources.filter(s => s.direction !== 'in');
    const srcOpts = out.map(s => '<option value="' + s.id + '">' + UI().esc(s.name) + '</option>').join('');
    return '<div class="modal-head"><div class="modal-title">Новая награда</div>' +
      '<button class="modal-close" data-act="close-modal">×</button></div>' +
      '<form data-form="reward">' +
      UI().field('За что', '<select name="type">' +
        '<option value="source">За закрытие конкретного долга</option>' +
        '<option value="percent">За выплату % от общего долга</option>' +
        '<option value="closed">За N закрытых долгов</option>' +
        '<option value="streak">За N дней без новых долгов</option>' +
        '</select>') +
      UI().field('Какой долг', '<select name="refSource">' + srcOpts + '</select>', 'для первого варианта') +
      '<div class="grid2">' +
      UI().field('% или количество', UI().input('refNum', '', { inputmode: 'decimal', placeholder: '50 / 3 / 90' }), 'для остальных вариантов') +
      UI().field('Название', UI().input('title', '', { placeholder: 'Наушники, поездка…', required: true })) +
      '</div>' +
      UI().field('Заметка', UI().input('note', '', { placeholder: 'необязательно' })) +
      '<div class="form-actions"><button type="button" class="btn" data-act="close-modal">Отмена</button>' +
      '<button type="submit" class="btn btn-primary">Добавить</button></div></form>';
  };

  /* ================= НАСТРОЙКИ ================= */
  window.Views.settings = function () {
    const s = A().state.settings;
    let html = '<div class="stack">';
    html += '<h1 style="font-size:19px">Ещё</h1>';

    /* Google Sheets */
    html += '<div class="card"><div class="spread" style="margin-bottom:6px">' +
      '<h2 style="font-size:15px">Google Sheets</h2>' +
      '<span class="tag ' + (window.Sheets.token ? 'green' : '') + '">' + (window.Sheets.token ? 'подключено' : 'не подключено') + '</span></div>' +
      '<div style="font-size:12.5px;color:var(--muted);margin-bottom:12px">Таблица работает как бэкенд: приложение читает и пишет данные напрямую в неё. Своего сервера нет. Нужен интернет и адрес <b>https://</b> (или localhost) — из локального файла вход в Google не работает.</div>' +
      '<form data-form="sheets">' +
      UI().field('OAuth Client ID', UI().input('clientId', s.clientId, { placeholder: 'xxxx.apps.googleusercontent.com' })) +
      UI().field('ID таблицы', UI().input('sheetId', s.sheetId, { placeholder: 'из адреса /spreadsheets/d/ID/edit' })) +
      '<label style="display:flex;gap:8px;align-items:center;font-size:13.5px;margin:4px 0 12px">' +
      '<input type="checkbox" name="autoSync" style="width:auto"' + (s.autoSync ? ' checked' : '') + '> Автоматически отправлять изменения</label>' +
      '<button class="btn btn-block" type="submit">Сохранить настройки</button>' +
      '</form>' +
      '<div class="row" style="margin-top:10px">' +
      '<button class="btn" data-act="sheets-connect">Подключить Google</button>' +
      '<button class="btn" data-act="sheets-structure">Создать листы</button>' +
      '<button class="btn" data-act="sheets-push">Отправить в Sheets</button>' +
      '<button class="btn" data-act="sheets-pull">Загрузить из Sheets</button>' +
      '</div>' +
      '<div class="notice" style="margin-top:12px">Порядок: создайте пустую таблицу в Google Sheets → вставьте её ID → «Создать листы» → «Подключить Google» → «Отправить в Sheets».<br><br>Подробная инструкция — в файле <b>ИНСТРУКЦИЯ.md</b>.</div>' +
      '</div>';

    /* данные */
    html += '<div class="card"><h2 style="font-size:15px;margin-bottom:10px">Данные</h2>' +
      '<div class="row">' +
      '<button class="btn" data-act="export-json">Скачать резервную копию</button>' +
      '<button class="btn" data-act="import-json">Загрузить из файла</button>' +
      '<button class="btn" data-act="demo">Демо-данные</button>' +
      '<button class="btn btn-danger" data-act="wipe">Очистить всё</button>' +
      '</div>' +
      '<input type="file" accept=".json,application/json" data-import="json" style="display:none">' +
      '<div style="font-size:12px;color:var(--muted);margin-top:10px">Источников: ' + A().state.sources.length +
      ' · операций: ' + A().state.tx.length + ' · наград: ' + A().state.rewards.length + '</div></div>';

    /* о приложении */
    html += '<div class="card"><h2 style="font-size:15px;margin-bottom:8px">Как это устроено</h2>' +
      '<div style="font-size:13px;color:var(--muted);line-height:1.55">' +
      'Всё приложение — это один HTML-файл с локальным хранилищем браузера. Данные не уходят в интернет, пока вы сами не включите Google Sheets.<br><br>' +
      '<b>Остаток</b> = стартовая сумма + увеличения − погашения. Проценты не считаются автоматически: нужное увеличение добавьте операцией «Увеличить долг».<br><br>' +
      '<b>Приоритет</b> — порядок, в котором вы закрываете долги. Его использует калькулятор.<br><br>' +
      '<b>Долговой стаж</b> — дни с даты самого раннего долга. <b>Без новых долгов</b> — дни с даты последнего добавленного источника.</div></div>';

    html += '</div>';
    return html;
  };
})();
