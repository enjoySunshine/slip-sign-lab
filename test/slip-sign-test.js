import assert from "node:assert";
import {it} from "vitest";
import {SPEC, runChecks, buildSVG, buildHTML} from "../scripts/slip-sign.mjs";
import {
  SLIP_RECORDS,
  parseSlipPath,
  formatSlipPath,
  buildSignBoard,
  buildSignTree,
  layoutSignTree
} from "../src/slipSign.js";
import {hierarchy, partition} from "d3-hierarchy";

// 「slip-sign-lab」任务回归校验：
// 五张登记条的转义斜线切层、权重→8.0000 比例尺、九块牌子的坐标与
// 全部加减/对齐恒等式，都严格来自任务书；SVG 必须含精确矩形与标注。

const board = buildSignBoard();
const plateByName = new Map(board.plates.map((p) => [p.name, p]));

it("第一张登记条的转义斜线不切层：甲/乙是东区下的一间摊", () => {
  assert.strictEqual(SLIP_RECORDS[0].raw, "东区/甲\\/乙");
  assert.deepStrictEqual(parseSlipPath(SLIP_RECORDS[0].raw), ["东区", "甲/乙"]);
  // 逆运算保持原文。
  for (const record of SLIP_RECORDS) {
    assert.strictEqual(formatSlipPath(parseSlipPath(record.raw)), record.raw);
  }
  // 错误做法：把转义还原后每条斜线都切，会得到 东区/甲/乙 三层。
  const naive = SLIP_RECORDS[0].raw.replace(/\\\//g, "/").split("/");
  assert.deepStrictEqual(naive, ["东区", "甲", "乙"]);

  const tree = buildSignTree();
  assert.deepStrictEqual(tree.children.map((n) => n.name), ["东区", "西区"]);
  const east = tree.children[0];
  assert.deepStrictEqual(east.children.map((n) => n.name), ["甲/乙", "丙", "丁"]);
  assert.strictEqual(east.children[0].role, "stall");
  assert.strictEqual(east.children[0].weight, 5);
  const ding = east.children[2];
  assert.strictEqual(ding.role, "group"); // 丁没有登记条，是聚合组
  assert.deepStrictEqual(ding.children.map((n) => n.name), ["一", "二"]);
  assert.deepStrictEqual(tree.children[1].children.map((n) => n.name), ["戊"]);
});

it("五张登记条权重合计 20，权重 1 对应宽 8.0000", () => {
  assert.strictEqual(SLIP_RECORDS.reduce((s, r) => s + r.weight, 0), 20);
  const expected = [
    ["甲/乙", 5, "40.0000"], ["丙", 3, "24.0000"], ["一", 4, "32.0000"],
    ["二", 2, "16.0000"], ["戊", 6, "48.0000"]
  ];
  for (const [name, weight, width4] of expected) {
    const p = plateByName.get(name);
    assert.strictEqual(p.totalWeight, weight);
    assert.strictEqual(p.width4, width4);
  }
  assert.strictEqual(board.plates[0].width4, "160.0000");
});

it("九块牌子的 x / width / right 与任务书逐字一致", () => {
  const rows = [
    ["all", "全场", 0, "160.0000", "160.0000"],
    ["east", "东区", 0, "112.0000", "112.0000"],
    ["west", "西区", 112, "48.0000", "160.0000"],
    ["ab", "甲/乙", 0, "40.0000", "40.0000"],
    ["c", "丙", 40, "24.0000", "64.0000"],
    ["d", "丁", 64, "48.0000", "112.0000"],
    ["one", "一", 64, "32.0000", "96.0000"],
    ["two", "二", 96, "16.0000", "112.0000"],
    ["e", "戊", 112, "48.0000", "160.0000"]
  ];
  assert.strictEqual(SPEC.plates.length, 9);
  for (const [id, name, x, width4, right4] of rows) {
    const spec = SPEC.plates.find((p) => p.id === id);
    assert.ok(spec, `SPEC 缺少 ${id}`);
    assert.strictEqual(spec.name, name);
    assert.strictEqual(spec.x, x.toFixed(4));
    assert.strictEqual(spec.width, width4);
    assert.strictEqual((Number(spec.x) + Number(spec.width)).toFixed(4), right4);
    const actual = plateByName.get(name);
    assert.strictEqual(actual.x4, x.toFixed(4), `${name} 左缘`);
    assert.strictEqual(actual.width4, width4, `${name} 宽`);
    assert.strictEqual(actual.right4, right4, `${name} 右缘`);
  }
});

it("任务书全部恒等式复核通过（runChecks 无失败项，且不少于 25 项）", () => {
  const checks = runChecks();
  assert.ok(checks.length >= 25, `校验项只有 ${checks.length} 项`);
  const failed = checks.filter((c) => !c.pass);
  assert.deepStrictEqual(failed, [], `失败的校验：${failed.map((c) => c.name).join("；")}`);
});

it("闭合与对齐关系：两层加法链与边缘对齐全部成立", () => {
  const num = (name) => plateByName.get(name);
  // 丁 = 一 + 二
  assert.strictEqual(num("一").width + num("二").width, num("丁").width);
  // 东区 = 甲/乙 + 丙 + 丁
  assert.strictEqual(num("甲/乙").width + num("丙").width + num("丁").width, num("东区").width);
  // 全场 = 东区 + 西区
  assert.strictEqual(num("东区").width + num("西区").width, num("全场").width);
  // 甲/乙 左缘对齐东区/全场左缘
  assert.strictEqual(num("甲/乙").x, 0);
  assert.strictEqual(num("东区").x, 0);
  assert.strictEqual(num("全场").x, 0);
  // 丙紧挨甲/乙；丁右缘对齐东区右缘
  assert.strictEqual(num("丙").x, num("甲/乙").right);
  assert.strictEqual(num("丁").x, num("丙").right);
  assert.strictEqual(num("丁").right, num("东区").right);
  // 一/二 在丁内相接
  assert.strictEqual(num("一").x, num("丁").x);
  assert.strictEqual(num("一").right, num("二").x);
  assert.strictEqual(num("二").right, num("丁").right);
  // 西区/戊 左右对齐；东区在左、西区在右，西区右缘＝全场右缘
  assert.strictEqual(num("西区").x, num("戊").x);
  assert.strictEqual(num("西区").right, num("戊").right);
  assert.strictEqual(num("东区").right, num("西区").x);
  assert.strictEqual(num("西区").right, num("全场").right);
  // 丁与西区同宽
  assert.strictEqual(num("丁").width, num("西区").width);
});

it("仓库 d3-hierarchy 的 hierarchy.sum + partition 复算同一套坐标", () => {
  const root = hierarchy(buildSignTree())
    .sum((d) => (d.weight == null ? 0 : d.weight));
  partition().size([160, 40])(root);
  const byName = new Map(root.descendants().map((n) => [n.data.name, n]));
  for (const p of board.plates) {
    const node = byName.get(p.name);
    assert.ok(node, `d3 树缺少 ${p.name}`);
    assert.ok(Math.abs(node.x0 - p.x) < 1e-9, `${p.name} d3 x0=${node.x0} 期望 ${p.x}`);
    assert.ok(Math.abs((node.x1 - node.x0) - p.width) < 1e-9, `${p.name} d3 width`);
  }
  // 叶子权重经 sum 后聚合值正确
  assert.strictEqual(root.value, 20);
  assert.strictEqual(byName.get("东区").value, 14);
  assert.strictEqual(byName.get("丁").value, 6);
  assert.strictEqual(byName.get("西区").value, 6);
});

it("SVG 包含九块牌子的精确矩形、外框与全部规定标注", () => {
  const svg = buildSVG();
  for (const p of SPEC.plates) {
    const needle = `data-plate="${p.id}" x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}"`;
    assert.ok(svg.includes(needle), `缺少牌子 ${p.name} 的精确矩形：${needle}`);
  }
  assert.ok(svg.includes('<rect data-frame="outer" x="0" y="0" width="160" height="36"'));
  for (const label of [
    "8.0000", "160.0000", "112.0000", "48.0000", "40.0000", "24.0000", "32.0000", "16.0000",
    "全场", "东区", "西区", "甲/乙", "丙", "丁", "一", "二", "戊", "登记条"
  ]) {
    assert.ok(svg.includes(label), `SVG 缺少标注「${label}」`);
  }
  assert.ok(svg.includes("东区/甲\\/乙"), "SVG 保留第一条登记条的转义写法");
  assert.ok((svg.match(/48\.0000/g) || []).length >= 5, "48.0000 多处出现");
  assert.ok((svg.match(/160\.0000/g) || []).length >= 3, "160.0000 多处出现");
});

it("HTML 核对页内嵌同一份 SVG 并列出全部校验结果", () => {
  const checks = runChecks();
  const html = buildHTML(buildSVG(), checks);
  assert.ok(html.includes("<svg"));
  assert.ok(html.includes("slip-sign"));
  assert.ok(html.includes("甲/乙"));
  assert.ok(html.includes(`${checks.length}/${checks.length} 通过`));
  for (const c of checks) assert.ok(html.includes(c.name));
});

it("layoutSignTree 可对任意记录复用：空树只有根、单条路径正确落位", () => {
  const tree = buildSignTree([{no: 1, raw: "北区/亭", weight: 7}], "全场");
  layoutSignTree(tree);
  assert.strictEqual(tree.totalWeight, 7);
  assert.strictEqual(tree.width, 56);
  assert.strictEqual(tree.children[0].name, "北区");
  assert.strictEqual(tree.children[0].children[0].name, "亭");
  assert.strictEqual(tree.children[0].children[0].x, 0);
  assert.strictEqual(tree.children[0].children[0].width, 56);
});
