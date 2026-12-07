/* ===== ui.js — модалки, графики, мелкие компоненты ===== */
(function () {
  'use strict';
  const A = () => window.App;

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function modal(html) {
    const root = document.getElementById('modalRoot');
    root.innerHTML = '<div class="overlay" data-overlay><div class="modal" role="dialog">' + html + '</div></div>';
    document.body.classList.add('modal-open');
    const first = root.querySelector('input:not([type=hidden]), select, textarea');
    if (first && window.innerWidth > 760) setTimeout(() => first.focus(), 60);
  }
  function closeModal() {
    document.getElementById('modalRoot').innerHTML = '';
    document.body.classList.remove('modal-open');
  }

  function barChart(data) {
    const max = Math.max.apply(null, data.map(d => d.value).concat([1]));
    const last = data.length - 1;
    return '<div class="bars">' + data.map((d, i) =>
      '<div class="col' + (d.value > 0 && i === last ? ' hot' : '') + '">' +
        '<i style="height:' + Math.max(2, Math.round(d.value / max * 88)) + 'px" title="' + esc(d.label + ': ' + A().money(d.value)) + '"></i>' +
        '<span>' + esc(d.label) + '</span>' +
      '</div>').join('') + '</div>';
  }

  function lineChart(points, opts) {
    opts = opts || {};
    if (!points.length) return '<div class="empty">Нет данных для графика</div>';
    const W = 100, H = 40;
    const maxV = Math.max.apply(null, points.map(p => p.v).concat([1]));
    const n = points.length;
    const x = i => n === 1 ? 0 : (i / (n - 1)) * W;
    const y = v => H - (maxV > 0 ? (v / maxV) * (H - 3) : 0) - 1;
    const line = points.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(p.v).toFixed(2)).join(' ');
    const area = line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';
    let grid = '';
    for (let g = 1; g <= 2; g++) {
      const yy = (H / 3) * g;
      grid += '<line class="grid" x1="0" y1="' + yy.toFixed(1) + '" x2="' + W + '" y2="' + yy.toFixed(1) + '"/>';
    }
    return '<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none">' + grid +
      '<path class="area" d="' + area + '"/><path class="line" d="' + line + '"/></svg>' +
      '<div class="spread" style="font-size:11.5px;color:var(--muted-2);margin-top:2px">' +
        '<span>' + esc(points[0].label || '') + '</span>' +
        '<span>' + esc(points[points.length - 1].label || '') + '</span></div>';
  }

  const progress = (pct, cls) =>
    '<div class="bar ' + (cls || '') + '"><i style="width:' + Math.max(0, Math.min(100, pct || 0)).toFixed(1) + '%"></i></div>';

  function field(label, inner, hint) {
    return '<div class="field"><label>' + esc(label) + '</label>' + inner +
      (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
  }

  function input(name, value, opts) {
    opts = opts || {};
    return '<input name="' + name + '" type="' + (opts.type || 'text') + '"' +
      (opts.inputmode ? ' inputmode="' + opts.inputmode + '"' : '') +
      (opts.step ? ' step="' + opts.step + '"' : '') +
      (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') +
      (opts.required ? ' required' : '') +
      ' value="' + esc(value == null ? '' : value) + '">';
  }

  const KIND_LABELS = {
    card: 'Карта', credit: 'Кредит', installment: 'Рассрочка',
    friend: 'Друг / знакомый', family: 'Семья', mfo: 'МФО', other: 'Другое'
  };
  const kindLabel = k => KIND_LABELS[k] || 'Другое';

  const plural = (n, one, few, many) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  };

  window.UI = { esc, modal, closeModal, barChart, lineChart, progress, field, input, kindLabel, KIND_LABELS, plural };
})();
