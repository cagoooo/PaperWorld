// 匯出每個景點的導覽稿（和網站 main.js 的 narration() 同一個組法）→ scripts/tts/lines.json
import { writeFileSync } from 'node:fs';
const { SPOTS, FISH, fishNarration, xianNarration } = await import(new URL('../../js/data.js', import.meta.url));
const narration = (s) => `${s.name}。${s.desc}${/[。！？]$/.test(s.desc) ? '' : '。'}走讀任務：${s.quest}`;
const out = Object.fromEntries(Object.entries(SPOTS).map(([id, s]) => [id, narration(s)]));
// 魚鄉小百科：三種魚與「鱻」字介紹
for (const k of Object.keys(FISH)) out[`fish-${k}`] = fishNarration(k);
out.xian = xianNarration();
// 閱讀闖關：每一題的題目語音
const { BANDS } = await import(new URL('../../js/quiz-data.js', import.meta.url));
const { quizNarration, quizVoiceId } = await import(new URL('../../js/quiz-text.js', import.meta.url));
for (const [bk, b] of Object.entries(BANDS)) for (const g of b.groups) g.qs.forEach((q, i) => { out[quizVoiceId(g, i)] = quizNarration(bk, q); });
writeFileSync(new URL('./lines.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(Object.keys(out).length, 'lines');
