import { loadKnowledgeBase } from "./data-loader.js";

/**
 * 从 date 字符串提取排序用年份（公元前为负数）。
 * 无法解析时返回 null，由调用方置后。
 */
function parseEventYear(dateStr) {
  if (!dateStr) return null;

  const range = dateStr.match(/前(\d+)\s*[—\-–]\s*前(\d+)/);
  if (range) return -Number(range[1]);

  const single = dateStr.match(/前(\d+)/);
  if (single) return -Number(single[1]);

  if (/2世纪|二世纪/.test(dateStr)) return -150;
  if (/1世纪|一世纪/.test(dateStr)) return -50;

  return null;
}

function eraLabel(year) {
  if (year == null) return "年代待考";
  const abs = Math.abs(year);
  const century = Math.ceil(abs / 100);
  return `公元前${century}世纪`;
}

function groupEventsByEra(events) {
  const sorted = [...events].sort((a, b) => {
    const ya = parseEventYear(a.date);
    const yb = parseEventYear(b.date);
    if (ya == null && yb == null) return a.title_zh.localeCompare(b.title_zh, "zh");
    if (ya == null) return 1;
    if (yb == null) return -1;
    return ya - yb;
  });

  const groups = [];
  const eraMap = new Map();

  for (const event of sorted) {
    const year = parseEventYear(event.date);
    const label = eraLabel(year);
    if (!eraMap.has(label)) {
      const group = { label, events: [] };
      eraMap.set(label, group);
      groups.push(group);
    }
    eraMap.get(label).events.push(event);
  }

  return groups;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderEventButton(event, selectedId) {
  const pressed = event.id === selectedId ? "true" : "false";
  return `
    <button
      type="button"
      class="timeline-event-btn"
      data-event-id="${escapeHtml(event.id)}"
      aria-pressed="${pressed}"
    >
      <span class="timeline-event-date">${escapeHtml(event.date)}</span>
      <span class="timeline-event-title">${escapeHtml(event.title_zh)}</span>
    </button>
  `;
}

function renderTimelineTrack(groups, selectedId) {
  const columns = groups
    .map(
      (g) => `
      <div class="timeline-era" role="listitem">
        <p class="timeline-era-label">${escapeHtml(g.label)}</p>
        <div class="timeline-events-col">
          ${g.events.map((e) => renderEventButton(e, selectedId)).join("")}
        </div>
      </div>
    `
    )
    .join("");

  return `
    <div class="timeline-scroll-wrap">
      <div
        class="timeline-scroll"
        id="timeline-scroll"
        tabindex="0"
        role="region"
        aria-label="历史事件时间轴，可横向滚动"
      >
        <div class="timeline-track" role="list">
          <div class="timeline-axis" aria-hidden="true"></div>
          ${columns}
        </div>
      </div>
    </div>
  `;
}

function renderRefList(items, emptyNote) {
  if (!items.length) {
    return `<p class="timeline-empty-note">${escapeHtml(emptyNote)}</p>`;
  }

  return `<ul class="timeline-ref-list">${items
    .map(
      (item) => `
      <li>
        <span class="ref-name">${escapeHtml(item.title)}</span>
        ${item.meta ? `<span class="ref-meta">${escapeHtml(item.meta)}</span>` : ""}
      </li>
    `
    )
    .join("")}</ul>`;
}

function renderSources(sources, sourceIds) {
  const list = sourceIds
    .map((id) => sources.find((s) => s.id === id))
    .filter(Boolean);

  if (!list.length) {
    return `<p class="timeline-empty-note">暂无关联史料条目。</p>`;
  }

  return `<ul class="timeline-source-list">${list
    .map(
      (s) => `
      <li>
        <cite>${escapeHtml(s.title)}</cite>
        <span class="timeline-source-type">${s.type === "primary" ? "原始史料" : "研究文献"}</span>
        <div class="ref-meta">${escapeHtml(s.citation)}</div>
        ${s.note ? `<div class="ref-meta">${escapeHtml(s.note)}</div>` : ""}
      </li>
    `
    )
    .join("")}</ul>`;
}

function renderEventDetail(event, data) {
  const { index, sources } = data;

  const persons = (event.person_ids || [])
    .map((id) => index.byId.person[id])
    .filter(Boolean)
    .map((p) => ({
      title: p.name_en ? `${p.name_zh}（${p.name_en}）` : p.name_zh,
      meta: p.period,
    }));

  const places = (event.place_ids || [])
    .map((id) => index.byId.place[id])
    .filter(Boolean)
    .map((p) => ({
      title: p.name_en ? `${p.name_zh}（${p.name_en}）` : p.name_zh,
      meta: p.modern_note || p.summary,
    }));

  return `
    <div class="timeline-detail-header">
      <h2>${escapeHtml(event.title_zh)}</h2>
      <p class="meta">${escapeHtml(event.date)}</p>
    </div>
    <p class="timeline-detail-summary">${escapeHtml(event.summary)}</p>

    <section class="timeline-detail-section" aria-labelledby="detail-persons">
      <h3 id="detail-persons">关联人物</h3>
      ${renderRefList(persons, "本条未标注具体人物。")}
    </section>

    <section class="timeline-detail-section" aria-labelledby="detail-places">
      <h3 id="detail-places">关联地点</h3>
      ${renderRefList(places, "本条未标注具体地点。")}
    </section>

    <section class="timeline-detail-section" aria-labelledby="detail-sources">
      <h3 id="detail-sources">史料</h3>
      ${renderSources(sources, event.source_ids || [])}
    </section>
  `;
}

function bindTimelineEvents(data, state) {
  const canvasEl = document.getElementById("timeline-canvas");
  const detailEl = document.getElementById("timeline-detail");

  canvasEl.addEventListener("click", (e) => {
    const btn = e.target.closest(".timeline-event-btn");
    if (!btn) return;

    const id = btn.dataset.eventId;
    selectEvent(id, data, state, { focusButton: btn });
  });

  canvasEl.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;

    const buttons = [...canvasEl.querySelectorAll(".timeline-event-btn")];
    const current = document.activeElement;
    const idx = buttons.indexOf(current);
    if (idx === -1) return;

    e.preventDefault();
    const next =
      e.key === "ArrowRight"
        ? buttons[Math.min(idx + 1, buttons.length - 1)]
        : buttons[Math.max(idx - 1, 0)];
    next.focus();
    selectEvent(next.dataset.eventId, data, state, { focusButton: next });
  });
}

