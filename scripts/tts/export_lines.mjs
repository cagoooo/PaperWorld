// 匯出每個景點的導覽稿（和網站 main.js 的 narration() 同一個組法）→ scripts/tts/lines.json
import { writeFileSync } from 'node:fs';
const { SPOTS } = await import(new URL('../../js/data.js', import.meta.url));
const narration = (s) => `${s.name}。${s.desc}${/[。！？]$/.test(s.desc) ? '' : '。'}走讀任務：${s.quest}`;
const out = Object.fromEntries(Object.entries(SPOTS).map(([id, s]) => [id, narration(s)]));
writeFileSync(new URL('./lines.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(Object.keys(out).length, 'lines');
