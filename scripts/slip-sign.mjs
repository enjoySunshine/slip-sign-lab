#!/usr/bin/env node
/**
 * slip-sign.mjs —— 「登记条 → 牌子板」布局任务的规范数据、恒等式复核与图面生成。
 *
 * 任务书事实（四位小数原样保留）：
 *   五张登记条：东区/甲\/乙(权重5)、东区/丙(3)、东区/丁/一(4)、
 *               东区/丁/二(2)、西区/戊(6)；权重 1 ＝ 宽 8.0000。
 *   九块可见牌子宽度：全场 160.0000、东区 112.0000、西区 48.0000、
 *   甲/乙 40.0000、丙 24.0000、丁 48.0000、一 32.0000、二 16.0000、戊 48.0000。
 *
 * 本模块：
 *   - SPEC        任务书逐字规范（坐标为牌子板坐标，x/width 即任务书数值）；
 *   - runChecks() 复核全部加减/对齐恒等式，并用仓库自带的 d3-hierarchy
 *                 hierarchy.sum + partition 独立复算同一套横坐标；
 *   - buildSVG()  生成带嵌套牌子、尺寸链与全部标注的矢量图；
 *   - buildHTML() 生成自包含核对页。
 * 直接运行 `node scripts/slip-sign.mjs` 会写出
 *   slip-sign.svg / slip-sign.html / index.html / slip-sign.geometry.json。
 */

