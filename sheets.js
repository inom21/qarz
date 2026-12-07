/* ===== sheets.js — синхронизация с Google Sheets (без своего сервера) ===== */
(function () {
  'use strict';
  const A = () => window.App;
  const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
  const API = 'https://sheets.googleapis.com/v4/spreadsheets';

  const DEFS = [
    {
      title: 'Долги',
      headers: ['id', 'name', 'counterparty', 'direction', 'kind', 'principal', 'startDate', 'dueDate', 'priority', 'monthlyPlan', 'note', 'reward', 'createdAt']
    },
    {
      title: 'Операции',
      headers: ['id', 'sourceId', 'date', 'kind', 'amount', 'note']
    },
    {
      title: 'Награды',
      headers: ['id', 'type', 'ref', 'title', 'note', 'claimed']
    },
    {
      title: 'Настройки',
      headers: ['key', 'value']
    }
  ];

  const S = {
    token: null,
    tokenClient: null,
    status: 'off',       // off | connecting | ok | error
    message: '',
    timer: null,
    lastPush: 0,

    cfg() { return A().state.settings; },
    ready() { return !!(this.token && this.cfg().sheetId); },

    chip(text, cls) {
      const el = document.getElementById('syncChip');
      if (el) {
        el.textContent = text;
        el.className = 'brand-sub ' + (cls || '');
      }
    },

    ensureGIS() {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
      return new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.onload = () => res();
        s.onerror = () => rej(new Error('Не удалось загрузить Google Identity (нет интернета?)'));
        document.head.appendChild(s);
      });
    },

    async connect() {
      const cfg = this.cfg();
      if (!cfg.clientId) throw new Error('Укажите OAuth Client ID в настройках');
      this.status = 'connecting';
      this.chip('подключаюсь к Google…');
      await this.ensureGIS();
      return new Promise((res, rej) => {
        this.tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: cfg.clientId.trim(),
          scope: SCOPE,
          callback: resp => {
            if (resp && resp.error) { this.status = 'error'; this.chip('ошибка входа', 'err'); rej(new Error(resp.error)); return; }
            this.token = resp.access_token;
            this.status = 'ok';
            this.chip('Google Sheets подключён', 'ok');
            res(this.token);
          }
        });
        this.tokenClient.requestAccessToken({ prompt: '' });
      });
    },

    async api(path, opts) {
      opts = opts || {};
      if (!this.token) throw new Error('Нет доступа к Google. Нажмите «Подключить».');
      const res = await fetch(API + path, {
        method: opts.method || 'GET',
        headers: Object.assign({
          'Authorization': 'Bearer ' + this.token,
          'Content-Type': 'application/json'
        }, opts.headers || {}),
        body: opts.body ? JSON.stringify(opts.body) : undefined
      });
      if (res.status === 401) {
        this.token = null;
        throw new Error('Сессия Google истекла — подключитесь заново');
      }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
      if (!res.ok) {
        const msg = (data && data.error && data.error.message) || ('Ошибка Google API (' + res.status + ')');
        throw new Error(msg);
      }
      return data;
    },

    range(title, cell) {
      return encodeURIComponent("'" + title + "'!" + (cell || 'A:Z'));
    },

    /** Создать недостающие листы и записать заголовки */
    async createStructure() {
      const cfg = this.cfg();
      if (!cfg.sheetId) throw new Error('Укажите ID таблицы');
      const meta = await this.api('/' + cfg.sheetId + '?fields=sheets(properties(title))');
      const existing = ((meta && meta.sheets) || []).map(s => s.properties.title);
      const missing = DEFS.filter(d => existing.indexOf(d.title) === -1);
      if (missing.length) {
        await this.api('/' + cfg.sheetId + ':batchUpdate', {
          method: 'POST',
          body: { requests: missing.map(d => ({ addSheet: { properties: { title: d.title } } })) }
        });
      }
      for (const d of DEFS) {
        await this.api('/' + cfg.sheetId + '/values/' + this.range(d.title, 'A1') + '?valueInputOption=RAW', {
          method: 'PUT',
          body: { values: [d.headers] }
        });
      }
      return missing.length;
    },

    toRows(def, items) {
      return [def.headers].concat(items.map(item => def.headers.map(h => {
        const v = item[h];
        if (v === null || v === undefined) return '';
        if (typeof v === 'boolean') return v ? 'да' : 'нет';
        return String(v);
      })));
    },

    /** Отправить все локальные данные в таблицу */
    async push(silent) {
      const cfg = this.cfg();
      if (!cfg.sheetId) throw new Error('Укажите ID таблицы');
      const st = A().state;
      const payload = {
        'Долги': st.sources,
        'Операции': st.tx,
        'Награды': st.rewards
      };
      // очистка + запись
      for (const d of DEFS) {
        await this.api('/' + cfg.sheetId + '/values/' + this.range(d.title, 'A:Z') + ':clear', { method: 'POST', body: {} });
      }
      for (const d of DEFS) {
        let values;
        if (d.title === 'Настройки') {
          values = [d.headers,
            ['settings', JSON.stringify(st.settings)],
            ['updatedAt', String(st.meta.updatedAt || Date.now())],
            ['pushedAt', new Date().toISOString()]
          ];
        } else {
          values = this.toRows(d, payload[d.title] || []);
        }
        await this.api('/' + cfg.sheetId + '/values/' + this.range(d.title, 'A1') + '?valueInputOption=RAW', {
          method: 'PUT',
          body: { values }
        });
      }
      this.lastPush = Date.now();
      this.status = 'ok';
      this.chip('Сохранено в Google Sheets', 'ok');
      if (!silent) return true;
      return true;
    },

    /** Забрать данные из таблицы */
    async pull() {
      const cfg = this.cfg();
      if (!cfg.sheetId) throw new Error('Укажите ID таблицы');
      const read = async title => {
        const data = await this.api('/' + cfg.sheetId + '/values/' + this.range(title, 'A:Z') + '?valueRenderOption=UNFORMATTED_VALUE');
        const rows = (data && data.values) || [];
        if (!rows.length) return [];
        const head = rows[0].map(h => String(h).trim());
        return rows.slice(1).filter(r => r.length && String(r[0] || '').trim() !== '').map(r => {
          const o = {};
          head.forEach((h, i) => { o[h] = r[i] === undefined ? '' : r[i]; });
          return o;
        });
      };
      const [debts, ops, rewards, settingsRows] = await Promise.all([
        read('Долги'), read('Операции'), read('Награды'), read('Настройки')
      ]);

      const sources = debts.map(r => ({
        id: String(r.id || A().uid('s')),
        name: String(r.name || 'Без названия'),
        counterparty: String(r.counterparty || ''),
        direction: String(r.direction || 'out') === 'in' ? 'in' : 'out',
        kind: String(r.kind || 'other'),
        principal: A().num(r.principal),
        startDate: String(r.startDate || '').slice(0, 10),
        dueDate: String(r.dueDate || '').slice(0, 10),
        priority: A().num(r.priority) || 1,
        monthlyPlan: A().num(r.monthlyPlan),
        note: String(r.note || ''),
        reward: String(r.reward || ''),
        createdAt: String(r.createdAt || r.startDate || '').slice(0, 10)
      }));

      const tx = ops.map(r => ({
        id: String(r.id || A().uid('t')),
        sourceId: String(r.sourceId || ''),
        date: String(r.date || '').slice(0, 10),
        kind: String(r.kind || 'pay') === 'charge' ? 'charge' : 'pay',
        amount: A().num(r.amount),
        note: String(r.note || '')
      })).filter(t => t.sourceId);

      const rw = rewards.map(r => ({
        id: String(r.id || A().uid('r')),
        type: String(r.type || 'percent'),
        ref: /^\d+([.,]\d+)?$/.test(String(r.ref)) ? A().num(r.ref) : String(r.ref || ''),
        title: String(r.title || 'Награда'),
        note: String(r.note || ''),
        claimed: String(r.claimed).toLowerCase() === 'да' || r.claimed === true || r.claimed === 1
      }));

      let remoteSettings = null, remoteUpdated = 0;
      (settingsRows || []).forEach(r => {
        if (String(r.key).trim() === 'settings') { try { remoteSettings = JSON.parse(r.value); } catch (e) {} }
        if (String(r.key).trim() === 'updatedAt') remoteUpdated = A().num(r.value);
      });

      const keepIds = cfg.clientId, keepSync = cfg.autoSync;
      A().replaceAll({ sources, tx, rewards: rw, settings: Object.assign({}, remoteSettings || {}, { clientId: keepIds, autoSync: keepSync }), meta: { updatedAt: remoteUpdated } });
      A().save({ silent: true });
      this.status = 'ok';
      this.chip('Загружено из Google Sheets', 'ok');
      return { sources: sources.length, tx: tx.length, rewards: rw.length };
    },

    /** Отложенная отправка после каждого изменения */
    schedulePush() {
      const cfg = this.cfg();
      if (!cfg.autoSync || !this.token || !cfg.sheetId) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.push(true).catch(e => {
          this.status = 'error';
          this.chip('ошибка синхронизации', 'err');
          console.warn('sync', e);
        });
      }, 1500);
    }
  };

  window.Sheets = S;
})();