function selectEvent(id, data, state, { focusButton = null } = {}) {
  const event = data.index.byId.event[id];
  if (!event) return;

  state.selectedId = id;

  const detailEl = document.getElementById("timeline-detail");
  detailEl.innerHTML = renderEventDetail(event, data);

  document.querySelectorAll(".timeline-event-btn").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.eventId === id ? "true" : "false");
  });

  if (focusButton) {
    focusButton.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }
}

async function main() {
  const canvasEl = document.getElementById("timeline-canvas");
  const detailEl = document.getElementById("timeline-detail");
  const state = { selectedId: null };

  try {
    const data = await loadKnowledgeBase();
    const groups = groupEventsByEra(data.events);

    if (!data.events.length) {
      canvasEl.innerHTML = `<p class="placeholder">暂无事件数据。</p>`;
      return;
    }

    const firstId = groups[0]?.events[0]?.id ?? null;
    state.selectedId = firstId;

    canvasEl.innerHTML = renderTimelineTrack(groups, firstId);

    if (firstId) {
      detailEl.innerHTML = renderEventDetail(data.index.byId.event[firstId], data);
    }

    bindTimelineEvents(data, state);
  } catch (err) {
    canvasEl.innerHTML = `<p class="error">数据加载失败：${escapeHtml(err.message)}</p>`;
    detailEl.innerHTML = `<p class="placeholder">—</p>`;
  }
}

main();
