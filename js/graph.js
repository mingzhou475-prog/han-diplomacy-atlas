import { loadKnowledgeBase, resolveNode, labelForNode } from "./data-loader.js";
import { computeLayout } from "./graph-layout.js";

const NODE_RADIUS = { person: 26, place: 24, event: 28 };
const KIND_LABEL = { person: "人物", place: "地点", event: "事件" };

const SVG_WIDTH = 880;
const SVG_HEIGHT = 520;

function nodeKey(kind, id) {
  return `${kind}:${id}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildGraph(data) {
  const nodes = [];
  const nodeMap = new Map();

  for (const p of data.persons) {
    const id = nodeKey("person", p.id);
    const n = { id, kind: "person", entityId: p.id, data: p, r: NODE_RADIUS.person };
    nodes.push(n);
    nodeMap.set(id, n);
  }
  for (const p of data.places) {
    const id = nodeKey("place", p.id);
    const n = { id, kind: "place", entityId: p.id, data: p, r: NODE_RADIUS.place };
    nodes.push(n);
    nodeMap.set(id, n);
  }
  for (const e of data.events) {
    const id = nodeKey("event", e.id);
    const n = { id, kind: "event", entityId: e.id, data: e, r: NODE_RADIUS.event };
    nodes.push(n);
    nodeMap.set(id, n);
  }

  const edges = data.relations
    .map((rel) => {
      const source = nodeKey(rel.from.kind, rel.from.id);
      const target = nodeKey(rel.to.kind, rel.to.id);
      if (!nodeMap.has(source) || !nodeMap.has(target)) return null;
      return { id: rel.id, source, target, rel };
    })
    .filter(Boolean);

  return { nodes, edges, nodeMap };
}

function displayLabel(node) {
  const { kind, data } = node;
  if (kind === "person") return data.name_zh;
  if (kind === "place") return data.name_zh;
  if (kind === "event") return data.title_zh;
  return data.id;
}

function wrapLabel(text, maxLen = 8) {
  if (text.length <= maxLen) return [text];
  const lines = [];
  for (let i = 0; i < text.length; i += maxLen) {
    lines.push(text.slice(i, i + maxLen));
  }
  return lines;
}

function createNodeShape(kind, r) {
  const ns = "http://www.w3.org/2000/svg";
  if (kind === "person") {
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("r", String(r));
    c.setAttribute("class", "node-shape");
    return c;
  }
  if (kind === "place") {
    const rect = document.createElementNS(ns, "rect");
    const side = r * 1.65;
    rect.setAttribute("x", String(-side / 2));
    rect.setAttribute("y", String(-side / 2));
    rect.setAttribute("width", String(side));
    rect.setAttribute("height", String(side));
    rect.setAttribute("rx", "2");
    rect.setAttribute("class", "node-shape");
    return rect;
  }
  const rect = document.createElementNS(ns, "rect");
  const w = r * 2.1;
  const h = r * 1.35;
  rect.setAttribute("x", String(-w / 2));
  rect.setAttribute("y", String(-h / 2));
  rect.setAttribute("width", String(w));
  rect.setAttribute("height", String(h));
  rect.setAttribute("rx", "6");
  rect.setAttribute("class", "node-shape");
  return rect;
}

function renderGraph(svg, graph, positions, onSelect) {
  const ns = "http://www.w3.org/2000/svg";
  svg.setAttribute("viewBox", `0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`);
  svg.replaceChildren();

  const defs = document.createElementNS(ns, "defs");
  svg.appendChild(defs);

  const gEdges = document.createElementNS(ns, "g");
  gEdges.setAttribute("class", "graph-edges");
  const gEdgeLabels = document.createElementNS(ns, "g");
  const gNodes = document.createElementNS(ns, "g");
  gNodes.setAttribute("class", "graph-nodes");

  const edgeEls = new Map();

  for (const edge of graph.edges) {
    const sp = positions.get(edge.source);
    const tp = positions.get(edge.target);
    if (!sp || !tp) continue;

    const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", String(sp.x));
    line.setAttribute("y1", String(sp.y));
    line.setAttribute("x2", String(tp.x));
    line.setAttribute("y2", String(tp.y));
    line.setAttribute("class", "graph-edge");
    line.dataset.edgeId = edge.id;
    gEdges.appendChild(line);
    edgeEls.set(edge.id, line);

    const label = edge.rel.label_zh || edge.rel.type;
    const mx = (sp.x + tp.x) / 2;
    const my = (sp.y + tp.y) / 2;
    const text = document.createElementNS(ns, "text");
    text.setAttribute("x", String(mx));
    text.setAttribute("y", String(my - 6));
    text.setAttribute("class", "graph-edge-label");
    text.textContent = label;
    gEdgeLabels.appendChild(text);
  }

  const nodeEls = new Map();

  for (const node of graph.nodes) {
    const pos = positions.get(node.id);
    if (!pos) continue;

    const g = document.createElementNS(ns, "g");
    g.setAttribute("class", `graph-node graph-node--${node.kind}`);
    g.setAttribute("transform", `translate(${pos.x}, ${pos.y})`);
    g.setAttribute("role", "button");
    g.setAttribute("tabindex", "0");
    g.dataset.nodeId = node.id;
    g.appendChild(createNodeShape(node.kind, node.r));

    const lines = wrapLabel(displayLabel(node));
    lines.forEach((line, i) => {
      const text = document.createElementNS(ns, "text");
      text.setAttribute("class", "node-label");
      text.setAttribute("y", String(node.r + 14 + i * 14));
      text.textContent = line;
      g.appendChild(text);
    });

    const activate = () => onSelect(node.id);
    g.addEventListener("click", (e) => {
      e.stopPropagation();
      activate();
    });
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });

    gNodes.appendChild(g);
    nodeEls.set(node.id, g);
  }

  svg.append(gEdges, gEdgeLabels, gNodes);

  return { nodeEls, edgeEls };
}

function getRelatedEdges(graph, nodeId) {
  return graph.edges.filter(
    (e) => e.source === nodeId || e.target === nodeId
  );
}

function renderDetail(panel, graph, data, nodeId) {
  const node = graph.nodeMap.get(nodeId);
  if (!node) return;

  const related = getRelatedEdges(graph, nodeId);
  const sourceIdSet = new Set(node.data.source_ids || []);
  related.forEach((e) => {
    (e.rel.source_ids || []).forEach((id) => sourceIdSet.add(id));
  });

  const metaParts = [];
  if (node.kind === "person") {
    if (node.data.name_en) metaParts.push(node.data.name_en);
    if (node.data.period) metaParts.push(node.data.period);
    if (node.data.roles?.length) metaParts.push(node.data.roles.join(" · "));
  } else if (node.kind === "place") {
    if (node.data.name_en) metaParts.push(node.data.name_en);
    if (node.data.modern_note) metaParts.push(node.data.modern_note);
  } else if (node.kind === "event") {
    if (node.data.date) metaParts.push(node.data.date);
  }

  const relItems = related
    .map((e) => {
      const isOut = e.source === nodeId;
      const otherKey = isOut ? e.target : e.source;
      const [kind, entityId] = otherKey.split(":");
      const otherNode = resolveNode(data.index, { kind, id: entityId });
      const otherLabel = labelForNode(otherNode, kind);
      const dir = isOut ? "→" : "←";
      const relLabel = e.rel.label_zh || e.rel.type;
      const period = e.rel.period ? `（${e.rel.period}）` : "";
      return `<li>
        <span class="rel-type">${escapeHtml(relLabel)}${escapeHtml(period)}</span>
        ${dir} ${escapeHtml(otherLabel)}
        <span class="rel-type">（${escapeHtml(KIND_LABEL[kind] || kind)}）</span>
      </li>`;
    })
    .join("");

  const sourceItems = [...sourceIdSet]
    .map((id) => data.index.byId.source[id])
    .filter(Boolean)
    .map(
      (s) =>
        `<li><cite>${escapeHtml(s.title)}</cite> · ${escapeHtml(s.citation)}${s.note ? ` — ${escapeHtml(s.note)}` : ""}</li>`
    )
    .join("");

  panel.innerHTML = `
    <span class="detail-kind">${escapeHtml(KIND_LABEL[node.kind])}</span>
    <h3>${escapeHtml(displayLabel(node))}</h3>
    ${metaParts.length ? `<p class="meta">${escapeHtml(metaParts.join(" · "))}</p>` : ""}
    <p class="summary">${escapeHtml(node.data.summary || "")}</p>

    <section class="detail-section" aria-labelledby="rel-heading">
      <h4 id="rel-heading">相关关系（${related.length}）</h4>
      ${related.length ? `<ul>${relItems}</ul>` : "<p class=\"meta\">暂无 relations.json 中的连边。</p>"}
    </section>

    <section class="detail-section" aria-labelledby="src-heading">
      <h4 id="src-heading">关联史料</h4>
      ${sourceItems ? `<ul>${sourceItems}</ul>` : "<p class=\"meta\">暂无标注出处。</p>"}
    </section>
  `;
}

function setSelection(nodeEls, edgeEls, graph, selectedId) {
  const relatedEdgeIds = new Set(
    getRelatedEdges(graph, selectedId).map((e) => e.id)
  );
  const relatedNodeIds = new Set([selectedId]);
  getRelatedEdges(graph, selectedId).forEach((e) => {
    relatedNodeIds.add(e.source);
    relatedNodeIds.add(e.target);
  });

  nodeEls.forEach((el, id) => {
    const selected = id === selectedId;
    const dimmed = selectedId && !relatedNodeIds.has(id);
    el.classList.toggle("is-selected", selected);
    el.classList.toggle("is-dimmed", dimmed);
  });

  edgeEls.forEach((el, id) => {
    el.classList.toggle("is-active", relatedEdgeIds.has(id));
  });
}

async function main() {
  const svg = document.getElementById("graph-svg");
  const detail = document.getElementById("graph-detail");

  try {
    const data = await loadKnowledgeBase();
    const graph = buildGraph(data);
    const layoutEdges = graph.edges.map((e) => ({
      source: e.source,
      target: e.target,
    }));
    const positions = computeLayout(graph.nodes, layoutEdges, {
      width: SVG_WIDTH,
      height: SVG_HEIGHT,
    });

    let selectedId = null;
    const { nodeEls, edgeEls } = renderGraph(svg, graph, positions, (nodeId) => {
      selectedId = nodeId;
      setSelection(nodeEls, edgeEls, graph, selectedId);
      renderDetail(detail, graph, data, nodeId);
    });

    const defaultNode =
      graph.nodeMap.get(nodeKey("person", "feng-liao")) || graph.nodes[0];
    if (defaultNode) {
      selectedId = defaultNode.id;
      setSelection(nodeEls, edgeEls, graph, selectedId);
      renderDetail(detail, graph, data, selectedId);
    }

    svg.addEventListener("click", () => {
      selectedId = null;
      nodeEls.forEach((el) => {
        el.classList.remove("is-selected", "is-dimmed");
      });
      edgeEls.forEach((el) => el.classList.remove("is-active"));
      detail.innerHTML =
        '<p class="placeholder">点击节点查看详情、相关关系与史料引用。</p>';
    });
  } catch (err) {
    detail.innerHTML = `<p class="error">加载失败：${escapeHtml(err.message)}。请通过静态服务器访问。</p>`;
  }
}

main();
