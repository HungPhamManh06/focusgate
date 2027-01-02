type Point = { x: number; y: number };

/** Place a task in a continuous left-to-right, then right-to-left route. */
export function routeGridPosition(index: number, columns: number) {
  const count = Math.max(1, Math.floor(columns));
  const row = Math.floor(index / count);
  const offset = index % count;
  return { row, column: row % 2 ? count - offset : offset + 1 };
}

/** Round each bend while keeping the original endpoints on their pins. */
export function routeCurve(points: Point[], radius = 24): string {
  if (!points.length) return "";
  let path = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]!, b = points[i]!, c = points[i + 1]!;
    const incoming = Math.hypot(b.x - a.x, b.y - a.y);
    const outgoing = Math.hypot(c.x - b.x, c.y - b.y);
    if (!incoming || !outgoing) continue;
    const r = Math.min(radius, incoming / 2, outgoing / 2);
    const start = { x: b.x + (a.x - b.x) * r / incoming, y: b.y + (a.y - b.y) * r / incoming };
    const end = { x: b.x + (c.x - b.x) * r / outgoing, y: b.y + (c.y - b.y) * r / outgoing };
    path += ` L ${start.x} ${start.y} Q ${b.x} ${b.y} ${end.x} ${end.y}`;
  }
  if (points.length > 1) {
    const last = points[points.length - 1]!;
    path += ` L ${last.x} ${last.y}`;
  }
  return path;
}
