import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const styles = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../styles.css"), "utf8");

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("focus ring", () => {
  const [light, dark] = [...styles.matchAll(/--tc-focus-ring:\s*([^;]+);/g)].map(m => m[1]!) as [string, string];

  it("is opaque and at least 4.5:1 on the page surfaces of both themes", () => {
    for (const surface of ["#ffffff", "#fffdf8", "#fff8f0", "#f5fbf9"]) expect(contrast(light, surface)).toBeGreaterThan(4.5);
    for (const surface of ["#0d1320", "#121a2a", "#1b243a", "#2a3552"]) expect(contrast(dark, surface)).toBeGreaterThan(4.5);
  });

  it("is not bypassed by a see-through teal, green or amber outline", () => {
    expect(styles.match(/outline(?:-color)?:[^;]*rgba\((?:26, 143, 168|61, 143, 85|232, 155, 32|94, 196, 220)[^;]*;/g)).toBeNull();
  });
});
