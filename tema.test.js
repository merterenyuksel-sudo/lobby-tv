// Panelin tema listesi ile TV temaları aynı mı, her renk takımı okunuyor mu?
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const IDS = ['renk', 'kare', 'galeri'];

const ctx = { LOOKS: {} };
ctx.window = ctx;
vm.createContext(ctx);
IDS.forEach(id => vm.runInContext(read(`player/themes/${id}/theme.js`), ctx));

const src = read('admin/app.js').match(/const LOOKS=(\[[\s\S]*?\]);\nconst lookName/)[1];
const panel = vm.runInNewContext('(' + src + ')');

const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test('panel ve oynatıcı aynı temaları tanır', () => {
  assert.deepEqual(panel.map(x => x.id), Object.keys(ctx.LOOKS));
  for (const p of panel) {
    const L = ctx.LOOKS[p.id];
    assert.equal(p.name, L.name.tr);
    assert.deepEqual([...p.sets.map(s => s.slice(0, 2).join())], [...L.palettes.map(x => [x.id, x.name].join())]);
  }
});

test('panelde görünen renkler temada gerçekten var', () => {
  for (const p of panel) for (const [id, , colors] of p.sets) {
    const c = Object.values(ctx.LOOKS[p.id].palettes.find(x => x.id === id).c).map(v => String(v).toLowerCase());
    for (const v of colors) if (v !== '#ffffff') assert.ok(c.includes(v), `${p.id}/${id}: ${v}`);
  }
});

test('her renk zemininde siyah ya da beyaz yazı okunur', () => {
  for (const [id, L] of Object.entries(ctx.LOOKS)) for (const x of L.palettes) for (const [k, v] of Object.entries(x.c)) {
    if (!/^#[0-9a-f]{6}$/i.test(v)) continue;
    assert.ok(Math.max(contrast(v, '#14130f'), contrast(v, '#ffffff')) >= 4.5, `${id}/${x.id}/${k}: ${v}`);
  }
});
