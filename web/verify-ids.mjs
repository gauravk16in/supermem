import fs from 'fs';

const html = fs.readFileSync('web/index.html', 'utf8');
const js = fs.readFileSync('web/app.js', 'utf8');
const ids = [...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
const all = [...new Set([...ids, 'tab-audit', 'tab-align'])];
const missing = all.filter((id) => !html.includes(`id="${id}"`));
console.log(missing.length ? `Missing: ${missing.join(', ')}` : 'All IDs present');
