/**
 * 轻量力导向布局（纯计算，无依赖）
 */

const KIND_ANCHOR = {
  person: { x: 0.32, y: 0.48 },
  place: { x: 0.68, y: 0.42 },
  event: { x: 0.5, y: 0.78 },
};

/**
 * @param {Array<{ id: string, kind: string, r: number }>} nodes
 * @param {Array<{ source: string, target: string }>} edges
 * @param {{ width: number, height: number, iterations?: number }} options
 */
export function computeLayout(nodes, edges, options) {
  const { width, height, iterations = 120 } = options;
  const padding = 56;
  const positions = new Map();

  nodes.forEach((node, i) => {
    const anchor = KIND_ANCHOR[node.kind] || { x: 0.5, y: 0.5 };
    const angle = (i / Math.max(nodes.length, 1)) * Math.PI * 2;
    const jitter = 24;
    positions.set(node.id, {
      x: anchor.x * width + Math.cos(angle) * jitter,
      y: anchor.y * height + Math.sin(angle) * jitter,
      vx: 0,
      vy: 0,
    });
  });

  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  for (let tick = 0; tick < iterations; tick++) {
    const alpha = 1 - tick / iterations;

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = positions.get(nodes[i].id);
        const b = positions.get(nodes[j].id);
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy) || 1;
        const minDist = nodes[i].r + nodes[j].r + 36;
        const force = ((minDist * minDist) / dist) * 0.55 * alpha;
        dx = (dx / dist) * force;
        dy = (dy / dist) * force;
        a.vx -= dx;
        a.vy -= dy;
        b.vx += dx;
        b.vy += dy;
      }
    }

    for (const edge of edges) {
      const a = positions.get(edge.source);
      const b = positions.get(edge.target);
      if (!a || !b) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy) || 1;
      const ideal = (nodeById.get(edge.source)?.r || 20) +
        (nodeById.get(edge.target)?.r || 20) +
        72;
      const force = (dist - ideal) * 0.04 * alpha;
      dx = (dx / dist) * force;
      dy = (dy / dist) * force;
      a.vx += dx;
      a.vy += dy;
      b.vx -= dx;
      b.vy -= dy;
    }

    const cx = width / 2;
    const cy = height / 2;

    for (const node of nodes) {
      const p = positions.get(node.id);
      const anchor = KIND_ANCHOR[node.kind] || { x: 0.5, y: 0.5 };
      const tx = anchor.x * width;
      const ty = anchor.y * height;
      p.vx += (tx - p.x) * 0.012 * alpha;
      p.vy += (ty - p.y) * 0.012 * alpha;
      p.vx += (cx - p.x) * 0.002 * alpha;
      p.vy += (cy - p.y) * 0.002 * alpha;

      p.x += p.vx * 0.18;
      p.y += p.vy * 0.18;
      p.vx *= 0.55;
      p.vy *= 0.55;

      p.x = clamp(p.x, padding + node.r, width - padding - node.r);
      p.y = clamp(p.y, padding + node.r, height - padding - node.r);
    }
  }

  return positions;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
