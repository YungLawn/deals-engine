import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Logo from "./Logo";

const here = (f: string) => path.join(process.cwd(), "src", "app", f);

test("the logo is decorative inline SVG, square, and follows the text and signal colours", () => {
  const html = renderToStaticMarkup(createElement(Logo, { size: 40 }));
  assert.match(html, /^<svg /);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /height="40"/);
  assert.match(html, /width="40"/);
  assert.match(html, /currentColor/);
  assert.match(html, /var\(--signal\)/);
  assert.doesNotMatch(html, /<script|<image|href=/i, "nothing that loads or runs");
});

test("icon files exist at the sizes browsers and phones expect", () => {
  const png = fs.readFileSync(here("apple-icon.png"));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16), 180);
  assert.equal(png.readUInt32BE(20), 180);

  const ico = fs.readFileSync(here("favicon.ico"));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1, "an .ico file");
  assert.equal(ico.readUInt16LE(4), 3, "16, 32 and 48 px images");

  const svg = fs.readFileSync(here("icon.svg"), "utf8");
  assert.match(svg, /viewBox="0 0 180 180"/);
  assert.doesNotMatch(svg, /<script|href=|onload/i);
  assert.ok(fs.existsSync(path.join(process.cwd(), "docs", "deals-engine-icon.svg")));
});

test("the two bundled fonts are real WOFF2 files and ship with their licenses", () => {
  for (const f of ["big-shoulders-latin-wght-normal.woff2", "ibm-plex-sans-latin-wght-normal.woff2"]) {
    const buf = fs.readFileSync(here(path.join("fonts", f)));
    assert.equal(buf.subarray(0, 4).toString(), "wOF2", f);
    assert.ok(buf.length > 10_000, f);
  }
  for (const f of ["OFL-BigShoulders.txt", "OFL-IBMPlexSans.txt", "NOTICE.txt"]) assert.ok(fs.existsSync(here(path.join("fonts", f))), f);
  assert.match(fs.readFileSync(here("layout.tsx"), "utf8"), /next\/font\/local/, "fonts come from files in the app, not another site");
});
