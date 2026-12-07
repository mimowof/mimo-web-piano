// 校验「引用的图标都真实存在」。
// 之前踩过一次：导航里用 `i-${路由名}` 拼出 i-arrange，
// 而 sprite 里那个图标叫 i-roll —— 名字对不上，<use> 静默什么都画不出来。
// 这个脚本就是把 JS / HTML 里所有引用和 sprite 里的定义对一遍。

import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SKIP = new Set(['.git', 'node_modules', 'scripts']);

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    const info = await stat(full);
    if (info.isDirectory()) out.push(...(await walk(full)));
    else if (/\.(js|html)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = await walk(ROOT);
const shell = await readFile(join(ROOT, 'js', 'shell.js'), 'utf8');

// sprite 里定义了什么
const defined = new Set(
  [...shell.matchAll(/<symbol id="(i-[a-z-]+)"/g)].map((m) => m[1]),
);

console.log(`sprite 里定义了 ${defined.size} 个图标`);

let problems = 0;

/** 报告一个引用问题 */
function report(file, line, name, why) {
  problems += 1;
  console.log(`  ✗ ${relative(ROOT, file)}:${line}  ${name}  ${why}`);
}

for (const file of files) {
  const text = await readFile(file, 'utf8');
  const lines = text.split('\n');

  lines.forEach((line, index) => {
    // 1. HTML / 模板里的静态引用：href="#i-xxx"
    for (const match of line.matchAll(/href="#(i-[a-z-]+)"/g)) {
      if (!defined.has(match[1])) report(file, index + 1, match[1], '未定义');
    }

    // 2. JS 里的 icon('i-xxx') 调用
    for (const match of line.matchAll(/\bicon\(\s*'([^']+)'/g)) {
      if (match[1].startsWith('$')) continue; // 模板变量，单独查
      if (!defined.has(match[1])) report(file, index + 1, match[1], '未定义');
    }
  });
}

// 3. 动态拼出来的名字：icon(`i-${...}`) 这种，必须走映射表，不能直接拼
for (const file of files) {
  const text = await readFile(file, 'utf8');
  text.split('\n').forEach((line, index) => {
    if (/icon\(\s*`i-\$\{/.test(line)) {
      report(file, index + 1, 'icon(`i-${...}`)', '用模板拼图标名，容易拼出不存在的 id');
    }
  });
}

// 4. ROUTE_ICONS 映射表里的值都得存在
const routeIcons = shell.match(/const ROUTE_ICONS = \{([\s\S]*?)\};/);
if (routeIcons) {
  for (const match of routeIcons[1].matchAll(/(\w+):\s*'(i-[a-z-]+)'/g)) {
    if (!defined.has(match[2])) report('js/shell.js', 0, match[2], `路由 ${match[1]} 的图标未定义`);
  }
} else {
  report('js/shell.js', 0, 'ROUTE_ICONS', '找不到路由图标映射表');
}

console.log(problems ? `\n${problems} 处图标引用有问题` : '\n所有图标引用都能对上 sprite 定义');
process.exitCode = problems ? 1 : 0;
