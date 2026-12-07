// 扫出界面代码里残留的 emoji / 图形符号字符。
//
// 只扫「会显示给用户」的地方：HTML 正文、JS 里的字符串字面量和模板字符串、CSS 的 content。
// 注释里的箭头（→ ↔）是正常排版符号，不算问题，所以先剔除注释再判断。

import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SKIP = new Set(['.git', 'node_modules', 'scripts']);

// emoji / 杂项符号 / 几何图形 / 装饰性箭头 / 变体选择符
const RANGES = [
  [0x1f000, 0x1faff],
  [0x2600, 0x27bf],
  [0x2b00, 0x2bff],
  [0x2300, 0x23ff],
  [0x25a0, 0x25ff],
  [0x2190, 0x21ff],
  [0xfe0f, 0xfe0f],
];

// 允许保留的字符：
//   ♯ ♭ ♮ 是乐理记号（音名 C♯ 之类，不是 emoji）
//   · — « » 之类的排版符号也不在扫描范围
const ALLOWED = new Set([0x266f, 0x266d, 0x266e]);

function isSuspicious(ch) {
  const code = ch.codePointAt(0);
  if (ALLOWED.has(code)) return false;
  return RANGES.some(([lo, hi]) => code >= lo && code <= hi);
}

/** 去掉注释，只留下会显示的内容，避免注释里的箭头被误报。 */
function stripComments(text, ext) {
  if (ext === '.html') {
    return text.replace(/<!--[\s\S]*?-->/g, '');
  }
  // JS / CSS：块注释和行注释
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    const info = await stat(full);
    if (info.isDirectory()) out.push(...(await walk(full)));
    else if (/\.(js|html|css)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = await walk(ROOT);
let hits = 0;

for (const file of files) {
  const ext = file.slice(file.lastIndexOf('.'));
  const raw = await readFile(file, 'utf8');
  const text = stripComments(raw, ext);

  // 逐行定位，行号还是按剥注释前的原文算
  const rawLines = raw.split('\n');
  const cookedByLine = [];

  // 用剥完注释的整体文本重新对齐行号：注释整段被删会让行数错位，
  // 所以这里退一步——按行剥注释，行号就永远不会错。
  for (const line of rawLines) {
    cookedByLine.push(stripComments(line, ext).replace(/\/\*[\s\S]*?\*\//g, ''));
  }

  const seen = new Set();
  cookedByLine.forEach((line, index) => {
    const bad = [...line].filter(isSuspicious).join('');
    if (!bad) return;
    const key = `${index}:${bad}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits += 1;
    console.log(`${relative(ROOT, file)}:${index + 1}  「${bad}」  |  ${rawLines[index].trim().slice(0, 88)}`);
  });
}

console.log(hits ? `\n发现 ${hits} 处界面里的 emoji / 图形符号` : '\n界面里没有残留的 emoji / 图形符号');
process.exitCode = hits ? 1 : 0;
