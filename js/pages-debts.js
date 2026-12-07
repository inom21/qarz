/* ===== pages-debts.js — список долгов, карточка источника, формы ===== */
(function () {
  'use strict';
  const A = () => window.App;
  const UI = () => window.UI;
  window.Views = window.Views || {};

  /* ---------- строка в списке ---------- */
  function debtRow(s, opts) {
    opts = opts || {};
    const bal = A().balanceOf(s);
    const start = A().startAmountOf(s);
    const paid = A().paidOf(s);
    const pct = start > 0 ? (paid / start) * 100 : 0;
    const closed = A().isClosed(s);
    const isIn = s.direction === 'in';
    const tags = [];
    if (opts.showPriority && !closed && !isIn) tags.push('<span class="prio-badge">' + (A().num(s.priority) || 1) + '</span>');
    if (s.kind && s.kind !== 'other') tags.push('<span class="tag">' + UI().esc(UI().kindLabel(s.kind)) + '</span>');
    if (closed) tags.push('<span class="tag green">закрыт</span>');
    if (s.reward && !closed) tags.push('<span class="tag amber">🎁</span>');

    const metaBits = [];
    if (s.counterparty) metaBits.push(UI().esc(s.counterparty));
    metaBits.push('от ' + A().fmtDate(s.startDate));
    if (closed) metaBits.push('закрыт ' + A().fmtDate(A().closeDateOf(s)));

    return '<button class="card debt-item" data-act="open-debt" data-id="' + s.id + '" style="display:block;width:100%;text-align:left">' +
      '<div class="spread" style="align-items:flex-start">' +
        '<div class="debt-main">' +
          '<div class="debt-name">' + tags.join(' ') + ' <span>' + UI().esc(s.name) + '</span></div>' +
          '<div class="debt-meta">' + metaBits.join(' · ') + '</div>' +
        '</div>' +
        '<div class="debt-amount">' +
          '<b>' + (closed ? A().money(start) : A().money(bal)) + '</b>' +
          '<span>' + (closed ? 'выплачено полностью' : (isIn ? 'мне должны' : 'осталось')) + '</span>' +
        '</div>' +
      '</div>' +
      (closed ? '' : '<div style="margin-top:10px" class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>') +
      '</button>';
  }

  /* ---------- страница «Долги» ---------- */
  window.Views.debts = function () {
    const active = A().activeOf('out');
    const closed = A().closedOf('out');
    const inn = A().state.sources.filter(s => s.direction === 'in')
      .sort((a, b) => (A().isClosed(a) ? 1 : 0) - (A().isClosed(b) ? 1 : 0));
    const st = A().stats();

    let html = '<div class="stack">';

    html += '<div class="spread"><h1 style="font-size:19px">Я должен</h1>' +
      '<button class="btn btn-primary btn-sm" data-act="new-debt">+ Источник</button></div>';

    if (!active.length) {
      html += '<div class="card empty"><b>Активных долгов нет</b>' +
        (closed.length ? 'Всё закрыто — это победа. История ниже.' : 'Добавьте первый источник, чтобы начать учёт.') + '</div>';
    } else {
      html += '<div class="notice">Общий остаток <b>' + A().money(st.totalDebt) + '</b> по ' +
        active.length + ' ' + UI().plural(active.length, 'источнику', 'источникам', 'источникам') +
        '. Порядок = приоритет погашения. Меняйте стрелками.</div>';

      html += '<div class="stack" style="gap:10px">';
      active.forEach((s, i) => {
        html += '<div style="position:relative">' + debtRow(s, { showPriority: true });
        html += '<div class="row" style="gap:6px;position:absolute;right:8px;bottom:-2px;background:#fff;padding:2px 4px;border-radius:8px">' +
          '<button class="btn btn-sm" data-act="prio-up" data-id="' + s.id + '" ' + (i === 0 ? 'disabled' : '') + ' title="Выше">▲</button>' +
          '<button class="btn btn-sm" data-act="prio-down" data-id="' + s.id + '" ' + (i === active.length - 1 ? 'disabled' : '') + ' title="Ниже">▼</button>' +
          '<button class="btn btn-sm" data-act="quick-pay" data-id="' + s.id + '">Платёж</button>' +
          '</div></div>';
      });
      html += '</div>';
    }

    if (inn.length) {
      html += '<div class="section-title">Мне должны' + (st.owedToMe > 0 ? ' · ' + A().money(st.owedToMe) : '') + '</div>';
      html += '<div class="stack" style="gap:10px">' + inn.map(s => debtRow(s)).join('') + '</div>';
    }

    if (closed.length) {
      html += '<div class="section-title">Закрытые долги · ' + closed.length + '</div>';
      html += '<div class="stack" style="gap:10px">' + closed.map(s => debtRow(s)).join('') + '</div>';
      html += '<div class="notice">Средний срок жизни долга — <b>' + A().humanDays(st.avgClose) + '</b>' +
        (st.fastest ? '. Быстрее всего: <b>' + UI().esc(st.fastest.source.name) + '</b> — ' + A().humanDays(st.fastest.days) : '') +
        (st.longest ? '. Дольше всего: <b>' + UI().esc(st.longest.source.name) + '</b> — ' + A().humanDays(st.longest.days) : '') + '.</div>';
    }

    html += '<button class="btn btn-block" data-act="new-debt">+ Добавить источник долга</button>';
    html += '</div>';
    return html;
  };

  /* ---------- карточка источника ---------- */
  window.Views.card = function (id) {
    const s = A().getSource(id);
    if (!s) return '<div class="card empty"><b>Источник не найден</b><a href="#/debts">К списку долгов</a></div>';

    const bal = A().balanceOf(s);
    const start = A().startAmountOf(s);
    const paid = A().paidOf(s);
    const pct = start > 0 ? Math.min(100, (paid / start) * 100) : 0;
    const closed = A().isClosed(s);
    const isIn = s.direction === 'in';
    const txs = A().txOf(s.id).slice().reverse();
    const openedDays = s.startDate ? Math.max(0, A().daysBetween(A().parseISO(s.startDate), new Date())) : 0;
    const closeISO = A().closeDateOf(s);
    const lifeDays = closeISO ? Math.max(0, A().daysBetween(A().parseISO(s.startDate), A().parseISO(closeISO))) : openedDays;

    let due = '';
    if (s.dueDate) {
      const dLeft = A().daysBetween(new Date(), A().parseISO(s.dueDate));
      due = A().fmtDate(s.dueDate) + (closed ? '' : (dLeft < 0 ? ' · просрочено на ' + A().humanDays(-dLeft) : ' · через ' + A().humanDays(dLeft)));
    }

    let html = '<div class="stack">';
    html += '<div class="spread"><a href="#/debts" class="btn btn-sm">← Назад</a>' +
      '<div class="row" style="gap:6px">' +
      (closed ? '' : '<button class="btn btn-sm btn-primary" data-act="quick-pay" data-id="' + s.id + '">+ Операция</button>') +
      '<button class="btn btn-sm" data-act="edit-debt" data-id="' + s.id + '">Изменить</button>' +
      '</div></div>';

    html += '<div class="hero">' +
      '<div class="spread" style="align-items:flex-start">' +
        '<div><div class="hero-label">' + (isIn ? 'Мне должны' : closed ? 'Долг закрыт' : 'Осталось вернуть') + '</div>' +
        '<div class="hero-value' + (closed ? ' zero' : '') + '">' + A().money(closed ? start : bal) + '</div>' +
        '<div class="hero-sub">' + UI().esc(s.name) + (s.counterparty ? ' · ' + UI().esc(s.counterparty) : '') + '</div></div>' +
        '<div style="text-align:right">' +
          (closed ? '<span class="tag green">закрыт</span>' : (s.reward ? '<span class="tag amber">🎁 ' + UI().esc(s.reward) + '</span>' : '')) +
          (s.kind && s.kind !== 'other' ? '<div style="margin-top:6px"><span class="tag">' + UI().kindLabel(s.kind) + '</span></div>' : '') +
        '</div>' +
      '</div>' +
      '<div style="margin-top:14px">' + UI().progress(pct, closed ? 'green' : '') + '</div>' +
      '<div class="spread" style="margin-top:6px;font-size:12px;color:var(--muted)">' +
        '<span>выплачено ' + A().money(paid) + ' из ' + A().money(start) + '</span>' +
        '<span class="mono">' + pct.toFixed(0) + '%</span>' +
      '</div>' +
      '</div>';

    html += '<div class="card"><dl class="kv">' +
      '<dt>Стартовая сумма</dt><dd>' + A().money(A().num(s.principal)) + '</dd>' +
      (A().chargesOf(s) > 0 ? '<dt>Начислено дополнительно</dt><dd>' + A().money(A().chargesOf(s)) + '</dd>' : '') +
      '<dt>Выплачено</dt><dd style="color:var(--green)">' + A().money(paid) + '</dd>' +
      '<dt>' + (isIn ? 'Ещё должны мне' : 'Остаток') + '</dt><dd>' + A().money(bal) + '</dd>' +
      '<dt>Дата открытия</dt><dd>' + A().fmtDate(s.startDate) + '</dd>' +
      '<dt>' + (closed ? 'Срок жизни долга' : 'В долгах уже') + '</dt><dd>' + A().humanDays(closed ? lifeDays : openedDays) + '</dd>' +
      (due ? '<dt>Срок возврата</dt><dd>' + due + '</dd>' : '') +
      (s.monthlyPlan ? '<dt>Плановый платёж</dt><dd>' + A().money(A().num(s.monthlyPlan)) + ' / мес</dd>' : '') +
      (!isIn && !closed ? '<dt>Приоритет</dt><dd>№' + (A().num(s.priority) || 1) + '</dd>' : '') +
      '</dl>' +
      (s.note ? '<hr class="sep"><div style="font-size:13px;color:var(--muted)">' + UI().esc(s.note) + '</div>' : '') +
      '</div>';

    /* операции */
    html += '<div class="card">' +
      '<div class="spread" style="margin-bottom:6px"><h2 style="font-size:15px">История операций</h2>' +
      '<span class="tag">' + txs.length + '</span></div>';
    if (!txs.length) {
      html += '<div class="empty" style="padding:14px 4px">Пока нет ни одной операции</div>';
    } else {
      html += txs.map(t => {
        const isCharge = t.kind === 'charge';
        return '<div class="op">' +
          '<div class="op-icon' + (isCharge ? ' charge' : '') + '">' + (isCharge ? '+' : '−') + '</div>' +
          '<div class="op-main"><div class="op-title">' + (isCharge ? 'Увеличение долга' : (isIn ? 'Мне вернули' : 'Платёж')) + '</div>' +
          '<div class="op-sub">' + A().fmtDate(t.date) + (t.note ? ' · ' + UI().esc(t.note) : '') + '</div></div>' +
          '<div class="op-amount' + (isCharge ? ' charge' : '') + '">' + A().money(t.amount) + '</div>' +
          '<button class="op-del" data-act="del-op" data-id="' + t.id + '" title="Удалить">×</button>' +
          '</div>';
      }).join('');
    }
    html += '<hr class="sep">' +
      '<form data-form="op">' +
        '<input type="hidden" name="sourceId" value="' + s.id + '">' +
        '<div class="grid2">' +
          UI().field('Сумма, ₽', UI().input('amount', '', { inputmode: 'decimal', placeholder: '0', required: true })) +
          UI().field('Дата', UI().input('date', A().todayISO(), { type: 'date' })) +
        '</div>' +
        '<div class="grid2">' +
          UI().field('Тип', '<select name="kind"><option value="pay">' + (isIn ? 'Мне вернули' : 'Погашение') + '</option><option value="charge">Увеличить долг</option></select>') +
          UI().field('Комментарий', UI().input('note', '', { placeholder: 'необязательно' })) +
        '</div>' +
        '<button class="btn btn-primary btn-block" type="submit">Добавить операцию</button>' +
      '</form>' +
      '</div>';

    /* действия */
    html += '<div class="row">' +
      (!closed ? '<button class="btn" data-act="close-debt" data-id="' + s.id + '">Закрыть долг полностью</button>' : '') +
      '<button class="btn btn-danger" data-act="del-debt" data-id="' + s.id + '">Удалить</button>' +
      '</div>';
    html += '</div>';
    return html;
  };

  /* ---------- форма источника (модалка) ---------- */
  window.Views.debtModal = function (id) {
    const s = id ? A().getSource(id) : null;
    const isNew = !s;
    const v = s || { name: '', counterparty: '', direction: 'out', kind: 'other', principal: '', startDate: A().todayISO(), dueDate: '', monthlyPlan: '', note: '', reward: '', priority: (A().activeOf('out').length + 1) };
    const kindOpts = Object.keys(UI().KIND_LABELS).map(k =>
      '<option value="' + k + '"' + (v.kind === k ? ' selected' : '') + '>' + UI().KIND_LABELS[k] + '</option>').join('');

    return '<div class="modal-head"><div class="modal-title">' + (isNew ? 'Новый источник' : 'Изменить источник') + '</div>' +
      '<button class="modal-close" data-act="close-modal">×</button></div>' +
      '<form data-form="debt">' +
        '<input type="hidden" name="id" value="' + (s ? s.id : '') + '">' +
        UI().field('Название', UI().input('name', v.name, { placeholder: 'Кредитная карта, займ у Марата…', required: true })) +
        '<div class="grid2">' +
          UI().field('Кому / источник', UI().input('counterparty', v.counterparty, { placeholder: 'Сбербанк, Марат…' })) +
          UI().field('Тип', '<select name="kind">' + kindOpts + '</select>') +
        '</div>' +
        UI().field('Направление', '<select name="direction">' +
          '<option value="out"' + (v.direction !== 'in' ? ' selected' : '') + '>Я должен</option>' +
          '<option value="in"' + (v.direction === 'in' ? ' selected' : '') + '>Мне должны</option></select>') +
        '<div class="grid2">' +
          UI().field('Сумма, ₽', UI().input('principal', A().num(v.principal) || '', { inputmode: 'decimal', placeholder: '0', required: true })) +
          UI().field('Дата открытия', UI().input('startDate', v.startDate, { type: 'date' })) +
        '</div>' +
        '<div class="grid2">' +
          UI().field('Срок возврата', UI().input('dueDate', v.dueDate, { type: 'date' }), 'можно оставить пустым') +
          UI().field('Плановый платёж', UI().input('monthlyPlan', A().num(v.monthlyPlan) || '', { inputmode: 'decimal', placeholder: 'в месяц' })) +
        '</div>' +
        UI().field('Приз за погашение', UI().input('reward', v.reward, { placeholder: 'наушники, ужин, поездка…' }), 'Покажется в наградах и в карточке') +
        UI().field('Заметка', '<textarea name="note" placeholder="Договорённости, детали">' + UI().esc(v.note) + '</textarea>') +
        '<div class="form-actions">' +
          '<button type="button" class="btn" data-act="close-modal">Отмена</button>' +
          '<button type="submit" class="btn btn-primary">' + (isNew ? 'Создать' : 'Сохранить') + '</button>' +
        '</div>' +
      '</form>';
  };

  /* ---------- форма быстрой операции (модалка) ---------- */
  window.Views.payModal = function (presetId) {
    const active = A().state.sources.filter(s => !A().isClosed(s) || s.id === presetId);
    if (!active.length) {
      return '<div class="modal-head"><div class="modal-title">Платёж</div><button class="modal-close" data-act="close-modal">×</button></div>' +
        '<div class="notice">Нет активных источников. <b>Сначала добавьте долг.</b></div>' +
        '<div class="form-actions"><button class="btn btn-primary" data-act="new-debt">+ Добавить долг</button></div>';
    }
    const sel = presetId || active[0].id;
    const opts = active.map(s =>
      '<option value="' + s.id + '"' + (s.id === sel ? ' selected' : '') + '>' +
      UI().esc(s.name) + (s.direction === 'in' ? ' · мне должны' : ' · ' + A().money(A().balanceOf(s))) + '</option>').join('');

    return '<div class="modal-head"><div class="modal-title">Новая операция</div>' +
      '<button class="modal-close" data-act="close-modal">×</button></div>' +
      '<form data-form="op">' +
        UI().field('Источник', '<select name="sourceId">' + opts + '</select>') +
        '<div class="grid2">' +
          UI().field('Сумма, ₽', UI().input('amount', '', { inputmode: 'decimal', placeholder: '0', required: true })) +
          UI().field('Дата', UI().input('date', A().todayISO(), { type: 'date' })) +
        '</div>' +
        UI().field('Тип', '<select name="kind"><option value="pay">Погашение</option><option value="charge">Увеличить долг (проценты, новый займ)</option></select>') +
        UI().field('Комментарий', UI().input('note', '', { placeholder: 'необязательно' })) +
        '<div class="form-actions"><button type="button" class="btn" data-act="close-modal">Отмена</button>' +
        '<button type="submit" class="btn btn-primary">Сохранить</button></div>' +
      '</form>';
  };
})();
