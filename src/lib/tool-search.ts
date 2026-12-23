/**
 * Tool directory search.
 *
 * People type tasks ("compress pdf", "heic to jpg"), while tools are named as
 * things ("PDF Compressor"). Matching the query as one substring misses nearly
 * all of those, so it is split into words and each is matched separately.
 */

export interface SearchableTool {
  title: string;
  href: string;
  tags: string;
  description: string;
}

/** Words that carry no intent in a tool query. */
const STOP_WORDS = new Set(['a', 'an', 'the', 'to', 'into', 'from', 'in', 'of', 'for', 'my', 'and', 'file', 'files', 'online', 'free']);

/** Query word → the words the registry uses for it. */
const ALIASES: Record<string, string[]> = {
  jpg: ['jpeg'],
  jpeg: ['jpg'],
  color: ['colour'],
  colors: ['colour', 'color'],
  colour: ['color'],
  colours: ['color', 'colour'],
  shrink: ['compress'],
  reduce: ['compress'],
  smaller: ['compress'],
  optimize: ['optimise', 'compress'],
  crop: ['resize'],
  join: ['merge'],
  photo: ['image'],
  photos: ['image'],
  picture: ['image'],
  images: ['image'],
  pdfs: ['pdf'],
};

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Title matches outrank tags, which outrank the description. */
function wordScore(tool: SearchableTool, word: string): number {
  const forms = [word, ...(ALIASES[word] ?? [])];
  const hit = (text: string) => words(text).some((w) => forms.some((f) => w.startsWith(f)));
  if (hit(tool.title)) return 3;
  if (hit(tool.tags)) return 2;
  if (hit(tool.description)) return 1;
  return 0;
}

export function searchTools<T extends SearchableTool>(tools: readonly T[], query: string): T[] {
  const all = words(query);
  const meaningful = all.filter((w) => !STOP_WORDS.has(w));
  // While someone is still typing "to…", the stop word is all there is.
  const terms = meaningful.length ? meaningful : all;
  if (!terms.length) return [];

  // "x to y" asks for a conversion without using the word.
  const wantsConversion = /\S\s+(to|into)\s+\S/i.test(query);

  const scored = tools.map((tool, order) => {
    const scores = terms.map((t) => wordScore(tool, t));
    const matched = scores.filter(Boolean).length;
    let score = scores.reduce((a, b) => a + b, 0);
    if (matched && wantsConversion) score += wordScore(tool, 'convert');
    return { tool, order, matched, score };
  });

  // Every word matching is a real answer. Failing that, the nearest tools are
  // more use than an empty list.
  const best = Math.max(...scored.map((s) => s.matched));
  if (best === 0) return [];
  return scored
    .filter((s) => s.matched === best)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((s) => s.tool);
}
