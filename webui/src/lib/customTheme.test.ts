import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  contrastRatio,
  defaultCustomColors,
  deriveCustomTokens,
  normalizeHex,
  readCurrentColors,
} from "./customTheme.ts";

const CSS = readFileSync(new URL("../styles/foundations/themes.css", import.meta.url), "utf8");

function staticTokenKeys(palette: string, mode: string): string[] {
  const block = CSS.match(new RegExp(`\\[data-palette="${palette}"\\]\\[data-theme="${mode}"\\] \\{([\\s\\S]*?)\\n\\}`))?.[1];
  assert.ok(block, `missing ${palette} ${mode}`);
  return [...block.matchAll(/--([a-z0-9-]+):/g)].map((match) => `--${match[1]}`);
}

const SEEDS = [
  {
    name: "harbour dusk",
    mode: "dark" as const,
    colors: { bg: "#101820", surface: "#1a2630", fg: "#e8f0f5", accent: "#ff9d5c", danger: "#ff6b6b", warn: "#e4bd6a", ok: "#5fd6a2" },
  },
  {
    name: "paper garden",
    mode: "light" as const,
    colors: { bg: "#f4f1e8", surface: "#fffdf6", fg: "#22251f", accent: "#3d7a55", danger: "#a63b32", warn: "#7a5c10", ok: "#246b45" },
  },
  {
    name: "electric violet",
    mode: "dark" as const,
    colors: { bg: "#110022", surface: "#21003f", fg: "#f8f0ff", accent: "#d86bff", danger: "#ff5c86", warn: "#ffd166", ok: "#5ce6b0" },
  },
];

test("custom tokens cover the whole static token contract", () => {
  for (const mode of ["dark", "light"] as const) {
    const expected = staticTokenKeys(mode === "dark" ? "midnight" : "paper", mode);
    const actual = Object.keys(deriveCustomTokens(defaultCustomColors(mode), mode));
    assert.deepEqual(actual.sort(), expected.sort(), mode);
  }
});

test("custom tokens keep the WCAG readability floor", () => {
  for (const seed of SEEDS) {
    const tokens = deriveCustomTokens(seed.colors, seed.mode);
    const token = (name: string) => tokens[`--${name}`]!;
    const checks: Array<[string, number]> = [
      ["fg", 7],
      ["muted", 4.8],
      ["faint", 3.2],
      ["info-text", 4.8],
      ["danger-text", 4.8],
      ["warn-text", 4.8],
      ["ok-text", 4.8],
    ];
    for (const [name, floor] of checks) {
      const ratio = contrastRatio(token(name), token("surface-3"));
      assert.ok(ratio >= floor, `${seed.name} --${name} ${ratio.toFixed(2)} < ${floor}`);
    }
    assert.ok(contrastRatio(token("fg"), token("bg")) >= 7, `${seed.name} body text`);
    assert.ok(contrastRatio(token("btn-fg"), token("btn")) >= 4.8, `${seed.name} button text`);
    assert.ok(contrastRatio(token("selection-fg"), token("fg")) >= 4.8, `${seed.name} selection text`);
    for (const name of ["ansi-red", "ansi-green", "ansi-yellow", "ansi-blue", "ansi-magenta", "ansi-cyan"]) {
      assert.ok(contrastRatio(token(name), token("term-bg")) >= 4, `${seed.name} --${name}`);
    }
  }
});

test("custom colours are normalised and validated", () => {
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(normalizeHex("#3366ff"), "#3366ff");
  assert.equal(normalizeHex("3366ff"), null);
  assert.equal(normalizeHex("#3366fff"), null);
  assert.throws(
    () => deriveCustomTokens({ ...defaultCustomColors("dark"), accent: "orange" }, "dark"),
    /six-digit hex/,
  );
  assert.throws(
    () => deriveCustomTokens({ ...defaultCustomColors("dark"), fg: "#17161a" }, "dark"),
    /contrast ratio/,
  );
});

test("default colours are copied and readable without a browser document", () => {
  const first = defaultCustomColors("light");
  const second = defaultCustomColors("light");
  first.accent = "#000000";
  assert.notEqual(second.accent, "#000000");
  assert.deepEqual(readCurrentColors("dark"), defaultCustomColors("dark"));
});

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, String(value));
    },
  };
}

test("custom themes save, edit, reject duplicates and delete through local storage", async () => {
  const { customThemeById, customThemePalettes, deleteCustomTheme, onCustomThemesChanged, saveCustomTheme } = await import(
    "./customTheme.ts"
  );
  const holder = globalThis as unknown as { localStorage: Storage };
  const original = holder.localStorage;
  holder.localStorage = memoryStorage();
  let changes = 0;
  const unsubscribe = onCustomThemesChanged(() => {
    changes += 1;
  });
  try {
    const saved = saveCustomTheme({
      name: "Harbour Dusk",
      description: "Deep water and warm light.",
      mode: "dark",
      colors: defaultCustomColors("dark"),
      reservedNames: ["Midnight"],
    });
    assert.equal(saved.id.startsWith("custom-"), true);
    assert.equal(customThemePalettes().length, 1);
    assert.equal(customThemeById(saved.id)?.name, "Harbour Dusk");
    assert.equal(changes, 1);

    assert.throws(
      () =>
        saveCustomTheme({
          name: "harbour dusk",
          mode: "dark",
          colors: defaultCustomColors("dark"),
        }),
      /already exists/,
    );
    assert.throws(
      () =>
        saveCustomTheme({
          name: "Midnight",
          mode: "dark",
          colors: defaultCustomColors("dark"),
          reservedNames: ["Midnight"],
        }),
      /built-in palette/,
    );

    const edited = saveCustomTheme({
      id: saved.id,
      name: "Harbour Night",
      description: "A cooler version.",
      mode: "dark",
      colors: { ...defaultCustomColors("dark"), accent: "#4fd1c5" },
      reservedNames: ["Midnight"],
    });
    assert.equal(edited.id, saved.id);
    assert.equal(edited.name, "Harbour Night");
    assert.notEqual(edited.colors.accent, defaultCustomColors("dark").accent);
    assert.equal(customThemePalettes().length, 1);

    assert.equal(deleteCustomTheme(saved.id), true);
    assert.equal(customThemeById(saved.id), null);
    assert.equal(customThemePalettes().length, 0);
    assert.equal(deleteCustomTheme(saved.id), false);
    assert.equal(changes, 3);
  } finally {
    unsubscribe();
    holder.localStorage = original;
  }
});
