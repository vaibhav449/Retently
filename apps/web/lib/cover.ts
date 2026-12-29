const COVERS = ["#f59e0b", "#6366f1", "#14b8a6", "#ec4899", "#8b5cf6", "#0ea5e9"];

/** A stable notebook-cover colour for a note, from its id (packages/docs/ui-design.md, Notes). */
export function coverHue(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return COVERS[hash % COVERS.length] ?? "#f59e0b";
}
