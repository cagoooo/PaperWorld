// 檢查每一題的證據句都能在題組文章裡找到（改了 data.js 後執行：node scripts/check-quiz.mjs）
const { BANDS } = await import(new URL('../js/quiz-data.js', import.meta.url));
const { passage } = await import(new URL('../js/quiz-text.js', import.meta.url));
let bad = 0, n = 0;
for (const [b, band] of Object.entries(BANDS)) for (const g of band.groups) {
  const text = g.passages.map((p) => passage(p).lines.join('')).join('\n');
  for (const [i, q] of g.qs.entries()) {
    n++;
    if (!g.passages.includes(q.spot)) { bad++; console.log(`✗ ${g.id}-${i + 1} spot ${q.spot} 不在題組文章`); }
    for (const k of q.key) if (!text.includes(k)) { bad++; console.log(`✗ ${g.id}-${i + 1} 找不到證據：${k}`); }
    if (q.hints.length < 2) { bad++; console.log(`✗ ${g.id}-${i + 1} 提示不足`); }
  }
}
console.log(bad ? `有 ${bad} 個問題` : `全部 ${n} 題的證據都找得到`); process.exit(bad ? 1 : 0);
