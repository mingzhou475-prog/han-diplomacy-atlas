import { loadKnowledgeBase } from "./data-loader.js";

const VIEW = { width: 820, height: 520, pad: 52 };
const BASE_VIEW = { x: 0, y: 0, w: VIEW.width, h: VIEW.height };
const MIN_VIEW_W = 200;
const VIEW_ZOOM_IN = 0.82;
const VIEW_ZOOM_OUT = 1.22;

const ROOT_ORDER = ["han-space", "xiyu-corridor", "beishan"];

/** 渲染层标签偏移（不改 places.json 坐标） */
const LABEL_PRESETS = {
  dunhuang: { dx: 0, dy: 26, anchor: "middle", leader: false },
  xuanquanzhi: { dx: -62, dy: -12, anchor: "end", leader: true },
  yumenguan: { dx: 62, dy: -16, anchor: "start", leader: true },
};

const ZOOM_LEVELS = [
  { level: 1, label: "1 · 概览" },
  { level: 2, label: "2 · 区域" },
  { level: 3, label: "3 · 城邦" },
  { level: 4, label: "4 · 驿道" },
];

const ZOOM_HINTS = {
  1: "空间框架：西域、西汉、北山等",
  2: "主要城邦与区域 actor：长安、敦煌、楼兰、龟兹、乌孙",
  3: "次级地点：赤谷城",
  4: "交通节点：悬泉置、玉门关",
};

const PLACE_TYPE_ZH = {
  region: "空间框架",
  site: "地点",
  route_node: "交通节点",
};

const CERTAINTY_ZH = {
  certain: "位置学界/考古共识较强",
  approximate: "大致区域可信，点位或范围仍有误差",
  disputed: "位置或范围存在显著学术分歧",
  unknown: "仅有方位等相对描述，不宜落精确点",
};

/** 北山无坐标：走廊北侧示意方位，非考证坐标 */
const BEISHAN_SCHEMATIC = { lng: 96.2, lat: 42.8 };

