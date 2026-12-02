/**
 * slipSign.js —— 「登记条 → 牌子板」层级解析与宽度布局。
 *
 * 任务书里的五张登记条用斜线书写路径，权重写在条尾：
 *
 *   1. 东区/甲\/乙  权重 5
 *   2. 东区/丙      权重 3
 *   3. 东区/丁/一   权重 4
 *   4. 东区/丁/二   权重 2
 *   5. 西区/戊      权重 6
 *
 * 关键约定：
 *   - 路径中只有「未被反斜杠转义的斜线」才是层级分隔符；
 *     第一张条里的 `甲\/乙` 是一间摊的名字「甲/乙」，斜杠属于名字，
 *     不能把第一张条从每条斜线处硬切成 东区 / 甲 / 乙 三层。
 *   - 权重 1 画成宽 UNIT_WIDTH（8.0000）；牌子宽度 = 权重合计 × 8。
 *   - 丁、西区、全场都没有自己的登记条：丁 = 一 + 二，西区 = 戊，
 *     全场 = 东区 + 西区；这些聚合节点由登记条路径自动补出。
 *   - 同一父节点下的牌子从左到右紧挨排列，子牌子宽度之和等于父牌子宽度，
 *     因此左缘横坐标可以逐段累加得到，全部数值都是整数个 8 单位。
 */

/** 权重 1 对应的牌子宽度（任务书：权重 1 画成宽 8.0000）。 */
export const UNIT_WIDTH = 8;

/** 全场牌子的名字（它本身没有登记条，是东区与西区的聚合）。 */
export const ROOT_NAME = "全场";

/**
 * 五张登记条的原始写法。`raw` 保留任务书上的转义形式
 * （`甲\/乙` 中的反斜杠是转义符，不是名字的一部分）。
 */
export const SLIP_RECORDS = [
  {no: 1, raw: "东区/甲\\/乙", weight: 5},
  {no: 2, raw: "东区/丙", weight: 3},
  {no: 3, raw: "东区/丁/一", weight: 4},
  {no: 4, raw: "东区/丁/二", weight: 2},
  {no: 5, raw: "西区/戊", weight: 6}
];

/** 把数值格式化为任务书使用的四位小数字符串，如 48 -> "48.0000"。 */
export function format4(value) {
  return Number(value).toFixed(4);
}

/**
 * 解析一条登记条路径：
 *   - `\/` 是转义斜线，还原为名字中的一个 `/`，不切层；
 *   - 其余 `/` 是层级分隔符。
 *
 * @param {string} raw 登记条上的路径原文，例如 "东区/甲\\/乙"
 * @returns {string[]} 层级段数组，例如 ["东区", "甲/乙"]
 */
