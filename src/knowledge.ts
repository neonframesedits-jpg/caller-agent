import type { Faq, Product } from "./db.js";

// Words that carry no meaning for matching, including common Pidgin fillers.
const STOPWORDS = new Set(
  (
    "a an the is are was were be do does did i you we they he she it my your our of to in on for and or with at by from " +
    "what when where how which who can could will would please abeg dey de na una wey o oh sir ma madam this that " +
    "there any have has get much many am me us"
  ).split(" "),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map((w) => w.replace(/(ing|es|s)$/, "")); // crude stemming; overlap() also matches on shared prefixes
}

/** Similarity between two token lists, tolerant of small spelling differences via shared prefixes. */
function overlap(query: string[], target: string[]): number {
  if (query.length === 0 || target.length === 0) return 0;
  let hits = 0;
  for (const q of query) {
    if (target.some((t) => t === q || (q.length >= 4 && t.length >= 4 && (t.startsWith(q.slice(0, 5)) || q.startsWith(t.slice(0, 5)))))) {
      hits++;
    }
  }
  return hits / query.length;
}

export interface FaqMatch extends Faq {
  score: number;
}

/** Best FAQ matches for a caller's question. Answers and questions both count, questions more. */
export function searchFaqs(faqs: Faq[], question: string, limit = 3, minScore = 0.34): FaqMatch[] {
  const q = tokenize(question);
  return faqs
    .map((f) => ({
      ...f,
      // Free-form notes have no question, so they are matched on their text alone.
      score: f.question ? Math.max(overlap(q, tokenize(f.question)), 0.7 * overlap(q, tokenize(f.answer))) : overlap(q, tokenize(f.answer)),
    }))
    .filter((f) => f.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Find the product a customer most likely means ("two plates of jollof" -> "Jollof Rice and Chicken").
 * The product sharing the most words with what they said wins; a tie (e.g. "rice" for jollof rice
 * and fried rice) returns null so the assistant asks which one. Sorted by matching words, then by how
 * much of the product's name was said.
 */
export function matchProduct(products: Product[], spoken: string): Product | null {
  const q = tokenize(spoken);
  const scored = products
    .map((p) => {
      const name = tokenize(p.name);
      const hits = name.filter((t) => overlap([t], q) > 0).length;
      return { p, hits, fraction: name.length ? hits / name.length : 0 };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.fraction - a.fraction);
  if (!scored.length) return null;
  const [top, next] = scored;
  // Same number of matching words is a tie, unless one product's whole name was said (e.g. "rice" vs "rice and beans").
  if (next && next.hits === top.hits && !(top.fraction === 1 && next.fraction < 1)) return null;
  return top.p;
}

export const formatNaira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
