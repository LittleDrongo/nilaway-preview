// Version comparison for Go module versions: releases (v1.2.3) and pseudo-versions
// (v0.0.0-20261202182446-ebc0be1f5d12).

interface Parsed {
  numbers: [number, number, number];
  stamp: string;
}

function parse(version: string): Parsed | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-(\d{14})-[0-9a-f]+)?$/.exec(version.trim());
  if (!match) {
    return undefined;
  }
  return {
    numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
    stamp: match[4] ?? "",
  };
}

/** isNewer reports whether latest is a later version than current. */
export function isNewer(latest: string, current: string): boolean {
  if (!latest || !current || latest === current) {
    return false;
  }
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b) {
    // Unknown build info, e.g. a locally built binary reported as "(devel)".
    return false;
  }
  for (let i = 0; i < 3; i += 1) {
    if (a.numbers[i] !== b.numbers[i]) {
      return a.numbers[i] > b.numbers[i];
    }
  }
  // Same base version: a release beats a pseudo-version, otherwise the newer timestamp wins.
  if (a.stamp === "" && b.stamp !== "") {
    return true;
  }
  if (a.stamp !== "" && b.stamp === "") {
    return false;
  }
  return a.stamp > b.stamp;
}
