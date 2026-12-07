/* ===== app.js — роутер, действия, формы ===== */
(function () {
  'use strict';
  const A = window.App;
  const UI = window.UI;
  const Views = window.Views;

  /* ---------- служебное ---------- */
  function toast(msg, kind) {
    let t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(t._h);
    t._h = setTimeout(() => { t.className = 'toast'; }, 2600);
  }
  const render = () => renderRoute();

  function currentRoute() {
    const raw = (location.hash || '#/overview').replace(/^#\/?/, '');
    const parts = raw.split('/');
    return { name: parts[0] || 'overview', arg: decodeURIComponent(parts[1] || '') };
  }

  function renderRoute() {
    const { name, arg } = currentRoute();
    const view = Views[name] || Views.overview;
    document.getElementById('app').innerHTML = view(arg);
    document.querySelectorAll('.tabbar a').forEach(a => {
      const tab = a.dataset.tab;
      a.classList.toggle('active', tab === name || (name === 'card' && tab === 'debts'));
    });
    if (name !== 'card') window.scrollTo({ top: 0 });
  }
  window.renderApp = renderRoute;

  function closeModal() { UI.closeModal(); }

  /* ---------- действия ---------- */
  const actions = {
    'quick-pay': el => UI.modal(Views.payModal(el.dataset.id || '')),
    'new-debt': () => UI.modal(Views.debtModal('')),
    'edit-debt': el => UI.modal(Views.debtModal(el.dataset.id)),
    'close-modal': closeModal,
    'new-reward': () => UI.modal(Views.rewardModal()),

    'open-debt': el => { location.hash = '#/card/' + el.dataset.id; },

    'prio-up': el => reorder(el.dataset.id, -1),
    'prio-down': el => reorder(el.dataset.id, 1),

    'del-op': el => {
      const t = A.state.tx.find(x => x.id === el.dataset.id);
      if (!t) return;
      if (!confirm('Удалить операцию на ' + A.money(t.amount) + ' от ' + A.fmtDate(t.date) + '?')) return;
      A.state.tx = A.state.tx.filter(x => x.id !== el.dataset.id);
      A.save(); render(); toast('Операция удалена');
    },

    'del-debt': el => {
      const s = A.getSource(el.dataset.id);
      if (!s) return;
      if (!confirm('Удалить «' + s.name + '» вместе со всей историей операций? Это необратимо.')) return;
      A.state.sources = A.state.sources.filter(x => x.id !== s.id);
      A.state.tx = A.state.tx.filter(x => x.sourceId !== s.id);
      A.state.rewards = A.state.rewards.filter(r => !(r.type === 'source' && r.ref === s.id));
      A.save(); location.hash = '#/debts'; toast('Источник удалён');
    },

    'close-debt': el => {
      const s = A.getSource(el.dataset.id);
      if (!s) return;
      const bal = A.balanceOf(s);
      if (bal <= 0) return;
      if (!confirm('Закрыть «' + s.name + '»? Будет добавлено погашение на ' + A.money(bal) + ' с сегодняшней датой.')) return;
      A.state.tx.push({ id: A.uid('t'), sourceId: s.id, date: A.todayISO(), kind: 'pay', amount: bal, note: 'Закрытие остатка' });
      A.save(); render(); celebrate(s);
    },

    'claim-reward': el => {
      const r = A.state.rewards.find(x => x.id === el.dataset.id);
      if (!r) return;
      r.claimed = true;
      A.save(); render(); toast('Награда получена 🎉');
    },
    'del-reward': el => {
      const r = A.state.rewards.find(x => x.id === el.dataset.id);
      if (!r) return;
      if (!confirm('Удалить награду «' + r.title + '»?')) return;
      A.state.rewards = A.state.rewards.filter(x => x.id !== el.dataset.id);
      A.save(); render();
    },

    'demo': () => {
      if (A.state.sources.length && !confirm('Демо-данные заменят текущие данные. Продолжить?')) return;
      A.seedDemo(); render(); toast('Демо-данные загружены');
    },

    'wipe': () => {
      if (!confirm('Удалить все данные с этого устройства? Отменить будет нельзя.')) return;
      A.wipe(); location.hash = '#/overview'; render(); toast('Данные очищены');
    },

    'export-json': () => {
      const data = JSON.stringify({ sources: A.state.sources, tx: A.state.tx, rewards: A.state.rewards, settings: A.state.settings, meta: A.state.meta }, null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dolgi-' + A.todayISO() + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      toast('Файл сохранён');
    },
    'import-json': () => {
      const inp = document.querySelector('[data-import="json"]');
      if (inp) inp.click();
    },

    'sheets-connect': async () => {
      try {
        await window.Sheets.connect();
        toast('Google подключён');
        render();
      } catch (e) { toast(e.message || 'Ошибка подключения', 'err'); }
    },
    'sheets-structure': async () => {
      try {
        const added = await window.Sheets.createStructure();
        toast(added ? 'Добавлено листов: ' + added : 'Структура уже на месте');
      } catch (e) { toast(e.message || 'Ошибка', 'err'); }
    },
    'sheets-push': async () => {
      try {
        await window.Sheets.push();
        toast('Данные отправлены в таблицу');
        render();
      } catch (e) { toast(e.message || 'Ошибка отправки', 'err'); }
    },
    'sheets-pull': async () => {
      if (!confirm('Загрузить данные из Google Sheets? Локальные данные будут заменены.')) return;
      try {
        const r = await window.Sheets.pull();
        render();
        toast('Загружено: ' + r.sources + ' источников, ' + r.tx + ' операций');
      } catch (e) { toast(e.message || 'Ошибка загрузки', 'err'); }
    }
  };

  function reorder(id, delta) {
    const list = A.activeOf('out');
    const i = list.findIndex(s => s.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    list.forEach((s, k) => { s.priority = k + 1; });
    A.save(); render();
  }

  function celebrate(source) {
    const reward = source.reward || '';
    const rw = A.state.rewards.find(r => r.type === 'source' && r.ref === source.id && !r.claimed);
    UI.modal(
      '<div class="modal-head"><div class="modal-title">Долг закрыт 🎉</div>' +
      '<button class="modal-close" data-act="close-modal">×</button></div>' +
      '<div class="hero" style="border:0;box-shadow:none;padding:0">' +
      '<div class="hero-label">«' + UI.esc(source.name) + '» погашен полностью</div>' +
      '<div class="hero-value zero">' + A.money(A.startAmountOf(source)) + '</div>' +
      '<div class="hero-sub">Долг жил ' + A.humanDays(Math.max(0, A.daysBetween(A.parseISO(source.startDate), new Date()))) + '</div></div>' +
      (reward ? '<div class="notice" style="margin-top:14px">Ваша награда: <b>' + UI.esc(reward) + '</b>. Вы её заслужили.</div>' : '') +
      '<div class="form-actions">' +
      (rw ? '<button class="btn" data-act="claim-reward" data-id="' + rw.id + '" data-after="close">Забрать награду</button>' : '') +
      '<button class="btn btn-primary" data-act="close-modal">Готово</button></div>'
    );
  }

  /* ---------- формы ---------- */
  const forms = {
    debt(f) {
      const d = new FormData(f);
      const id = d.get('id');
      const name = String(d.get('name') || '').trim();
      if (!name) return;
      const payload = {
        name,
        counterparty: String(d.get('counterparty') || '').trim(),
        direction: d.get('direction') === 'in' ? 'in' : 'out',
        kind: String(d.get('kind') || 'other'),
        principal: A.num(d.get('principal')),
        startDate: String(d.get('startDate') || A.todayISO()),
        dueDate: String(d.get('dueDate') || ''),
        monthlyPlan: A.num(d.get('monthlyPlan')),
        note: String(d.get('note') || '').trim(),
        reward: String(d.get('reward') || '').trim()
      };
      if (id) {
        const s = A.getSource(id);
        if (s) Object.assign(s, payload);
      } else {
        const prio = A.activeOf('out').length + 1;
        const s = Object.assign({ id: A.uid('s'), priority: prio, createdAt: payload.startDate }, payload);
        A.state.sources.push(s);
        if (payload.reward) {
          A.state.rewards.push({ id: A.uid('r'), type: 'source', ref: s.id, title: payload.reward, note: 'За закрытие «' + name + '»', claimed: false });
        }
      }
      A.save(); closeModal(); render(); toast('Сохранено');
    },

    op(f) {
      const d = new FormData(f);
      const sourceId = String(d.get('sourceId') || '');
      const s = A.getSource(sourceId);
      if (!s) return;
      const amount = A.num(d.get('amount'));
      if (amount <= 0) return;
      const wasClosed = A.isClosed(s);
      A.state.tx.push({
        id: A.uid('t'),
        sourceId,
        date: String(d.get('date') || A.todayISO()),
        kind: d.get('kind') === 'charge' ? 'charge' : 'pay',
        amount,
        note: String(d.get('note') || '').trim()
      });
      A.save(); closeModal(); render();
      const nowClosed = A.isClosed(s);
      if (!wasClosed && nowClosed) celebrate(s);
      else toast('Операция добавлена');
    },

    calc(f) {
      const d = new FormData(f);
      const budget = A.num(d.get('budget'));
      const strategy = String(d.get('strategy') || 'priority');
      const startISO = String(d.get('startISO') || A.todayISO());
      A.state.settings.monthlyBudget = budget;
      A.state.settings.strategy = strategy;
      A.state.settings.calcStart = startISO;
      A.ui.calc = window.Calc.simulate({ budget, strategy, startISO });
      A.save();
      render();
    },

    'calc-rev'(f) {
      const d = new FormData(f);
      A.ui.calcRev = window.Calc.requiredPayment(String(d.get('targetISO') || ''));
      render();
    },

    reward(f) {
      const d = new FormData(f);
      const type = String(d.get('type') || 'percent');
      let ref = '';
      if (type === 'source') ref = String(d.get('refSource') || '');
      else ref = A.num(d.get('refNum')) || (type === 'percent' ? 50 : type === 'closed' ? 1 : 30);
      const title = String(d.get('title') || '').trim();
      if (!title) return;
      A.state.rewards.push({ id: A.uid('r'), type, ref, title, note: String(d.get('note') || '').trim(), claimed: false });
      A.save(); closeModal(); render(); toast('Награда добавлена');
    },

    sheets(f) {
      const d = new FormData(f);
      A.state.settings.clientId = String(d.get('clientId') || '').trim();
      A.state.settings.sheetId = String(d.get('sheetId') || '').trim();
      A.state.settings.autoSync = d.get('autoSync') === 'on';
      A.save(); render(); toast('Настройки сохранены');
    }
  };

  /* ---------- делегирование ---------- */
  document.addEventListener('click', e => {
    const overlay = e.target.closest('[data-overlay]');
    const actionEl = e.target.closest('[data-act]');

    if (actionEl) {
      const act = actionEl.dataset.act;
      if (act === 'claim-reward' && actionEl.dataset.after === 'close') {
        actions['claim-reward'](actionEl);
        closeModal();
        render();
        return;
      }
      if (actions[act]) {
        e.preventDefault();
        actions[act](actionEl);
        return;
      }
    }
    if (overlay && e.target === overlay) closeModal();
  });

  document.addEventListener('submit', e => {
    const f = e.target.closest('[data-form]');
    if (!f) return;
    e.preventDefault();
    const fn = forms[f.dataset.form];
    if (fn) fn(f);
  });

  document.addEventListener('change', e => {
    const inp = e.target.closest('[data-import="json"]');
    if (!inp || !inp.files || !inp.files[0]) return;
    const file = inp.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!data || !Array.isArray(data.sources)) throw new Error('Неверный формат файла');
        A.replaceAll(data);
        A.save(); render();
        toast('Данные загружены');
      } catch (err) {
        toast('Не удалось прочитать файл: ' + err.message, 'err');
      }
      inp.value = '';
    };
    reader.readAsText(file);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  /* ---------- старт ---------- */
  A.load();
  window.addEventListener('hashchange', renderRoute);
  if (!location.hash) location.hash = '#/overview';
  renderRoute();

  // если задан автосинк — подтянуть данные при запуске
  if (A.state.settings.autoSync && A.state.settings.sheetId && A.state.settings.clientId) {
    window.Sheets.connect()
      .then(() => window.Sheets.pull())
      .then(() => render())
      .catch(err => console.warn('Автосинхронизация:', err.message));
  }
})();

/* ---------- офлайн-кэш (только при запуске по http/https) ---------- */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
