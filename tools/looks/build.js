// Merge reacts.json (analyze.js) and names.tsv (hand-given names from the rendered contact sheets) into web/looks.json:
// { "<preset>": { "n": "Plain name", "r": [[band, effect], ...] } }. Usage: node build.js
const fs = require('fs'), path = require('path');
const reacts = require('./reacts.json');
const names = {};
if (fs.existsSync(path.join(__dirname, 'names.tsv')))
  for (const line of fs.readFileSync(path.join(__dirname, 'names.tsv'), 'utf8').split('\n')) {
    const [preset, name] = line.split('\t'); if (preset && name) names[preset] = name.trim();
  }
const out = {};
for (const [p, r] of Object.entries(reacts)) out[p] = Object.assign(names[p] ? { n: names[p] } : {}, { r });
fs.writeFileSync(path.join(__dirname, '../../web/looks.json'), JSON.stringify(out));
const missing = Object.keys(reacts).filter((p) => !names[p]).length;
const dup = Object.values(names).filter((n, i, a) => a.indexOf(n) !== i);
console.log(`looks.json: ${Object.keys(out).length} looks, ${Object.keys(names).length} named, ${missing} unnamed` + (dup.length ? `, duplicate names: ${[...new Set(dup)].join(', ')}` : ''));
