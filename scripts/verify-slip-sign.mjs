#!/usr/bin/env node
/**
 * verify-slip-sign.mjs —— 独立校验生成的 slip-sign.svg 与任务书是否逐字一致：
 *   1. 九块牌子的 data-plate rect 坐标/尺寸与 SPEC 逐字一致；
 *   2. 任务书要求出现的四位小数宽度与中文标注都在 SVG 中；
 *   3. 重新运行全部解析、恒等式与 d3-hierarchy 复算。
 * 退出码非 0 表示校验失败。
 * 运行：node scripts/verify-slip-sign.mjs
 */

import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {SPEC, runChecks} from "./slip-sign.mjs";

const ROOT = join(dirname(process.argv[1] || ""), "..");
const svg = readFileSync(join(ROOT, "slip-sign.svg"), "utf8");

const failures = [];
const ok = (cond, msg) => {
  if (!cond) failures.push(msg);
  else console.log(`  ✓ ${msg}`);
};

console.log("— 九块牌子矩形（x/width 与任务书逐字一致）—");
for (const p of SPEC.plates) {
  const needle = `data-plate="${p.id}" x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}"`;
  ok(svg.includes(needle), `牌子「${p.name}」精确矩形：${needle}`);
}
ok(svg.includes('<rect data-frame="outer" x="0" y="0" width="160" height="36"'),
  "外框 data-frame=outer 为 x=0 y=0 width=160 height=36");
ok(svg.includes('<rect data-board="slip-sign" x="0" y="0" width="160" height="36"'),
  "板底 data-board=slip-sign 为 160 × 36");

console.log("— 必需标注字符串 —");
const requiredStrings = [
  "8.0000",
  "160.0000",
  "112.0000",
  "48.0000",
  "40.0000",
  "24.0000",
  "32.0000",
  "16.0000",
  "全场",
  "东区",
  "西区",
  "甲/乙",
  "丙",
  "丁",
  "一",
  "二",
  "戊",
  "登记条",
  "权重"
];
for (const s of requiredStrings) {
  ok(svg.includes(s), `SVG 含标注「${s}」（出现 ${svg.split(s).length - 1} 次）`);
}
ok((svg.match(/48\.0000/g) || []).length >= 5, "「48.0000」在丁/西区/戊与尺寸链中多处出现（≥5 次）");
ok((svg.match(/160\.0000/g) || []).length >= 3, "「160.0000」在全场牌子、总尺寸链与注记中多处出现（≥3 次）");
// 转义斜线的书写必须在图面注记中保留。
ok(svg.includes("东区/甲\\/乙"), "图面保留登记条原文的转义写法 东区/甲\\/乙");

console.log("— 算术与解析恒等式 —");
const checks = runChecks();
for (const c of checks) {
  ok(c.pass, `${c.name} → ${c.actual}${c.pass ? "" : `（期望 ${c.expected}）`}`);
}

console.log("");
if (failures.length) {
  console.error(`✗ 校验失败 ${failures.length} 项：`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✓ 全部通过：SVG 几何、${requiredStrings.length} 类标注、${checks.length} 项恒等式（含 d3 复算）。`);
