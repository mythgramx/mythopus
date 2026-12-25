import assert from "node:assert/strict";
import test from "node:test";

const {
  parseModeIcon,
  lucideIconValue,
  svgIconValue,
  imageIconValue,
  sanitizeModeSvg,
  isValidIconColor,
  toHexColor,
  isAutoIconColor,
  resolvedIconColor,
  DEFAULT_ICON_COLOR,
  AUTO_ICON_COLOR,
} = await import("./modeIcon.ts");

test("parses every stored icon form", () => {
  assert.equal(parseModeIcon(""), null);
  assert.equal(parseModeIcon(null), null);
  assert.equal(parseModeIcon("nonsense"), null);
  assert.deepEqual(parseModeIcon(lucideIconValue("sparkles")), { kind: "lucide", name: "sparkles" });
  assert.equal(parseModeIcon("lucide:../evil"), null);

  const markup = '<svg viewBox="0 0 24 24"><path d="M12 2 2 22h20z" /></svg>';
  assert.deepEqual(parseModeIcon(svgIconValue(markup)), { kind: "svg", markup });
  assert.equal(parseModeIcon("svg:<div>x</div>"), null);

  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg";
  assert.deepEqual(parseModeIcon(imageIconValue(image)), { kind: "image", url: image });
  assert.equal(parseModeIcon("img:data:text/html;base64,AAAA"), null);
});

test("sanitizes pasted SVG and rejects anything that could run script", () => {
  assert.equal(sanitizeModeSvg('<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" /></svg>'), '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" /></svg>');
  assert.equal(sanitizeModeSvg('<svg><script>alert(1)</script></svg>'), "");
  assert.equal(sanitizeModeSvg('<svg onload="alert(1)"><path d="M0 0h1" /></svg>'), "");
  assert.equal(sanitizeModeSvg('<svg><foreignObject><div>x</div></foreignObject></svg>'), "");
  assert.equal(sanitizeModeSvg("<div>not an svg</div>"), "");
  assert.equal(sanitizeModeSvg(""), "");
});

test("resolves the adaptive default colour for the active theme", () => {
  assert.equal(AUTO_ICON_COLOR, "");
  assert.equal(isAutoIconColor(""), true);
  assert.equal(isAutoIconColor(undefined), true);
  assert.equal(isAutoIconColor("AUTO"), true);
  assert.equal(isAutoIconColor("white"), true);
  assert.equal(isAutoIconColor("#ffffff"), true);
  assert.equal(isAutoIconColor("#9bd9fe"), false);
  assert.equal(resolvedIconColor("", "dark"), "#ffffff");
  assert.equal(resolvedIconColor("", "light"), "#000000");
  assert.equal(resolvedIconColor("auto", "light"), "#000000");
  assert.equal(resolvedIconColor("#9bd9fe", "light"), "#9bd9fe");
});

test("validates icon colours", () => {
  assert.equal(DEFAULT_ICON_COLOR, "#ffffff");
  assert.equal(isValidIconColor("#ffffff"), true);
  assert.equal(isValidIconColor("#9bd9fe"), true);
  assert.equal(isValidIconColor("white"), true);
  assert.equal(isValidIconColor("rgb(255, 255, 255)"), true);
  assert.equal(isValidIconColor("url(x)"), false);
  assert.equal(toHexColor("#9bd9fe"), "#9bd9fe");
  assert.equal(toHexColor("#abc"), "#aabbcc");
  assert.equal(toHexColor("white"), DEFAULT_ICON_COLOR);
});
