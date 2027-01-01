export type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };

export function isDrag(dx: number, dy: number) {
  return Math.hypot(dx, dy) > 6;
}

// Search the edges of obstructions as well as the requested point. This
// also finds narrow gaps between controls without scanning every pixel.
export function placeBot(point: Point, area: Box, width: number, height: number, obstacles: Box[]): Point | null {
  const maxX = area.right - width, maxY = area.bottom - height;
  if (maxX < area.left || maxY < area.top) return null;
  const x = Math.min(maxX, Math.max(area.left, point.x));
  const y = Math.min(maxY, Math.max(area.top, point.y));
  const blocked = obstacles.map(b => ({
    left: b.left - width - 4, top: b.top - height - 4,
    right: b.right + 4, bottom: b.bottom + 4,
  }));
  const xs = new Set([x, area.left, maxX]);
  const ys = new Set([y, area.top, maxY]);
  for (const b of blocked) {
    xs.add(b.left); xs.add(b.right);
    ys.add(b.top); ys.add(b.bottom);
  }
  let best = null;
  let distance = Infinity;
  for (const a of xs) for (const b of ys) {
    if (a < area.left || a > maxX || b < area.top || b > maxY) continue;
    const d = (a - x) ** 2 + (b - y) ** 2;
    if (d >= distance || blocked.some(r => a > r.left && a < r.right && b > r.top && b < r.bottom)) continue;
    if (!d) return { x, y };
    best = { x: a, y: b };
    distance = d;
  }
  return best;
}