const ZONE_STYLE = {
  "han-space": "han",
  "xiyu-corridor": "xiyu",
  wusun: "wusun",
  beishan: "beishan",
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizePlace(place) {
  return {
    ...place,
    place_type: place.place_type || "site",
    parent_id: place.parent_id ?? null,
    zoom_level: place.zoom_level ?? 2,
    certainty:
      place.certainty ||
      (place.coords ? "approximate" : "unknown"),
  };
}

function buildPlaceIndex(places) {
  const byId = Object.fromEntries(places.map((p) => [p.id, p]));
  const childrenByParent = {};
  for (const p of places) {
    if (!p.parent_id) continue;
    if (!childrenByParent[p.parent_id]) childrenByParent[p.parent_id] = [];
    childrenByParent[p.parent_id].push(p);
  }
  return { byId, childrenByParent };
}

function collectDescendantCoords(placeId, index, acc = []) {
  const children = index.childrenByParent[placeId] || [];
  for (const child of children) {
    if (child.coords) acc.push(child.coords);
    collectDescendantCoords(child.id, index, acc);
  }
  return acc;
}

function computeBounds(places) {
  const coords = places.filter((p) => p.coords).map((p) => p.coords);
  if (!coords.length) {
    return { minLng: 82, maxLng: 109, minLat: 34, maxLat: 44 };
  }
  const lngs = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  const padLng = 4;
  const padLat = 2;
  return {
    minLng: Math.min(...lngs) - padLng,
    maxLng: Math.max(...lngs) + padLng,
    minLat: Math.min(...lats) - padLat,
    maxLat: Math.max(...lats) + padLat,
  };
}

function project(lng, lat, bounds) {
  const { width, height, pad } = VIEW;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const x =
    pad + ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * innerW;
  const y =
    pad +
    innerH -
    ((lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) * innerH;
  return { x, y };
}

function placePosition(place, index, bounds) {
  if (place.coords) {
    return project(place.coords[0], place.coords[1], bounds);
  }
  if (place.id === "beishan") {
    return project(BEISHAN_SCHEMATIC.lng, BEISHAN_SCHEMATIC.lat, bounds);
  }
  const childCoords = collectDescendantCoords(place.id, index);
  if (childCoords.length) {
    const lng =
      childCoords.reduce((s, c) => s + c[0], 0) / childCoords.length;
    const lat =
      childCoords.reduce((s, c) => s + c[1], 0) / childCoords.length;
    return project(lng, lat, bounds);
  }
  return null;
}

function zoneEnvelope(place, index, bounds) {
  const childCoords = collectDescendantCoords(place.id, index);
  const allCoords = place.coords ? [place.coords, ...childCoords] : childCoords;
  if (!allCoords.length && place.id === "beishan") {
    const c = project(BEISHAN_SCHEMATIC.lng, BEISHAN_SCHEMATIC.lat, bounds);
    return { cx: c.x, cy: c.y, rx: 72, ry: 36, weak: true };
  }
  if (!allCoords.length) return null;

  const pts = allCoords.map(([lng, lat]) => project(lng, lat, bounds));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const spreadX = Math.max(...xs) - Math.min(...xs);
  const spreadY = Math.max(...ys) - Math.min(...ys);
  const rx = Math.max(spreadX * 0.55 + 36, 48);
  const ry = Math.max(spreadY * 0.55 + 28, 36);
  return { cx, cy, rx, ry, weak: false };
}

function certaintyOpacity(certainty) {
  switch (certainty) {
    case "certain":
      return 0.14;
    case "approximate":
      return 0.11;
    case "disputed":
      return 0.07;
    case "unknown":
    default:
      return 0.04;
  }
}

function isVisible(place, zoom) {
  return place.zoom_level <= zoom;
}

function collectDescendantIds(placeId, index) {
  const ids = [placeId];
  const walk = (pid) => {
    for (const child of index.childrenByParent[pid] || []) {
      ids.push(child.id);
      walk(child.id);
    }
  };
  walk(placeId);
  return ids;
}

function sortTreeChildren(children) {
  const typeOrder = { region: 0, site: 1, route_node: 2 };
  return [...children].sort((a, b) => {
    const d =
      (typeOrder[a.place_type] ?? 1) - (typeOrder[b.place_type] ?? 1);
    if (d !== 0) return d;
    return a.name_zh.localeCompare(b.name_zh, "zh");
  });
}

function buildTreeRoots(places) {
  const roots = places.filter((p) => !p.parent_id);
  return roots.sort((a, b) => {
    const ia = ROOT_ORDER.indexOf(a.id);
    const ib = ROOT_ORDER.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name_zh.localeCompare(b.name_zh, "zh");
  });
}

function placeHighlightClass(id, selectedId, highlightIds) {
  const parts = [];
  if (id === selectedId) parts.push("map-node--selected");
  if (highlightIds.has(id)) parts.push("map-place--highlight");
  if (highlightIds.size > 0 && !highlightIds.has(id)) {
    parts.push("map-place--dim");
  }
  return parts.join(" ");
}

function getLabelLayout(place, pos) {
  const preset = LABEL_PRESETS[place.id];
  if (preset) {
    return {
      x: pos.x + preset.dx,
      y: pos.y + preset.dy,
      anchor: preset.anchor,
      leader: preset.leader,
    };
  }
  const isRoute = place.place_type === "route_node";
  return {
    x: pos.x,
    y: pos.y + (isRoute ? 20 : 16),
    anchor: "middle",
    leader: false,
  };
}

function renderNodeLabel(place, pos, layout) {
  const leader = layout.leader
    ? `<line class="map-label-leader" x1="${pos.x}" y1="${pos.y}" x2="${layout.x}" y2="${layout.y - 5}" />`
    : "";
  return `${leader}<text class="map-node-label" x="${layout.x}" y="${layout.y}" text-anchor="${layout.anchor}">${escapeHtml(place.name_zh)}</text>`;
}

function applyViewBox(svgEl, view) {
  svgEl.setAttribute(
    "viewBox",
    `${view.x} ${view.y} ${view.w} ${view.h}`
  );
}

function zoomView(view, factor) {
  const cx = view.x + view.w / 2;
  const cy = view.y + view.h / 2;
  let nw = view.w * factor;
  nw = Math.max(MIN_VIEW_W, Math.min(BASE_VIEW.w, nw));
  const nh = nw * (BASE_VIEW.h / BASE_VIEW.w);
  let nx = cx - nw / 2;
  let ny = cy - nh / 2;
  const maxPan = 120;
  nx = Math.min(maxPan, Math.max(BASE_VIEW.x - maxPan, nx));
  ny = Math.min(maxPan, Math.max(BASE_VIEW.y - maxPan, ny));
  return { x: nx, y: ny, w: nw, h: nh };
}

function renderTreeNode(place, index, treeFocusId) {
  const children = sortTreeChildren(
    index.childrenByParent[place.id] || []
  );
  const typeNote = PLACE_TYPE_ZH[place.place_type] || "";
  const isRegion = place.place_type === "region";
  const current = place.id === treeFocusId ? ' aria-current="true"' : "";

  const childHtml = children.length
    ? `<ul class="map-tree-list">${children
        .map((c) => renderTreeNode(c, index, treeFocusId))
        .join("")}</ul>`
    : "";

  return `
    <li class="map-tree-item">
      <button
        type="button"
        class="map-tree-btn${isRegion ? " map-tree-btn--region" : ""}"
        data-tree-place-id="${escapeHtml(place.id)}"
        ${current}
      >
        ${escapeHtml(place.name_zh)}
        <span class="map-tree-type">${escapeHtml(typeNote)}</span>
      </button>
      ${childHtml}
    </li>
  `;
}

function renderTree(places, index, treeFocusId) {
  const roots = buildTreeRoots(places);
  return `<ul class="map-tree-list" role="tree">${roots
    .map((r) => renderTreeNode(r, index, treeFocusId))
    .join("")}</ul>`;
}

function renderSources(sources, sourceIds) {
  const list = sourceIds
    .map((id) => sources.find((s) => s.id === id))
    .filter(Boolean);

  if (!list.length) {
    return `<p class="map-empty-note">暂无关联史料条目。</p>`;
  }

  return `<ul class="map-source-list">${list
    .map(
      (s) => `
      <li>
        <cite>${escapeHtml(s.title)}</cite>
        <span class="map-source-type">${s.type === "primary" ? "原始史料" : "研究文献"}</span>
        <div class="meta">${escapeHtml(s.citation)}</div>
        ${s.note ? `<div class="meta">${escapeHtml(s.note)}</div>` : ""}
      </li>
    `
    )
    .join("")}</ul>`;
}

function renderPlaceDetail(place, data, index) {
  const parent = place.parent_id
    ? index.byId[place.parent_id]
    : null;
  const typeLabel = PLACE_TYPE_ZH[place.place_type] || place.place_type;
  const certaintyNote = CERTAINTY_ZH[place.certainty] || place.certainty;

  return `
    <div class="map-detail-header">
      <span class="map-type-badge">${escapeHtml(typeLabel)}</span>
      <h2>${escapeHtml(place.name_zh)}</h2>
      ${
        place.name_en
          ? `<p class="meta">${escapeHtml(place.name_en)}</p>`
          : ""
      }
    </div>
    <p class="map-detail-summary">${escapeHtml(place.summary)}</p>

    <section class="map-detail-section" aria-labelledby="map-detail-certainty">
      <h3 id="map-detail-certainty">位置确定性</h3>
      <p class="map-certainty">${escapeHtml(certaintyNote)}</p>
    </section>

    ${
      place.modern_note
        ? `
    <section class="map-detail-section" aria-labelledby="map-detail-modern">
      <h3 id="map-detail-modern">今地对照 / 说明</h3>
      <p>${escapeHtml(place.modern_note)}</p>
    </section>`
        : ""
    }

    ${
      parent
        ? `
    <section class="map-detail-section" aria-labelledby="map-detail-parent">
      <h3 id="map-detail-parent">叙事从属（非行政归属）</h3>
      <p>${escapeHtml(parent.name_zh)}</p>
    </section>`
        : ""
    }

    <section class="map-detail-section" aria-labelledby="map-detail-sources">
      <h3 id="map-detail-sources">史料</h3>
      ${renderSources(data.sources, place.source_ids || [])}
    </section>
  `;
}

function renderDefaultDetail() {
  return `
    <p class="map-detail-summary">
      本地图表达<strong>汉代外交空间网络</strong>，节点与示意影响范围来自
      <code>places.json</code>。左侧层级树与显示层级控制可见范围；地图缩放按钮可放大视图；点击地点查看详情。
    </p>
    <p class="map-empty-note">
      半透明区域为分析示意，非精确疆域或现代国界。
    </p>
  `;
}

function renderSpatialFrame(bounds) {
  const changan = project(108.94, 34.26, bounds);
  const dunhuang = project(94.66, 40.14, bounds);
  const loulan = project(89.0, 40.5, bounds);
  const qiuci = project(82.9, 41.7, bounds);

  const corridor = `
    M ${changan.x} ${changan.y}
    Q ${(changan.x + dunhuang.x) / 2} ${(changan.y + dunhuang.y) / 2 - 20}
      ${dunhuang.x} ${dunhuang.y}
    T ${loulan.x} ${loulan.y}
    T ${qiuci.x} ${qiuci.y}
  `;

  return `
    <g class="map-layer map-layer--frame" aria-hidden="true">
      <path d="${corridor}" />
      <text class="map-frame-note" x="${VIEW.width - 16}" y="${VIEW.height - 12}">
        河西—西域走廊示意（非精确路线）
      </text>
    </g>
  `;
}

function renderZone(place, index, bounds, zoom, selectedId, highlightIds) {
  if (place.place_type !== "region" || !isVisible(place, zoom)) return "";

  const env = zoneEnvelope(place, index, bounds);
  if (!env) return "";

  const pos = placePosition(place, index, bounds);
  const labelX = pos?.x ?? env.cx;
  const labelY = pos?.y ?? env.cy;
  const opacity = certaintyOpacity(place.certainty);
  const weak = env.weak || place.certainty === "unknown";
  const styleKey = ZONE_STYLE[place.id] || "";
  const zoneClass = styleKey
    ? `map-zone map-zone--${styleKey}`
    : "map-zone";

  const selected = place.id === selectedId;
  const hl = placeHighlightClass(place.id, selectedId, highlightIds);

  return `
    <g
      class="${zoneClass} ${hl}"
      data-place-id="${escapeHtml(place.id)}"
      role="button"
      tabindex="0"
      aria-pressed="${selected ? "true" : "false"}"
      aria-label="${escapeHtml(place.name_zh)}"
      style="cursor:pointer"
    >
      <ellipse class="map-zone-fill" cx="${env.cx}" cy="${env.cy}" rx="${env.rx}" ry="${env.ry}" opacity="${opacity}" filter="url(#map-zone-blur)" pointer-events="all" />
      <text class="map-zone-label${weak ? " map-zone-label--weak" : ""}" x="${labelX}" y="${labelY - env.ry - 6}">
        ${escapeHtml(place.name_zh)}
      </text>
    </g>
  `;
}

function renderNode(place, index, bounds, zoom, selectedId, highlightIds) {
  const pointTypes = ["site", "route_node"];
  if (!pointTypes.includes(place.place_type)) return "";
  if (!isVisible(place, zoom)) return "";

  const pos = placePosition(place, index, bounds);
  if (!pos) return "";

  const selected = place.id === selectedId;
  const isRoute = place.place_type === "route_node";
  const hl = placeHighlightClass(place.id, selectedId, highlightIds);
  const shape = isRoute
    ? `<rect class="map-node-shape map-node-shape--route" x="${pos.x - 4}" y="${pos.y - 4}" width="8" height="8" transform="rotate(45 ${pos.x} ${pos.y})" />`
    : `<circle class="map-node-shape map-node-shape--site" cx="${pos.x}" cy="${pos.y}" r="5" />`;

  const layout = getLabelLayout(place, pos);

  return `
    <g
      class="map-node map-node--${place.place_type} ${hl}"
      data-place-id="${escapeHtml(place.id)}"
      role="button"
      tabindex="0"
      aria-pressed="${selected ? "true" : "false"}"
      aria-label="${escapeHtml(place.name_zh)}"
    >
      ${shape}
      ${renderNodeLabel(place, pos, layout)}
    </g>
  `;
}

function renderMapSvg(places, index, bounds, zoom, selectedId, highlightIds) {
  const regions = places.filter((p) => p.place_type === "region");
  const nodes = places.filter((p) =>
    ["site", "route_node"].includes(p.place_type)
  );

  const zones = regions
    .map((p) => renderZone(p, index, bounds, zoom, selectedId, highlightIds))
    .join("");
  const nodeEls = nodes
    .map((p) => renderNode(p, index, bounds, zoom, selectedId, highlightIds))
    .join("");

  return `
    <defs>
      <filter id="map-zone-blur" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur in="SourceGraphic" stdDeviation="6" />
      </filter>
      <radialGradient id="map-zone-gradient" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#7c2d12" stop-opacity="0.35" />
        <stop offset="70%" stop-color="#a8a29e" stop-opacity="0.12" />
        <stop offset="100%" stop-color="#d6d3d1" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="map-zone-gradient-han" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#57534e" stop-opacity="0.2" />
        <stop offset="100%" stop-color="#d6d3d1" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="map-zone-gradient-xiyu" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#7c2d12" stop-opacity="0.28" />
        <stop offset="100%" stop-color="#d6d3d1" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="map-zone-gradient-wusun" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#78716c" stop-opacity="0.22" />
        <stop offset="100%" stop-color="#d6d3d1" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="map-zone-gradient-beishan" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#a8a29e" stop-opacity="0.15" />
        <stop offset="100%" stop-color="#d6d3d1" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${renderSpatialFrame(bounds)}
    <g class="map-layer map-layer--zones">${zones}</g>
    <g class="map-layer map-layer--nodes">${nodeEls}</g>
  `;
}

function renderZoomButtons(currentZoom) {
  return ZOOM_LEVELS.map(
    ({ level, label }) => `
    <button
      type="button"
      class="map-zoom-btn"
      data-zoom="${level}"
      aria-pressed="${level === currentZoom ? "true" : "false"}"
    >${escapeHtml(label)}</button>
  `
  ).join("");
}

function initMap(data) {
  const places = data.places.map(normalizePlace);
  const index = buildPlaceIndex(places);
  const bounds = computeBounds(places);

  const svgEl = document.getElementById("map-svg");
  const detailEl = document.getElementById("map-detail");
  const treeEl = document.getElementById("map-tree");
  const zoomButtonsEl = document.getElementById("map-zoom-buttons");
  const zoomHintEl = document.getElementById("map-zoom-hint");
  const zoomInBtn = document.getElementById("map-view-zoom-in");
  const zoomOutBtn = document.getElementById("map-view-zoom-out");
  const zoomResetBtn = document.getElementById("map-view-reset");

  const treeHeading = treeEl.querySelector(".map-tree-heading").outerHTML;
  const treeNote = treeEl.querySelector(".map-tree-note").outerHTML;

  let zoom = 2;
  let selectedId = null;
  let treeFocusId = null;
  let highlightIds = new Set();
  let viewState = { ...BASE_VIEW };

  function setTreeFocus(placeId) {
    treeFocusId = placeId;
    highlightIds = new Set(collectDescendantIds(placeId, index));
  }

  function clearTreeFocus() {
    treeFocusId = null;
    highlightIds = new Set();
  }

  function refresh() {
    applyViewBox(svgEl, viewState);
    svgEl.innerHTML = renderMapSvg(
      places,
      index,
      bounds,
      zoom,
      selectedId,
      highlightIds
    );
    zoomButtonsEl.innerHTML = renderZoomButtons(zoom);
    zoomHintEl.textContent = ZOOM_HINTS[zoom] || "";

    treeEl.innerHTML =
      treeHeading +
      treeNote +
      renderTree(places, index, treeFocusId);

    if (selectedId) {
      const place = index.byId[selectedId];
      detailEl.innerHTML = place
        ? renderPlaceDetail(place, data, index)
        : renderDefaultDetail();
    } else {
      detailEl.innerHTML = renderDefaultDetail();
    }
  }

  zoomButtonsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-zoom]");
    if (!btn) return;
    zoom = Number(btn.dataset.zoom);
    refresh();
  });

  zoomInBtn.addEventListener("click", () => {
    viewState = zoomView(viewState, VIEW_ZOOM_IN);
    refresh();
  });

  zoomOutBtn.addEventListener("click", () => {
    viewState = zoomView(viewState, VIEW_ZOOM_OUT);
    refresh();
  });

  zoomResetBtn.addEventListener("click", () => {
    viewState = { ...BASE_VIEW };
    refresh();
  });

  treeEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tree-place-id]");
    if (!btn) return;
    const id = btn.dataset.treePlaceId;
    setTreeFocus(id);
    selectedId = id;
    refresh();
  });

  svgEl.addEventListener("click", (e) => {
    const node = e.target.closest("[data-place-id]");
    if (!node) return;
    selectedId = node.dataset.placeId;
    setTreeFocus(selectedId);
    refresh();
  });

  svgEl.addEventListener("keydown", (e) => {
    const node = e.target.closest("[data-place-id][role='button']");
    if (!node) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectedId = node.dataset.placeId;
      setTreeFocus(selectedId);
      refresh();
    }
    if (e.key === "Escape") {
      selectedId = null;
      clearTreeFocus();
      refresh();
      detailEl.focus();
    }
  });

  detailEl.innerHTML = renderDefaultDetail();
  refresh();
}

async function main() {
  const svgEl = document.getElementById("map-svg");
  const detailEl = document.getElementById("map-detail");

  try {
    const data = await loadKnowledgeBase();
    initMap(data);
  } catch (err) {
    const msg = escapeHtml(err.message);
    svgEl.innerHTML = "";
    detailEl.innerHTML = `<p class="error">数据加载失败：${msg}。请通过本地静态服务器访问（见 README）。</p>`;
  }
}

main();
