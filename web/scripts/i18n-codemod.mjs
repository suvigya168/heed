// One-off codemod: replaces exact English UI strings with t("key") calls.
// Usage: node scripts/i18n-codemod.mjs <files...>   (reads keys from src/i18n/en.ts)
import fs from "node:fs";
import path from "node:path";

const enSrc = fs.readFileSync(new URL("../src/i18n/en.ts", import.meta.url), "utf8");
const entries = [...enSrc.matchAll(/^\s*"([\w.]+)":\s*"((?:[^"\\]|\\.)*)",?$/gm)].map((m) => [m[1], m[2]]);

// Values that are also data in the code (status names, enum labels) must never be replaced blindly.
const STATUS = new Set(["Scheduled", "Delivered", "Played", "Heeded", "Missed", "Interrupted", "Ignored"]);
const valueToKey = new Map();
for (const [k, v] of entries) {
  if (/\{\w+\}/.test(v)) continue; // placeholders: handled by hand
  if (STATUS.has(v) || k.startsWith("status.")) continue;
  if (v.length < 2) continue;
  if (!valueToKey.has(v)) valueToKey.set(v, k);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let total = 0;
for (const file of process.argv.slice(2)) {
  let s = fs.readFileSync(file, "utf8");
  const before = s;
  // Longest values first so "Try again" doesn't eat part of a longer sentence.
  for (const [v, k] of [...valueToKey].sort((a, b) => b[0].length - a[0].length)) {
    const ev = esc(v);
    // 1. JSX text node: >  Text  <
    s = s.replace(new RegExp(`>(\\s*)${ev}(\\s*)<`, "g"), `>$1{t("${k}")}$2<`);
    // 2. JSX attribute: name="Text"
    s = s.replace(new RegExp(`(\\s[a-zA-Z-]+)="${ev}"`, "g"), `$1={t("${k}")}`);
    // 3. Any other string literal "Text" (not part of an import or a type)
    s = s.replace(new RegExp(`(?<![\\w"'])"${ev}"(?!\\s*:)`, "g"), `t("${k}")`);
    // 4. Ternary branches, arguments and array items: ? "Text" :  /  ("Text"  /  , "Text"
    s = s.replace(new RegExp(`(?<=[?:(,=\\[]\\s*)"${ev}"`, "g"), `t("${k}")`);
  }
  if (s !== before) {
    const rel = path.relative(path.dirname(file), path.join("src", "i18n")).replace(/\\/g, "/");
    const imp = `import { t } from "${rel.startsWith(".") ? rel : "./" + rel}";`;
    if (!s.includes(imp) && !/import \{[^}]*\bt\b[^}]*\} from "[^"]*i18n"/.test(s)) {
      // after the last import line
      const idx = [...s.matchAll(/^import [^\n]+;$/gm)].pop();
      s = idx ? s.slice(0, idx.index + idx[0].length) + "\n" + imp + s.slice(idx.index + idx[0].length) : imp + "\n" + s;
    }
    fs.writeFileSync(file, s);
    const n = (s.match(/\bt\("/g) || []).length - (before.match(/\bt\("/g) || []).length;
    total += n;
    console.log(`${file}: ${n} strings`);
  }
}
console.log(`total: ${total}`);
