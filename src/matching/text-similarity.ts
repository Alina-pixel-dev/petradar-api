/** Simtext(T1, T2): коэффициент Жаккара по множествам слов описаний примет (слова короче трёх символов не учитываются). */
export function textSimilarity(t1: string, t2: string): number {
  const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  const a = words(t1), b = words(t2);
  if (a.size === 0 || b.size === 0) return 0;
  let common = 0;
  a.forEach((w) => { if (b.has(w)) common++; });
  return common / (a.size + b.size - common);
}
