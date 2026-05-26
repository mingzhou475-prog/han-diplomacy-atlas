import {
  loadKnowledgeBase,
  resolveNode,
  labelForNode,
} from "./data-loader.js";

const FOCUS_PERSON_ID = "feng-liao";

const MODULES = [
  {
    name: "历史地图系统",
    status: "可用",
    available: true,
    href: "map.html",
  },
  {
    name: "人物关系图谱",
    status: "可用",
    available: true,
    href: "graph.html",
  },
  {
    name: "时间线系统",
    status: "可用",
    available: true,
    href: "timeline.html",
  },
  { name: "史料卡片系统", status: "数据已起步", available: false },
  { name: "地点知识系统", status: "数据已起步", available: false },
  { name: "事件关联系统", status: "数据已起步", available: false },
  { name: "AI 辅助检索", status: "规划中", available: false },
];

function renderModuleList(modules) {
  return modules
    .map((m) => {
      const status = `<span class="module-status">${escapeHtml(m.status)}</span>`;
      const label = `<span class="module-name">${escapeHtml(m.name)}</span>`;

      if (m.available && m.href) {
        return `<li class="module-entry module-entry--active">
          <a href="${escapeHtml(m.href)}">${label}${status}</a>
        </li>`;
      }

      return `<li class="module-entry module-entry--inactive" aria-disabled="true">
        ${label}${status}
      </li>`;
    })
    .join("");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderPersonCard(person, { focus = false } = {}) {
  const cls = focus ? "entry-card entry-card--focus" : "entry-card";
  return `
    <article class="${cls}">
      <h3>${escapeHtml(person.name_zh)}${person.name_en ? ` <span class="meta">(${escapeHtml(person.name_en)})</span>` : ""}</h3>
      <p class="meta">${escapeHtml(person.period)}</p>
      <p>${escapeHtml(person.summary)}</p>
    </article>
  `;
}

function renderRelations(relations, index) {
  const related = relations.filter(
    (r) =>
      r.from.id === FOCUS_PERSON_ID ||
      r.to.id === FOCUS_PERSON_ID
  );

  if (!related.length) return "";

  const items = related
    .map((r) => {
      const other =
        r.from.id === FOCUS_PERSON_ID ? r.to : r.from;
      const node = resolveNode(index, other);
      const label = labelForNode(node, other.kind);
      const relLabel = r.label_zh || r.type;
      return `<li>${escapeHtml(relLabel)} → ${escapeHtml(label)}（${escapeHtml(other.kind)}）</li>`;
    })
    .join("");

  return `
    <div class="relations">
      <strong>关联（示意）</strong>
      <ul>${items}</ul>
    </div>
  `;
}

function renderSources(sources, sourceIds) {
  const list = sourceIds
    .map((id) => sources.find((s) => s.id === id))
    .filter(Boolean);

  if (!list.length) return "";

  return list
    .map(
      (s) =>
        `<li><cite>${escapeHtml(s.title)}</cite> · ${escapeHtml(s.citation)}</li>`
    )
    .join("");
}

async function main() {
  const focusEl = document.getElementById("focus-entry");
  const networkEl = document.getElementById("network-preview");
  const sourcesEl = document.getElementById("source-list");
  const modulesEl = document.getElementById("module-list");

  modulesEl.innerHTML = renderModuleList(MODULES);

  try {
    const data = await loadKnowledgeBase();
    const focus = data.index.byId.person[FOCUS_PERSON_ID];

    if (!focus) throw new Error("未找到入口人物数据");

    focusEl.innerHTML =
      renderPersonCard(focus, { focus: true }) +
      renderRelations(data.relations, data.index);

    const others = data.persons.filter((p) => p.id !== FOCUS_PERSON_ID);
    networkEl.innerHTML = others.map((p) => renderPersonCard(p)).join("");

    const cited = new Set(focus.source_ids || []);
    data.persons.forEach((p) =>
      (p.source_ids || []).forEach((id) => cited.add(id))
    );

    sourcesEl.innerHTML = `<ul>${renderSources(data.sources, [...cited])}</ul>`;
  } catch (err) {
    const msg = escapeHtml(err.message);
    focusEl.innerHTML = `<p class="error">数据加载失败：${msg}。请通过本地静态服务器访问（见 README）。</p>`;
  }
}

main();
