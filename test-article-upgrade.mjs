// Run: node test-article-upgrade.mjs
import { build } from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";

await build({
  entryPoints: ["src/articleText.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/articleText.mjs",
  logLevel: "error",
});
await build({
  entryPoints: ["src/offlineArticles.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/offlineArticles.mjs",
  logLevel: "error",
});

const A = await import("/tmp/articleText.mjs");
const O = await import("/tmp/offlineArticles.mjs");
const table = JSON.parse(fs.readFileSync("public/liu-table.json", "utf8"));

// 1. Offline articles validation
assert.equal(O.OFFLINE_ARTICLES.length, 12, "should have 12 offline articles");
const categories = new Set(O.OFFLINE_ARTICLES.map((a) => a.category));
assert.deepEqual(categories, new Set(["生活", "散文", "科技"]), "should cover 生活, 散文, 科技");

for (const art of O.OFFLINE_ARTICLES) {
  assert.ok(art.id && art.title && art.text, "article fields must be non-empty");
  const len = Array.from(art.text).length;
  assert.ok(len >= 80 && len <= 150, `${art.id} length (${len}) must be between 80 and 150`);
  assert.equal(/https?:\/\//i.test(art.text), false, `${art.id} must not contain URLs`);
  const segs = A.toSegs(art.text, table);
  const codable = segs.filter((s) => !!s.k).length;
  assert.ok(codable >= 60, `${art.id} should have >= 60 codable chars, got ${codable}`);
  const built = A.buildArticleFromText(art.title, art.text, table);
  assert.equal(built.codable, codable);
  assert.equal(built.title, art.title);
}

// pickNextOfflineArticle never repeats currentId when >1 articles exist
for (const art of O.OFFLINE_ARTICLES) {
  const next = O.pickNextOfflineArticle(art.id, () => 0);
  assert.notEqual(next.id, art.id, "pickNextOfflineArticle must skip currentId");
}

// 2. prepareCustomArticle validation
{
  // Strip URLs, control chars, extra whitespace & newlines
  const raw = "  https://example.com/a?x=1\u0007\n\n  今天   天氣\t真好！\r\n  http://foo.bar  \n一起練習  ";
  const res = A.prepareCustomArticle(raw, 600, table);
  assert.equal(res.text, "今天天氣真好！一起練習");
  assert.equal(res.truncated, false);
  assert.equal(res.codable, 10);
}

{
  // Truncate > 600 chars cleanly without breaking surrogate pairs
  const base = "台灣加油！".repeat(150); // 750 chars
  const res = A.prepareCustomArticle(base, 600, table);
  assert.equal(res.truncated, true);
  assert.equal(res.originalLength, 750);
  assert.equal(Array.from(res.text).length, 600);
}

{
  // Empty / whitespace / URL-only / pure ASCII-symbol inputs return empty string
  for (const blank of ["", "   \n\t  ", "https://zh.wikipedia.org/wiki/Test", "Hello 123 !@#"]) {
    const res = A.prepareCustomArticle(blank, 600, table);
    assert.equal(res.text, "", `expected empty text for: ${JSON.stringify(blank)}`);
    assert.equal(res.codable, 0);
  }
}

{
  // Without passing table, CJK detection still works
  const res = A.prepareCustomArticle("早安 https://a.b 台灣", 600);
  assert.equal(res.text, "早安台灣");
  assert.equal(res.truncated, false);
}

console.log("test-article-upgrade: ALL PASSED");
