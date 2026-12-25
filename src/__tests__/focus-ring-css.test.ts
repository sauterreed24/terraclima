import { readFileSync, readdirSync } from "node:fs";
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

const LIGHT_SURFACES = ["#ffffff", "#fffdf8", "#fff8f0", "#f5fbf9"];
const DARK_SURFACES = ["#0d1320", "#121a2a", "#1b243a"];

describe("chart label colors", () => {
  it.each(["--color-stone-readable", "--color-glacier-700", "--color-sage-700", "--tc-warm-text", "--tc-precip-dry"])(
    "%s reads at 4.5:1 on the surfaces of both themes", token => {
      const values = [...styles.matchAll(new RegExp(`${token}:\\s*(#[0-9a-f]{6});`, "g"))].map(m => m[1]!);
      expect(values).toHaveLength(2);
      const [light, dark] = values as [string, string];
      for (const surface of LIGHT_SURFACES) expect(contrast(light, surface), surface).toBeGreaterThan(4.5);
      for (const surface of DARK_SURFACES) expect(contrast(dark, surface), surface).toBeGreaterThan(4.5);
    });

  it("come from the theme, not from a fixed color, in every chart", () => {
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), "../components/charts");
    const labels = readdirSync(dir).filter(f => f.endsWith(".tsx"))
      .flatMap(f => [...readFileSync(resolve(dir, f), "utf8").matchAll(/<text\b[\s\S]*?<\/text>/g)].map(m => `${f}: ${m[0]}`));
    expect(labels.length).toBeGreaterThanOrEqual(9);
    expect(labels.filter(label => /fill="(?:#|rgb)/.test(label))).toEqual([]);
  });
});

describe("focus ring", () => {
  const [light, dark] = [...styles.matchAll(/--tc-focus-ring:\s*([^;]+);/g)].map(m => m[1]!) as [string, string];

  it("is opaque and at least 4.5:1 on the page surfaces of both themes", () => {
    for (const surface of LIGHT_SURFACES) expect(contrast(light, surface)).toBeGreaterThan(4.5);
    for (const surface of [...DARK_SURFACES, "#2a3552"]) expect(contrast(dark, surface)).toBeGreaterThan(4.5);
  });

  it("is not bypassed by a see-through teal, green or amber outline", () => {
    expect(styles.match(/outline(?:-color)?:[^;]*rgba\((?:26, 143, 168|61, 143, 85|232, 155, 32|94, 196, 220)[^;]*;/g)).toBeNull();
  });
});

describe("printing a profile", () => {
  it("leaves out the list, the map and the veil behind the open profile", () => {
    const print = styles.slice(styles.indexOf("@media print {"));
    const rule = print.slice(print.indexOf(".tc-app-shell:has(> [data-place-detail])"));
    expect(rule.slice(0, rule.indexOf("}"))).toMatch(/> \*:not\(\[data-place-detail\]\),[\s\S]*\.tc-modal-scrim \{\s*display: none !important;/);
  });
});
