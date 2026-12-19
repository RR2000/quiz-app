// Question text and figures. Text: `code` between backticks (multi-line code becomes a block), new lines kept,
// lines starting with "- " as bullets. Figures: code, table, robot grid (with a text alternative).
import { h } from './dom.js';

export function rich(text, cls = '') {
  const box = h('div', { class: ('rich ' + cls).trim() });
  const parts = String(text || '').split('`');
  let line = null;
  const newLine = () => { line = h('span', { class: 'line' }); box.append(line); };
  newLine();
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      if (part.includes('\n')) { box.append(h('pre', {}, part)); newLine(); } else line.append(h('code', {}, part));
      return;
    }
    part.split('\n').forEach((seg, j) => {
      if (j > 0) { box.append(h('br')); newLine(); }
      if (seg.startsWith('- ')) { line.classList.add('bullet'); line.append('• ' + seg.slice(2)); } else if (seg) line.append(seg);
    });
  });
  // drop the empty spans and a <br> right before or after a <pre>
  [...box.childNodes].forEach((n) => { if (n.nodeName === 'SPAN' && !n.textContent) n.remove(); });
  [...box.querySelectorAll('pre')].forEach((pre) => {
    if (pre.previousSibling && pre.previousSibling.nodeName === 'BR') pre.previousSibling.remove();
    if (pre.nextSibling && pre.nextSibling.nodeName === 'BR') pre.nextSibling.remove();
  });
  return box;
}

export function gridDescription(g) {
  const rows = g.cells.split('/');
  const on = [];
  rows.forEach((r, ri) => [...r].forEach((c, ci) => { if (c === '#') on.push(`riga ${ri + 1} colonna ${ci + 1}`); }));
  return `Foglio di ${g.rows} righe per ${g.cols} colonne. ` +
    (on.length ? `Caselle colorate: ${on.join('; ')}.` : 'Nessuna casella colorata.');
}

export function grid(g, small = false) {
  const el = h('div', { class: 'grid', role: 'img', 'aria-label': gridDescription(g),
    style: { '--cols': g.cols, '--rows': g.rows } });
  g.cells.split('/').forEach((r, ri) => [...r].forEach((c, ci) => {
    const start = g.start && g.start[0] === ri && g.start[1] === ci;
    el.append(h('span', { class: (c === '#' ? 'on' : '') + (start ? ' start' : '') }));
  }));
  if (small) el.classList.add('grid--small');
  return el;
}

export function figure(f) {
  if (!f) return null;
  const box = h('div', { class: 'figure' });
  if (f.type === 'code') box.append(h('pre', {}, f.text));
  else if (f.type === 'grid') box.append(grid(f));
  else if (f.type === 'table') {
    const table = h('table', { class: 'ds-table' },
      h('thead', {}, h('tr', {}, f.head.map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, f.rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, x))))));
    if (f.rows.length > 6) box.append(h('details', {}, h('summary', {}, 'Tabella (tocca per aprire)'), table));
    else box.append(table);
  }
  return box;
}

export function choiceContent(c) {
  if (c.grid) return grid(c.grid, true);
  return rich(c.text);
}

export function choiceName(c) {
  return c.grid ? gridDescription(c.grid) : c.text.replaceAll('`', '');
}
