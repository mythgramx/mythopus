import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_PALETTES,
  THEME_COLLECTIONS,
  THEME_PALETTES,
  paletteById,
  palettesFor,
  palettesForCollection,
  premiumPalettes,
  resolveTheme,
} from "./theme.ts";

const CURATED = ["elegant", "beautiful", "simple", "impressive", "attractive"] as const;

test("ships eighty built-in palettes across seven curated collections plus custom", () => {
  assert.equal(THEME_PALETTES.length, 80);
  assert.equal(THEME_COLLECTIONS.length, 8);
  assert.equal(THEME_COLLECTIONS.filter((collection) => collection.id !== "custom").length, 7);
  assert.equal(THEME_COLLECTIONS.reduce((total, collection) => total + palettesForCollection(collection.id).length, 0), 80);
});

test("ships ten core palettes for each side", () => {
  assert.equal(palettesFor("dark").length, 10);
  assert.equal(palettesFor("light").length, 10);
  assert.equal(palettesForCollection("core").length, 20);
});

test("ships ten premium palettes, five per side", () => {
  assert.equal(premiumPalettes().length, 10);
  assert.equal(premiumPalettes().filter((palette) => palette.mode === "dark").length, 5);
  assert.equal(premiumPalettes().filter((palette) => palette.mode === "light").length, 5);
  assert.equal(palettesFor("dark", "premium").length, 5);
  assert.equal(palettesFor("light", "premium").length, 5);
});

test("every curated collection ships ten palettes, five per side", () => {
  for (const collection of CURATED) {
    assert.equal(palettesForCollection(collection).length, 10, collection);
    assert.equal(palettesFor("dark", collection).length, 5, collection);
    assert.equal(palettesFor("light", collection).length, 5, collection);
  }
});

test("collection metadata matches the palette catalogue", () => {
  for (const palette of THEME_PALETTES) {
    const collection = THEME_COLLECTIONS.find((item) => item.id === palette.collection);
    assert.ok(collection, palette.id);
    assert.ok(collection.label.length > 0);
    assert.ok(collection.description.length > 0);
  }
});

test("palette ids and names are unique and belong to one side", () => {
  const ids = new Set(THEME_PALETTES.map((palette) => palette.id));
  const names = new Set(THEME_PALETTES.map((palette) => palette.name));
  assert.equal(ids.size, THEME_PALETTES.length);
  assert.equal(names.size, THEME_PALETTES.length);
  for (const palette of THEME_PALETTES) {
    assert.equal(paletteById(palette.id), palette);
    assert.ok(palette.name.length > 0);
    assert.ok(palette.description.length > 0);
  }
});

test("each side has a default palette from its own mode", () => {
  for (const mode of ["dark", "light"] as const) {
    const palette = paletteById(DEFAULT_PALETTES[mode]);
    assert.ok(palette);
    assert.equal(palette.mode, mode);
  }
});

test("resolveTheme pins explicit modes and resolves system", () => {
  assert.equal(resolveTheme("dark"), "dark");
  assert.equal(resolveTheme("light"), "light");
  assert.ok(["dark", "light"].includes(resolveTheme("system")));
});

test("every palette has a token block and a pre-paint entry", () => {
  const css = readFileSync(new URL("../styles/foundations/themes.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  for (const palette of THEME_PALETTES) {
    assert.ok(
      css.includes(`[data-palette="${palette.id}"][data-theme="${palette.mode}"]`),
      `missing CSS block for ${palette.id}`,
    );
    assert.ok(html.includes(`${palette.id}: ["${palette.mode}",`), `missing pre-paint entry for ${palette.id}`);
  }
});

function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((left, right) => right - left);
  return (high + 0.05) / (low + 0.05);
}

test("palette tokens keep the WCAG readability floor", () => {
  const css = readFileSync(new URL("../styles/foundations/themes.css", import.meta.url), "utf8");
  const blocks = css.matchAll(/\[data-palette="([^"]+)"\]\[data-theme="([^"]+)"\] \{([\s\S]*?)\n\}/g);
  let checked = 0;
  for (const [, id, mode, body] of blocks) {
    const token = (name: string) => body.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
    const bg = token("bg")!;
    const surface3 = token("surface-3")!;
    const term = token("term-bg")!;
    const checks: Array<[string, string | undefined, string, number]> = [
      ["fg", token("fg"), bg, 7],
      ["muted", token("muted"), surface3, 4.8],
      ["faint", token("faint"), surface3, 3.2],
      ["info-text", token("info-text"), surface3, 4.8],
      ["btn-fg", token("btn-fg"), token("btn")!, 4.8],
      ["danger-text", token("danger-text"), surface3, 4.8],
      ["warn-text", token("warn-text"), surface3, 4.8],
      ["ok-text", token("ok-text"), surface3, 4.8],
      ["ansi-red", token("ansi-red"), term, 4],
      ["ansi-green", token("ansi-green"), term, 4],
      ["ansi-yellow", token("ansi-yellow"), term, 4],
      ["ansi-blue", token("ansi-blue"), term, 4],
      ["ansi-magenta", token("ansi-magenta"), term, 4],
      ["ansi-cyan", token("ansi-cyan"), term, 4],
    ];
    for (const [name, foreground, background, floor] of checks) {
      assert.ok(foreground, `${id} (${mode}) missing --${name}`);
      const ratio = contrastRatio(foreground, background);
      assert.ok(ratio >= floor, `${id} (${mode}) --${name} contrast ${ratio.toFixed(2)} < ${floor}`);
    }
    checked += 1;
  }
  assert.equal(checked, 80);
});
