// 題組文章：從 data.js 組出來，網站與檢查腳本共用
import { SPOTS, FISH, FISH_STORY } from './data.js';
export function passage(id) {
  if (id === 'story') return { id, title: '從水庫到活魚街', icon: '🐟', lines: FISH_STORY.map((s, i) => `${i + 1}. ${s.t}：${s.d}`) };
  if (id.startsWith('fish-')) { const f = FISH[id.slice(5)]; return { id, title: f.name, icon: '🐟', lines: [`${f.food}。${f.job}`, f.fact], fish: id.slice(5) }; }
  const s = SPOTS[id]; return { id, title: s.name, icon: '📍', lines: [s.desc], spot: id };
}
// 題目語音稿（預錄 Gemini 語音用；低年段連選項一起念，選項順序固定不打亂）
export const quizVoiceId = (g, i) => `q-${g.id}-${i + 1}`;
export function quizNarration(bandKey, q) {
  if (bandKey !== 'low') return q.q;
  const o = q.opts;
  return `${q.q}答案可能是：${o.slice(0, -1).join('、')}，還是${o.at(-1)}？`;
}
