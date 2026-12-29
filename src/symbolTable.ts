// Pure Boshiamy (7.0+ / J) full-width punctuation & symbol quick-reference table.
// Zero React dependencies; offline-first with no external fetches.

export type SymbolCategory = "all" | "basic" | "quotes" | "brackets";

export type SymbolEntry = {
  glyph: string;
  name: string;
  cat: Exclude<SymbolCategory, "all">;
  codes: string[];
  note?: string;
};

export const SYMBOL_CATEGORIES: { id: SymbolCategory; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "basic", label: "常用標點" },
  { id: "quotes", label: "引號書名" },
  { id: "brackets", label: "括號連接" },
];

export const BOSHIAMY_SYMBOLS: readonly SymbolEntry[] = [
  // 常用標點
  { glyph: "，", name: "全形逗號", cat: "basic", codes: [","] },
  { glyph: "。", name: "全形句號", cat: "basic", codes: ["."] },
  { glyph: "、", name: "頓號", cat: "basic", codes: ["VV", "'"] },
  { glyph: "；", name: "全形分號", cat: "basic", codes: [".,"] },
  { glyph: "：", name: "全形冒號", cat: "basic", codes: [".."] },
  { glyph: "？", name: "全形問號", cat: "basic", codes: ["S."] },
  { glyph: "！", name: "全形驚嘆號", cat: "basic", codes: ["V.", "C."] },
  // 引號書名
  { glyph: "「", name: "左單引號", cat: "quotes", codes: [",,", "["] },
  { glyph: "」", name: "右單引號", cat: "quotes", codes: [",,V", "]"] },
  { glyph: "『", name: "左雙引號", cat: "quotes", codes: [",[[", "[["] },
  { glyph: "』", name: "右雙引號", cat: "quotes", codes: [",]]", "]]"] },
  { glyph: "《", name: "左書名號", cat: "quotes", codes: [",[[4", ",,7"], note: "末碼為選字" },
  { glyph: "》", name: "右書名號", cat: "quotes", codes: [",]]4", "..7"], note: "末碼為選字" },
  { glyph: "〈", name: "左篇名號", cat: "quotes", codes: [",,2"], note: "末碼為選字" },
  { glyph: "〉", name: "右篇名號", cat: "quotes", codes: [",.2"], note: "末碼為選字" },
  // 括號連接
  { glyph: "（", name: "左括號", cat: "brackets", codes: [",G"] },
  { glyph: "）", name: "右括號", cat: "brackets", codes: [",GG"] },
  { glyph: "…", name: "刪節號", cat: "brackets", codes: ["..."], note: "連打兩組為……" },
  { glyph: "─", name: "破折號", cat: "brackets", codes: ["EE,"], note: "連打兩組為──" },
  { glyph: "—", name: "連接號", cat: "brackets", codes: [",EE5"], note: "末碼為選字" },
  { glyph: "．", name: "間隔號", cat: "brackets", codes: [",."] },
  { glyph: "～", name: "全形波浪號", cat: "brackets", codes: [",S3"], note: "末碼為選字" },
];

export function filterSymbols(cat: SymbolCategory): SymbolEntry[] {
  if (cat === "all") return [...BOSHIAMY_SYMBOLS];
  return BOSHIAMY_SYMBOLS.filter((s) => s.cat === cat);
}

export function searchSymbols(query: string): SymbolEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...BOSHIAMY_SYMBOLS];
  return BOSHIAMY_SYMBOLS.filter(
    (s) =>
      s.glyph.includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.codes.some((c) => c.toLowerCase().includes(q)) ||
      (s.note ? s.note.toLowerCase().includes(q) : false),
  );
}
