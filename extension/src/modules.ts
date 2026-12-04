import { existsSync } from "node:fs";
import * as path from "node:path";

/** findGoMod walks up from dir to the filesystem root and returns the module root. */
export function findGoMod(start: string): string | undefined {
  let current = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(current, "go.mod"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

/** isInside reports whether file lives under root. */
export function isInside(root: string, file: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(file));
  return relative.length === 0 || (!relative.startsWith("..") && !path.isAbsolute(relative));
}