export function parseSlipPath(raw) {
  const segments = [];
  let current = "";
  for (let i = 0; i < raw.length; ++i) {
    const ch = raw[i];
    if (ch === "\\" && raw[i + 1] === "/") {
      current += "/";
      ++i; // 跳过被转义的斜线
    } else if (ch === "/") {
      segments.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  segments.push(current);
  return segments;
}

/**
 * 把层级段重新写回登记条原文：段名内部的 `/` 转义成 `\/`，
 * 段间用未转义的 `/` 连接。parseSlipPath 的逆运算。
 */
export function formatSlipPath(segments) {
  return segments
    .map((segment) => segment.replace(/\//g, "\\/"))
    .join("/");
}

/**
 * 解析全部登记条，得到带路径、摊名与宽度的记录。
 * @param {Array<{no?:number, raw?:string, path?:string[], weight:number}>} [records]
 */
export function parseSlips(records = SLIP_RECORDS) {
  return records.map((record, index) => {
    const path = Array.isArray(record.path)
      ? record.path.slice()
      : parseSlipPath(record.raw);
    const name = path[path.length - 1];
    return {
      no: record.no == null ? index + 1 : record.no,
      raw: record.raw == null ? formatSlipPath(path) : record.raw,
      path,
      name,
      weight: record.weight,
      width: record.weight * UNIT_WIDTH
    };
  });
}

/**
 * 由登记条构建牌子层级树。
 *
 * 每条登记条路径的末段是挂权重的登记摊（stall）；中间各段是
 * 没有登记条、由下属摊聚合出来的组（group/zone/board）。
 * 子节点按登记条出现顺序排列，同一路径只建一个节点。
 *
 * @returns {{name:string, role:string, children:object[], slipNo?:number, weight?:number}}
 */
export function buildSignTree(records = SLIP_RECORDS, rootName = ROOT_NAME) {
  const root = {name: rootName, role: "board", children: []};
  const nodeByKey = new Map([[rootName, root]]);

  const slips = parseSlips(records);
  for (const slip of slips) {
    let parent = root;
    const keyParts = [rootName];
    for (let depth = 0; depth < slip.path.length; ++depth) {
      const segment = slip.path[depth];
      keyParts.push(segment);
      const key = keyParts.join("\u0000");
      const isTerminal = depth === slip.path.length - 1;
      let node = nodeByKey.get(key);
      if (!node) {
        // 路径第 0 段是全场之下的「区」（东区/西区）；更深的非末段是
        // 没有登记条的聚合组（丁）；末段是挂权重的登记摊。
        node = {
          name: segment,
          role: isTerminal ? "stall" : depth === 0 ? "zone" : "group",
          children: []
        };
        nodeByKey.set(key, node);
        parent.children.push(node);
      }
      if (isTerminal) {
        node.role = "stall";
        node.weight = slip.weight;
        node.slipNo = slip.no;
      }
      parent = node;
    }
  }

  return root;
}

/**
 * 计算树上每个牌子的合计权重、宽度与左缘横坐标。
 *
 * 后序遍历求和（聚合节点的权重 = 子节点权重之和），
 * 再前序遍历在每个父节点内部从左到右紧排。
 * 直接修改并返回树节点，同时给每个节点写入：
 *   totalWeight / width / x / right / depth。
 */
export function layoutSignTree(root, unitWidth = UNIT_WIDTH) {
  const sumUp = (node, depth) => {
    node.depth = depth;
    if (node.children && node.children.length) {
      node.totalWeight = node.children.reduce(
        (sum, child) => sum + sumUp(child, depth + 1),
        0
      );
    } else {
      node.totalWeight = node.weight || 0;
    }
    node.width = node.totalWeight * unitWidth;
    return node.totalWeight;
  };
  sumUp(root, 0);

  const pack = (node, x) => {
    node.x = x;
    node.right = x + node.width;
    let cursor = x;
    for (const child of node.children || []) {
      pack(child, cursor);
      cursor += child.width;
    }
  };
  pack(root, 0);
  return root;
}

const PLATE_ID_BY_NAME = {
  [ROOT_NAME]: "all",
  东区: "east",
  西区: "west",
  "甲/乙": "ab",
  丙: "c",
  丁: "d",
  一: "one",
  二: "two",
  戊: "e"
};

/**
 * 把布局后的树拍平成牌子清单。`order` 采用任务书「从外到里」
 * 列举宽度的顺序：全场、东区、西区、甲/乙、丙、丁、一、二、戊。
 */
export function flattenPlates(root) {
  const byName = new Map();
  const walk = (node, parent) => {
    const plate = {
      id: PLATE_ID_BY_NAME[node.name] || `plate-${node.name}`,
      name: node.name,
      role: node.role,
      depth: node.depth,
      parent: parent ? parent.name : null,
      parentId: parent ? PLATE_ID_BY_NAME[parent.name] || null : null,
      slipNo: node.slipNo || null,
      ownWeight: node.weight == null ? null : node.weight,
      totalWeight: node.totalWeight,
      x: node.x,
      width: node.width,
      right: node.right,
      x4: format4(node.x),
      width4: format4(node.width),
      right4: format4(node.right)
    };
    byName.set(node.name, plate);
    for (const child of node.children || []) walk(child, node);
    return plate;
  };
  walk(root, null);

  const narrativeOrder = [
    ROOT_NAME, "东区", "西区", "甲/乙", "丙", "丁", "一", "二", "戊"
  ];
  const plates = narrativeOrder.map((name) => byName.get(name));
  return {plates, byName};
}

/**
 * 一次性构建任务书的完整牌子板模型：
 * 登记条解析结果 + 层级树 + 布局坐标 + 按任务书顺序排列的牌子表。
 */
export function buildSignBoard(records = SLIP_RECORDS, rootName = ROOT_NAME) {
  const slips = parseSlips(records);
  const tree = layoutSignTree(buildSignTree(records, rootName));
  const {plates, byName} = flattenPlates(tree);
  return {
    unitWidth: UNIT_WIDTH,
    rootName,
    slips,
    tree,
    plates,
    byName,
    totalWidth: plates[0].width
  };
}
