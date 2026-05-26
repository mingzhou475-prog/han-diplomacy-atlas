/**
 * 加载并索引知识图谱 JSON 数据
 */
export async function loadKnowledgeBase(basePath = "data") {
  const files = [
    "persons",
    "places",
    "events",
    "relations",
    "sources",
  ];

  const entries = await Promise.all(
    files.map(async (name) => {
      const res = await fetch(`${basePath}/${name}.json`);
      if (!res.ok) throw new Error(`无法加载 ${name}.json`);
      return [name, await res.json()];
    })
  );

  const data = Object.fromEntries(entries);
  data.index = buildIndex(data);
  return data;
}

function buildIndex(data) {
  const byId = {
    person: Object.fromEntries(data.persons.map((p) => [p.id, p])),
    place: Object.fromEntries(data.places.map((p) => [p.id, p])),
    event: Object.fromEntries(data.events.map((e) => [e.id, e])),
    source: Object.fromEntries(data.sources.map((s) => [s.id, s])),
  };

  return { byId };
}

export function resolveNode(index, ref) {
  if (!ref?.kind || !ref?.id) return null;
  return index.byId[ref.kind]?.[ref.id] ?? null;
}

export function labelForNode(node, kind) {
  if (!node) return "（未知）";
  if (kind === "person") return node.name_zh;
  if (kind === "place") return node.name_zh;
  if (kind === "event") return node.title_zh;
  return node.id;
}
