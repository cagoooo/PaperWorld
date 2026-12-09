// 匯出要加注音的文字（景點說明卡、低年段闖關題目與文章），給 build.py 決定破音字讀音
import { writeFileSync } from 'node:fs';
const { SPOTS, FISH } = await import(new URL('../../js/data.js', import.meta.url));
const { BANDS } = await import(new URL('../../js/quiz-data.js', import.meta.url));
const { passage } = await import(new URL('../../js/quiz-text.js', import.meta.url));
const out = [];
for (const s of Object.values(SPOTS)) out.push(s.name, s.desc, s.quest);
for (const f of Object.values(FISH)) out.push(f.name, f.food, f.job, f.fact);
const b = BANDS.low; out.push(b.name, b.intro);
for (const g of b.groups) {
  out.push(g.title);
  for (const id of g.passages) { const p = passage(id); out.push(p.title, ...p.lines); }
  for (const q of g.qs) out.push(q.q, ...q.opts, ...q.hints);
}
writeFileSync(new URL('./corpus.json', import.meta.url), JSON.stringify([...new Set(out.filter(Boolean))], null, 1));
console.log('匯出', out.length, '段文字');