import {writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {
  UNIT_WIDTH,
  SLIP_RECORDS,
  format4,
  parseSlipPath,
  formatSlipPath,
  buildSignBoard
} from "../src/slipSign.js";
import {hierarchy, partition} from "../src/index.js";

const ROOT = join(dirname(process.argv[1] || ""), "..");

/* ------------------------------------------------------------------ */
/* 1. 任务书规范：五张登记条 + 九块牌子（x/width 为四位小数字符串）      */
/*    y/height 只是图面为表现「嵌套」而设的竖直槽位，任务书只规定宽度。 */
/* ------------------------------------------------------------------ */

export const SPEC = {
  task: "slip-sign-lab",
  title: "登记条与牌子板布局图",
  unitWidth: "8.0000",
  unit: "权重 1 画成宽 8.0000",
  totalWeight: 20,
  totalWidth: "160.0000",
  slips: SLIP_RECORDS.map((record) => ({
    no: record.no,
    raw: record.raw,
    path: parseSlipPath(record.raw),
    name: parseSlipPath(record.raw).pop(),
    weight: record.weight,
    width: format4(record.weight * UNIT_WIDTH)
  })),
  plates: [
    {id: "all", name: "全场", role: "board", depth: 0, weight: 20, parent: null,
      x: "0.0000", y: "0.0000", width: "160.0000", height: "36.0000",
      fill: "#f8fafc", stroke: "#0f172a", sw: 0.34, text: "#0f172a"},
    {id: "east", name: "东区", role: "zone", depth: 1, weight: 14, parent: "全场",
      x: "0.0000", y: "2.4000", width: "112.0000", height: "31.2000",
      fill: ["#dbeafe", "#93c5fd"], stroke: "#1d4ed8", sw: 0.22, text: "#1e3a8a"},
    {id: "west", name: "西区", role: "zone", depth: 1, weight: 6, parent: "全场",
      x: "112.0000", y: "2.4000", width: "48.0000", height: "31.2000",
      fill: ["#ccfbf1", "#5eead4"], stroke: "#0f766e", sw: 0.22, text: "#134e4a"},
    {id: "ab", name: "甲/乙", role: "stall", depth: 2, weight: 5, slipNo: 1, parent: "东区",
      x: "0.0000", y: "6.8000", width: "40.0000", height: "22.4000",
      fill: ["#60a5fa", "#1d4ed8"], stroke: "#1e40af", sw: 0.18, text: "#ffffff", sub: "#dbeafe"},
    {id: "c", name: "丙", role: "stall", depth: 2, weight: 3, slipNo: 2, parent: "东区",
      x: "40.0000", y: "6.8000", width: "24.0000", height: "22.4000",
      fill: ["#fbbf24", "#d97706"], stroke: "#92400e", sw: 0.18, text: "#ffffff", sub: "#fef3c7"},
    {id: "d", name: "丁", role: "group", depth: 2, weight: 6, parent: "东区",
      x: "64.0000", y: "6.8000", width: "48.0000", height: "22.4000",
      fill: ["#8b5cf6", "#6d28d9"], stroke: "#5b21b6", sw: 0.18, text: "#ffffff", sub: "#ede9fe"},
    {id: "one", name: "一", role: "stall", depth: 3, weight: 4, slipNo: 3, parent: "丁",
      x: "64.0000", y: "12.6000", width: "32.0000", height: "13.6000",
      fill: "#ede9fe", stroke: "#7c3aed", sw: 0.16, text: "#4c1d95", sub: "#6d28d9"},
    {id: "two", name: "二", role: "stall", depth: 3, weight: 2, slipNo: 4, parent: "丁",
      x: "96.0000", y: "12.6000", width: "16.0000", height: "13.6000",
      fill: "#ddd6fe", stroke: "#6d28d9", sw: 0.16, text: "#4c1d95", sub: "#5b21b6"},
    {id: "e", name: "戊", role: "stall", depth: 2, weight: 6, slipNo: 5, parent: "西区",
      x: "112.0000", y: "6.8000", width: "48.0000", height: "22.4000",
      fill: ["#2dd4bf", "#0d9488"], stroke: "#115e59", sw: 0.18, text: "#ffffff", sub: "#ccfbf1"}
  ],
  chains: {
    // 五张登记条对应的五个摊段（按板上从左到右）
    slips: [
      {x0: 0, x1: 40, label: "甲/乙 40.0000", color: "#1d4ed8", size: 1.55},
      {x0: 40, x1: 64, label: "丙 24.0000", color: "#b45309", size: 1.55},
      {x0: 64, x1: 96, label: "一 32.0000", color: "#6d28d9", size: 1.55},
      {x0: 96, x1: 112, label: "二 16.0000", color: "#6d28d9", size: 1.5},
      {x0: 112, x1: 160, label: "戊 48.0000", color: "#0f766e", size: 1.55}
    ],
    ding: [{x0: 64, x1: 112, label: "丁 48.0000 ＝ 32.0000 ＋ 16.0000（权重 6）", color: "#6d28d9", size: 1.5}],
    zones: [
      {x0: 0, x1: 112, label: "东区 112.0000（权重 14）＝ 40.0000 ＋ 24.0000 ＋ 48.0000", color: "#1d4ed8", size: 1.45},
      {x0: 112, x1: 160, label: "西区 48.0000（权重 6）＝ 戊", color: "#0f766e", size: 1.45}
    ],
    total: [{x0: 0, x1: 160, label: "全场 160.0000（权重 20 ＝ 5 ＋ 3 ＋ 4 ＋ 2 ＋ 6；20 × 8.0000）", color: "#0f172a", size: 1.5}]
  },
  boundaryTicks: [0, 40, 64, 96, 112, 160]
};

/* ------------------------------------------------------------------ */
/* 2. 四位小数定点复核                                                 */
/* ------------------------------------------------------------------ */

const SCALE = 10000;
const q = (v) => Math.round(Number(v) * SCALE);
const eq4 = (a, b) => q(a) === q(b);

function check(name, actual, expected, pass) {
  const display = typeof actual === "number"
    ? (Number.isInteger(actual) ? String(actual) : actual.toFixed(4))
    : String(actual);
  return {name, actual: display, expected: String(expected), pass: !!pass};
}

/** 用仓库自带 d3-hierarchy 复算布局，返回「名字 -> {x0,x1,value}」。 */
function d3PartitionBoard() {
  const board = buildSignBoard();
  const root = hierarchy(board.tree)
    .sum((d) => (d.weight == null ? 0 : d.weight));
  partition().size([Number(SPEC.totalWidth), 40])(root);
  const byName = new Map();
  root.descendants().forEach((node) => {
    byName.set(node.data.name, {x0: node.x0, x1: node.x1, value: node.value});
  });
  return byName;
}

export function runChecks() {
  const c = [];
  const board = buildSignBoard();
  const plateByName = new Map(board.plates.map((p) => [p.name, p]));
  const raw1 = SLIP_RECORDS[0].raw;
  const parsed1 = parseSlipPath(raw1);

  /* —— 登记条解析：转义斜线是摊名的一部分 —— */
  c.push(check("第一张登记条原文为 东区/甲\\/乙（含反斜杠转义）",
    raw1, "东区/甲\\/乙", raw1 === "东区/甲\\/乙"));
  c.push(check("转义解析后第一条路径是两段 [东区, 甲/乙]，不是三层",
    JSON.stringify(parsed1), JSON.stringify(["东区", "甲/乙"]),
    parsed1.length === 2 && parsed1[0] === "东区" && parsed1[1] === "甲/乙"));
  c.push(check("摊名「甲/乙」内部确实夹着一条斜线",
    parsed1[1], "甲/乙", parsed1[1] === "甲/乙" && parsed1[1].includes("/")));
  const naiveThree = raw1.replace(/\\\//g, "/").split("/");
  c.push(check("错误硬切对照：去掉转义再按每条斜线切会得到 东区/甲/乙 三层（牌子上无此层）",
    JSON.stringify(naiveThree), JSON.stringify(["东区", "甲", "乙"]),
    naiveThree.length === 3 && naiveThree[1] === "甲" && naiveThree[2] === "乙"));
  const reversible = SLIP_RECORDS.every((r) => formatSlipPath(parseSlipPath(r.raw)) === r.raw);
  c.push(check("parseSlipPath → formatSlipPath 对五张条全部可逆",
    reversible ? "5/5 可逆" : "存在不可逆条目", "5/5 可逆", reversible));
  c.push(check("五张登记条的摊名依次为 甲/乙、丙、一、二、戊",
    board.slips.map((s) => s.name).join("、"), "甲/乙、丙、一、二、戊",
    board.slips.map((s) => s.name).join("|") === "甲/乙|丙|一|二|戊"));

  /* —— 比例尺：权重 1 = 宽 8.0000 —— */
  c.push(check("比例尺 UNIT_WIDTH = 8（写作 8.0000）", format4(UNIT_WIDTH), "8.0000", eq4(UNIT_WIDTH, 8)));
  const widthByWeight = [
    ["甲/乙", 5, 40], ["丙", 3, 24], ["一", 4, 32], ["二", 2, 16], ["戊", 6, 48]
  ];
  for (const [name, weight, width] of widthByWeight) {
    const p = plateByName.get(name);
    c.push(check(`登记摊「${name}」：权重 ${weight} × 8.0000 = ${format4(width)}`,
      p.width, format4(width), eq4(p.width, width) && p.totalWeight === weight));
  }
  c.push(check("五张登记条权重合计 5 + 3 + 4 + 2 + 6 = 20",
    SLIP_RECORDS.reduce((s, r) => s + r.weight, 0), "20",
    SLIP_RECORDS.reduce((s, r) => s + r.weight, 0) === SPEC.totalWeight));
  c.push(check("全场宽度 = 权重合计 20 × 8.0000 = 160.0000",
    board.plates[0].width4, SPEC.totalWidth, eq4(board.plates[0].width, 160)));

  /* —— 聚合恒等式 —— */
  const ding = plateByName.get("丁");
  const one = plateByName.get("一");
  const two = plateByName.get("二");
  c.push(check("丁没有登记条：丁权重 = 一 4 + 二 2 = 6",
    ding.totalWeight, "6", ding.totalWeight === one.totalWeight + two.totalWeight && ding.ownWeight === null));
  c.push(check("丁牌子宽 = 一 32.0000 + 二 16.0000 = 48.0000",
    format4(one.width + two.width), "48.0000", eq4(one.width + two.width, ding.width)));

  const east = plateByName.get("东区");
  const ab = plateByName.get("甲/乙");
  const bing = plateByName.get("丙");
  c.push(check("东区权重 = 甲/乙 5 + 丙 3 + 丁 6 = 14",
    east.totalWeight, "14",
    east.totalWeight === ab.totalWeight + bing.totalWeight + ding.totalWeight));
  c.push(check("东区宽度闭合：40.0000 + 24.0000 + 48.0000 = 112.0000",
    format4(ab.width + bing.width + ding.width), "112.0000",
    eq4(ab.width + bing.width + ding.width, east.width)));

  const west = plateByName.get("西区");
  const wu = plateByName.get("戊");
  c.push(check("西区没有登记条：西区权重 = 戊权重 = 6",
    `${west.totalWeight}/${wu.totalWeight}`, "6/6",
    west.totalWeight === 6 && wu.totalWeight === 6 && west.ownWeight === null));
  c.push(check("西区与戊两块牌子同宽且左右对齐：均为 [112.0000, 160.0000]",
    `${west.x4}..${west.right4} / ${wu.x4}..${wu.right4}`, "112.0000..160.0000 / 112.0000..160.0000",
    west.x === wu.x && west.right === wu.right && eq4(west.width, wu.width) && eq4(west.width, 48)));

  c.push(check("全场宽度闭合：东区 112.0000 + 西区 48.0000 = 160.0000",
    format4(east.width + west.width), "160.0000",
    eq4(east.width + west.width, board.plates[0].width)));

  /* —— 坐标与对齐 —— */
  c.push(check("甲/乙左缘与东区、全场左缘对齐：x = 0.0000",
    `${ab.x4}/${east.x4}/${board.plates[0].x4}`, "0.0000/0.0000/0.0000",
    ab.x === 0 && east.x === 0 && board.plates[0].x === 0));
  c.push(check("丙紧挨甲/乙右侧：丙 x = 40.0000，左缘接甲/乙右缘 40.0000",
    `${bing.x4}（甲/乙右缘 ${ab.right4}）`, "40.0000（甲/乙右缘 40.0000）",
    bing.x === ab.right && eq4(bing.x, 40)));
  c.push(check("丁在丙右侧：丁 x = 64.0000，丁右缘 112.0000 与东区右缘对齐",
    `${ding.x4}..${ding.right4}（东区右缘 ${east.right4}）`,
    "64.0000..112.0000（东区右缘 112.0000）",
    ding.x === bing.right && ding.right === east.right && eq4(ding.x, 64)));
  c.push(check("一在丁内左侧 [64.0000,96.0000]，二在右侧 [96.0000,112.0000]，首尾相接",
    `${one.x4}..${one.right4} / ${two.x4}..${two.right4}`,
    "64.0000..96.0000 / 96.0000..112.0000",
    one.x === ding.x && one.right === two.x && two.right === ding.right));
  c.push(check("西区在东区右边：东区右缘 112.0000 ＝ 西区左缘 112.0000；西区右缘＝全场右缘 160.0000",
    `${east.right4} = ${west.x4}；${west.right4} = ${board.plates[0].right4}`,
    "112.0000 = 112.0000；160.0000 = 160.0000",
    east.right === west.x && west.right === board.plates[0].right));
  c.push(check("丁牌宽 48.0000 与西区牌宽 48.0000 相等（一个在东区里面，一个在东区旁边）",
    `${ding.width4} / ${west.width4}`, "48.0000 / 48.0000", eq4(ding.width, west.width)));

  /* —— SPEC 逐字表与引擎计算表九行全部一致 —— */
  let mismatches = [];
  for (const specPlate of SPEC.plates) {
    const actual = plateByName.get(specPlate.name);
    if (!actual
      || actual.x4 !== specPlate.x
      || actual.width4 !== specPlate.width
      || actual.right4 !== format4(Number(specPlate.x) + Number(specPlate.width))) {
      mismatches.push(specPlate.id);
    }
  }
  c.push(check("SPEC 九块牌子的 x/width/right 与解析布局逐字一致",
    mismatches.length ? `不一致：${mismatches.join(",")}` : "9/9 一致", "9/9 一致",
    mismatches.length === 0));

  /* —— 仓库 d3-hierarchy 独立复算 —— */
  const d3 = d3PartitionBoard();
  const d3Mismatch = [];
  for (const specPlate of SPEC.plates) {
    const node = d3.get(specPlate.name);
    const sx = Number(specPlate.x);
    const sw = Number(specPlate.width);
    if (!node || Math.abs(node.x0 - sx) > 1e-9 || Math.abs((node.x1 - node.x0) - sw) > 1e-9) {
      d3Mismatch.push(specPlate.name);
    }
  }
  c.push(check("d3-hierarchy hierarchy.sum + partition(size=[160,40]) 复算九块牌子坐标全部相同",
    d3Mismatch.length ? `偏差：${d3Mismatch.join(",")}` : "9/9 一致", "9/9 一致",
    d3Mismatch.length === 0));

  return c;
}

/* ------------------------------------------------------------------ */
/* 3. SVG 构造                                                         */
/* ------------------------------------------------------------------ */

const FONT_SANS =
  "'Noto Sans SC','Noto Sans CJK SC','Source Han Sans SC','Microsoft YaHei','PingFang SC','WenQuanYi Zen Hei',sans-serif";
const FONT_MONO =
  "'DejaVu Sans Mono','Noto Sans Mono CJK SC','SFMono-Regular',Consolas,'Liberation Mono',monospace";

function text(x, y, str, options = {}) {
  const {
    size = 1.6, fill = "#111827", weight = 400, anchor = "middle",
    mono = false, rotate = null, halo = null, haloWidth = 0.3, opacity = 1,
    dominant = "central", extra = ""
  } = options;
  const transform = rotate === null
    ? `x="${x}" y="${y}"`
    : `x="${x}" y="${y}" transform="rotate(${rotate} ${x} ${y})"`;
  const haloAttrs = halo
    ? ` stroke="${halo}" stroke-width="${haloWidth}" stroke-linejoin="round" paint-order="stroke"`
    : "";
  return `<text ${transform} text-anchor="${anchor}" dominant-baseline="${dominant}" `
    + `font-family="${mono ? FONT_MONO : FONT_SANS}" font-size="${size}" font-weight="${weight}" `
    + `fill="${fill}" opacity="${opacity}"${haloAttrs}${extra}>${str}</text>`;
}

function arrow(tipXIn, tipYIn, angle, color, {len = 0.9, half = 0.42} = {}) {
  const tipX = Number(tipXIn);
  const tipY = Number(tipYIn);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const bx = tipX - len * dx;
  const by = tipY - len * dy;
  const px = -dy;
  const py = dx;
  const p1 = `${tipX.toFixed(4)},${tipY.toFixed(4)}`;
  const p2 = `${(bx + half * px).toFixed(4)},${(by + half * py).toFixed(4)}`;
  const p3 = `${(bx - half * px).toFixed(4)},${(by - half * py).toFixed(4)}`;
  return `<polygon points="${p1} ${p2} ${p3}" fill="${color}"/>`;
}

/** 估算标签宽度（板坐标单位）：CJK/全角按 1em，其余按 0.62em。 */
function labelWidth(str, size) {
  let width = 0;
  for (const ch of String(str)) {
    width += /[⺀-⿕　-〿＀-￯]/.test(ch) ? size : size * 0.62;
  }
  return width;
}

function dimSegment(y, seg) {
  const {x0, x1, label, color, size = 1.5} = seg;
  const cx = (Number(x0) + Number(x1)) / 2;
  const out = [
    `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${color}" stroke-width="0.18"/>`,
    arrow(x0, y, Math.PI, color),
    arrow(x1, y, 0, color)
  ];
  const tw = labelWidth(label, size);
  const cw = tw + 1.5;
  const ch = size * 1.72;
  out.push(`<rect x="${(cx - cw / 2).toFixed(2)}" y="${(y - ch / 2).toFixed(2)}" `
    + `width="${cw.toFixed(2)}" height="${ch.toFixed(2)}" rx="0.35" fill="#ffffff" fill-opacity="0.97" `
    + `stroke="${color}" stroke-opacity="0.25" stroke-width="0.1"/>`);
  out.push(text(cx, y + 0.05, label, {size, fill: color, weight: 700}));
  return out.join("\n  ");
}

function chainRow(y, segments) {
  return segments.map((s) => dimSegment(y, s)).join("\n  ");
}

function plateFill(p) {
  return Array.isArray(p.fill) ? `url(#grad-${p.id})` : p.fill;
}

function plateDefs() {
  return SPEC.plates
    .filter((p) => Array.isArray(p.fill))
    .map((p) => `    <linearGradient id="grad-${p.id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.fill[0]}"/>
      <stop offset="1" stop-color="${p.fill[1]}"/>
    </linearGradient>`)
    .join("\n");
}

function plateRects() {
  return SPEC.plates.map((p) =>
    `  <rect data-plate="${p.id}" x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" `
    + `fill="${plateFill(p)}" stroke="${p.stroke}" stroke-width="${p.sw}">`
    + `<title>${p.name}｜${p.role}｜权重 ${p.weight}｜x ${p.x} → ${format4(Number(p.x) + Number(p.width))}｜宽 ${p.width}</title></rect>`
  ).join("\n");
}

function plateLabels() {
  const t = text;
  return `
  <!-- 全场外框顶条注记 -->
  ${t(80, 1.35, "全场 · 权重 20 · 宽 160.0000（东区 112.0000 ＋ 西区 48.0000）",
    {size: 1.55, fill: "#0f172a", weight: 800})}

  <!-- 区牌顶条注记（区牌主体被下属牌子盖住，只露顶/底边） -->
  ${t(56, 4.55, "东区 · 权重 14 · 宽 112.0000", {size: 2.15, fill: "#1e3a8a", weight: 800, halo: "#eff6ff", haloWidth: 0.45})}
  ${t(136, 4.55, "西区 · 权重 6 · 宽 48.0000", {size: 1.95, fill: "#134e4a", weight: 800, halo: "#f0fdfa", haloWidth: 0.45})}

  <!-- 甲/乙：登记条 1，摊名内含斜线 -->
  ${t(20, 15.2, "甲/乙", {size: 3.5, fill: "#ffffff", weight: 800})}
  ${t(20, 20.7, "登记条 1 · 权重 5", {size: 1.8, fill: "#dbeafe", weight: 600})}
  ${t(20, 25.1, "宽 40.0000", {size: 1.5, fill: "#bfdbfe", mono: true, weight: 700})}

  <!-- 丙：登记条 2 -->
  ${t(52, 15.2, "丙", {size: 3.3, fill: "#ffffff", weight: 800})}
  ${t(52, 20.7, "登记条 2 · 权重 3", {size: 1.7, fill: "#fef3c7", weight: 600})}
  ${t(52, 25.1, "宽 24.0000", {size: 1.45, fill: "#fde68a", mono: true, weight: 700})}

  <!-- 丁：无登记条的聚合组，顶条写组名，内部嵌一/二 -->
  ${t(88, 9.7, "丁 · 聚合（无登记条）· 权重 6", {size: 2.3, fill: "#ffffff", weight: 800, halo: "#4c1d95", haloWidth: 0.4})}

  <!-- 一：登记条 3 -->
  ${t(80, 17.0, "一", {size: 3.2, fill: "#4c1d95", weight: 800})}
  ${t(80, 21.0, "登记条 3 · 权重 4", {size: 1.55, fill: "#6d28d9", weight: 600})}
  ${t(80, 24.2, "宽 32.0000", {size: 1.3, fill: "#5b21b6", mono: true, weight: 700})}

  <!-- 二：登记条 4 -->
  ${t(104, 16.9, "二", {size: 3.0, fill: "#4c1d95", weight: 800})}
  ${t(104, 20.6, "登记条 4 · 权 2", {size: 1.45, fill: "#6d28d9", weight: 600})}
  ${t(104, 23.8, "16.0000", {size: 1.25, fill: "#5b21b6", mono: true, weight: 700})}

  <!-- 戊：登记条 5，与西区左右对齐、嵌在西区里面 -->
  ${t(136, 15.2, "戊", {size: 3.5, fill: "#ffffff", weight: 800})}
  ${t(136, 20.7, "登记条 5 · 权重 6", {size: 1.8, fill: "#ccfbf1", weight: 600})}
  ${t(136, 25.1, "宽 48.0000 · 与西区对齐", {size: 1.32, fill: "#99f6e4", mono: true, weight: 700})}`;
}

function annotationLayer() {
  const guides = SPEC.boundaryTicks.map((x) =>
    `<line x1="${x}" y1="36" x2="${x}" y2="40.6" stroke="#9aa3b2" stroke-width="0.12"/>`
  ).join("\n  ");
  const ticks = SPEC.boundaryTicks.map((x) =>
    text(x, 66.2, `${format4(x)}`, {size: 1.35, fill: "#5b6472", weight: 600, mono: true})
  ).join("\n  ");
  return `
  <!-- 板底到第一条尺寸链的延伸线 -->
  ${guides}
  <!-- 尺寸链一：五张登记条的五个摊段 -->
  ${chainRow(42.2, SPEC.chains.slips)}
  <!-- 尺寸链二：丁 = 一 + 二 -->
  ${chainRow(48.6, SPEC.chains.ding)}
  <!-- 尺寸链三：东区 / 西区 -->
  ${chainRow(54.6, SPEC.chains.zones)}
  <!-- 尺寸链四：全场 -->
  ${chainRow(60.6, SPEC.chains.total)}
  <!-- 边界横坐标刻度 -->
  ${ticks}
  ${text(80, 70.4, "横坐标 x（牌子宽度方向）：权重 1 ＝ 宽 8.0000，所有坐标单位一致",
    {size: 1.45, fill: "#9aa3b2"})}
  ${text(80, 75.6, "宽度闭合：40.0000 ＋ 24.0000 ＋ 48.0000 ＝ 112.0000（东区）；32.0000 ＋ 16.0000 ＝ 48.0000（丁）；112.0000 ＋ 48.0000 ＝ 160.0000（全场）",
    {size: 1.32, fill: "#4b5563"})}
  ${text(80, 79.6, "第一张登记条写作「东区/甲\\/乙」：\\/ 是转义斜线，摊名就是「甲/乙」这一间，不切成甲、乙两层；丁与西区、全场都没有自己的登记条。",
    {size: 1.32, fill: "#6b7280"})}
  <!-- 标题 -->
  ${text(80, -10.6, "登记条与牌子板布局图", {size: 3.7, fill: "#111827", weight: 800})}
  ${text(80, -6.1, "五张登记条（权重 5 · 3 · 4 · 2 · 6，合计 20）→ 九块可见牌子；权重 1 ＝ 宽 8.0000；东区在左、西区在右，一/二嵌在丁内，戊嵌在西区内",
    {size: 1.5, fill: "#4b5563", weight: 500})}`;
}

export function buildSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780" viewBox="0 0 1200 780"
  style="display:block;max-width:100%;height:auto" role="img"
  aria-label="五张登记条对应的牌子板：全场宽160.0000，东区112.0000，西区48.0000，甲/乙40.0000，丙24.0000，丁48.0000（一32.0000加二16.0000），戊48.0000">
  <rect width="1200" height="780" fill="#ffffff"/>
  <g transform="translate(104 150) scale(6.4)" font-family="${FONT_SANS}">
  <defs>
${plateDefs()}
  </defs>
  <!-- 牌子（按从外到里、从左到右的绘制顺序；子牌后画压在组牌之上） -->
  <rect data-board="slip-sign" x="0" y="0" width="160" height="36" fill="#fcfdff"/>
  ${plateRects()}
  <rect data-frame="outer" x="0" y="0" width="160" height="36" fill="none" stroke="#111827" stroke-width="0.34"/>
  ${plateLabels()}
  ${annotationLayer()}
  </g>
</svg>
`;
}

/* ------------------------------------------------------------------ */
/* 4. HTML 核对页                                                      */
/* ------------------------------------------------------------------ */

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function buildHTML(svg, checks) {
  const slipRows = SPEC.slips.map((s) => `
      <tr>
        <td class="num">${s.no}</td>
        <td class="mono">${escapeHtml(s.raw)}</td>
        <td class="mono">${escapeHtml(s.path.join(" / "))}</td>
        <td>${escapeHtml(s.name)}</td>
        <td class="num">${s.weight}</td>
        <td class="num">${s.width}</td>
      </tr>`).join("");
  const plateRows = SPEC.plates.map((p) => `
      <tr>
        <td><span class="dot" style="background:${Array.isArray(p.fill)
          ? `linear-gradient(${p.fill[0]},${p.fill[1]})` : p.fill}"></span>${p.name}</td>
        <td>${p.role}${p.slipNo ? ` · 登记条 ${p.slipNo}` : ""}</td>
        <td>${p.parent == null ? "—" : p.parent}</td>
        <td class="num">${p.weight}</td>
        <td class="num">(${p.x}, ${p.y}) → (${format4(Number(p.x) + Number(p.width))}, ${format4(Number(p.y) + Number(p.height))})</td>
        <td class="num">${p.width} × ${p.height}</td>
      </tr>`).join("");
  const checkItems = checks.map((c) => `
        <li class="${c.pass ? "ok" : "bad"}"><span class="mark">${c.pass ? "✓" : "✗"}</span>
          <span>${escapeHtml(c.name)} <code>= ${escapeHtml(c.actual)}</code>${c.pass ? "" : `（期望 ${escapeHtml(c.expected)}）`}</span></li>`).join("\n");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>登记条与牌子板布局 · 宽 160.0000 · 权重合计 20</title>
<style>
  :root { --ink:#111827; --muted:#5b6472; --line:#e5e7eb; --bg:#f3f4f6; --card:#ffffff; --accent:#1d4ed8; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink);
    font-family:"Noto Sans SC","Source Han Sans SC","Microsoft YaHei","PingFang SC","WenQuanYi Zen Hei",system-ui,sans-serif;
    line-height:1.65; }
  main { max-width:1240px; margin:0 auto; padding:32px 24px 56px; }
  header h1 { font-size:28px; margin:0 0 8px; letter-spacing:.5px; }
  header p { margin:0 0 20px; color:var(--muted); font-size:15px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px;
    box-shadow:0 10px 30px rgba(17,24,39,.08); padding:18px; margin-bottom:24px; }
  .figure { overflow-x:auto; }
  .figure svg { width:100%; min-width:900px; height:auto; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:24px; align-items:start; }
  @media (max-width:1100px){ .grid { grid-template-columns:1fr; } }
  h2 { font-size:19px; margin:4px 0 12px; }
  .table-wrap { overflow-x:auto; }
  table { width:100%; border-collapse:collapse; font-size:14px; }
  th,td { text-align:left; padding:9px 10px; border-bottom:1px solid var(--line); vertical-align:middle; }
  th { font-size:13px; color:var(--muted); font-weight:600; white-space:nowrap; }
  td.num, th.num { font-family:"DejaVu Sans Mono",Consolas,monospace; font-size:13px; white-space:nowrap; }
  td.mono { font-family:"DejaVu Sans Mono",Consolas,monospace; font-size:12.5px; }
  .dot { display:inline-block; width:14px; height:14px; border-radius:4px; margin-right:8px; vertical-align:-2px; }
  ul.checks { list-style:none; margin:0; padding:0; font-size:13.5px; }
  ul.checks li { display:flex; gap:9px; padding:7px 0; border-bottom:1px dashed var(--line); }
  ul.checks li:last-child { border-bottom:none; }
  .mark { flex:none; width:20px; height:20px; border-radius:50%; color:#fff; font-size:12px;
    display:inline-flex; align-items:center; justify-content:center; margin-top:3px; }
  .ok .mark { background:#15803d; }
  .bad .mark { background:#b91c1c; }
  code { font-family:"DejaVu Sans Mono",Consolas,monospace; background:#f1f5f9; padding:1px 6px; border-radius:5px; font-size:12.5px; }
  .note { font-size:13px; color:var(--muted); margin-top:12px; }
  footer { color:var(--muted); font-size:13px; text-align:center; margin-top:8px; }
  .tag { display:inline-block; background:#eef2ff; color:#3730a3; border-radius:999px; padding:2px 12px; font-size:12.5px; margin:0 6px 6px 0; }
</style>
</head>
<body>
<main>
  <header>
    <h1>登记条与牌子板布局 · 五张登记条 → 九块牌子</h1>
    <p>
      <span class="tag">全场宽 160.0000 ＝ 权重 20 × 8.0000</span>
      <span class="tag">东区 112.0000（权重 14）</span>
      <span class="tag">西区 48.0000（权重 6）</span>
      <span class="tag">甲/乙 是一间摊（斜杠属于名字）</span>
      <span class="tag">丁 ＝ 一 32.0000 ＋ 二 16.0000</span>
    </p>
  </header>

  <section class="card figure" aria-label="登记条牌子板布局矢量图">
${svg}
  </section>

  <section class="card">
    <h2>五张登记条（斜线路径与权重）</h2>
    <div class="table-wrap">
    <table>
      <thead><tr><th>条号</th><th>登记条原文</th><th>正确切层</th><th>摊名</th><th class="num">权重</th><th class="num">牌子宽</th></tr></thead>
      <tbody>
${slipRows}
      </tbody>
    </table>
    </div>
    <p class="note">第一条写作 <code>东区/甲\/乙</code>：<code>\/</code> 是转义斜线，解析为摊名「甲/乙」内部的一个 <code>/</code>，
    所以它只占东区下的一层、宽 40.0000；若把每条斜线都当分隔符硬切，会凭空多出「甲→乙」一层，牌子板上没有这一层。</p>
  </section>

  <div class="grid">
    <section class="card">
      <h2>九块牌子几何明细（原点在全场左缘，x 沿宽度方向）</h2>
      <div class="table-wrap">
      <table>
        <thead><tr><th>牌子</th><th>角色</th><th>挂在</th><th class="num">权重</th><th class="num">范围 (x,y) → (x₂,y₂)</th><th class="num">宽 × 高</th></tr></thead>
        <tbody>
${plateRows}
        </tbody>
      </table>
      </div>
      <p class="note">任务书只规定宽度与左右缘对齐；表中 y/height 是图面表现嵌套层级的竖直槽位。
      恒等式：40.0000＋24.0000＋48.0000＝112.0000；32.0000＋16.0000＝48.0000；112.0000＋48.0000＝160.0000。</p>
    </section>

    <section class="card">
      <h2>任务书恒等式复核（${checks.filter((c) => c.pass).length}/${checks.length} 通过）</h2>
      <ul class="checks">
${checkItems}
      </ul>
    </section>
  </div>

  <footer>
    由 <code>node scripts/slip-sign.mjs</code> 依据五张登记条与任务书坐标生成；
    <code>node scripts/verify-slip-sign.mjs</code> 可独立校验 SVG 坐标、标注与全部恒等式；
    布局同时用仓库内 <code>d3-hierarchy</code> 的 hierarchy.sum / partition 复算。
  </footer>
</main>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/* 5. 主流程：生成全部产物                                              */
/* ------------------------------------------------------------------ */

function main() {
  const checks = runChecks();
  const failed = checks.filter((c) => !c.pass);
  if (failed.length) {
    console.error("任务书校验失败：");
    for (const c of failed) console.error(`  ✗ ${c.name}（实际 ${c.actual}，期望 ${c.expected}）`);
    process.exit(1);
  }

  const svg = buildSVG();
  const html = buildHTML(svg, checks);
  const board = buildSignBoard();
  const manifest = {
    generatedAt: new Date().toISOString(),
    task: SPEC.task,
    spec: SPEC,
    board: {
      unitWidth: board.unitWidth,
      totalWidth: board.totalWidth,
      plates: board.plates.map((p) => ({
        id: p.id, name: p.name, role: p.role, depth: p.depth,
        parent: p.parent, slipNo: p.slipNo, ownWeight: p.ownWeight,
        totalWeight: p.totalWeight, x: p.x, width: p.width, right: p.right,
        x4: p.x4, width4: p.width4, right4: p.right4
      }))
    },
    checks,
    artifacts: ["slip-sign.svg", "slip-sign.html", "index.html", "slip-sign.geometry.json"]
  };

  writeFileSync(join(ROOT, "slip-sign.svg"), svg, "utf8");
  writeFileSync(join(ROOT, "slip-sign.html"), html, "utf8");
  writeFileSync(join(ROOT, "index.html"), html, "utf8");
  writeFileSync(join(ROOT, "slip-sign.geometry.json"), JSON.stringify(manifest, null, 2), "utf8");

  console.log(`✓ ${checks.length} 项恒等式/坐标复核全部通过（含 d3-hierarchy partition 复算）`);
  console.log("✓ 写出 slip-sign.svg");
  console.log("✓ 写出 slip-sign.html / index.html");
  console.log("✓ 写出 slip-sign.geometry.json");
}

// 仅在直接运行本脚本时生成产物；被 test / verify 导入时不执行。
if (process.argv[1] && /(^|\/)slip-sign\.mjs$/.test(process.argv[1])) main();
