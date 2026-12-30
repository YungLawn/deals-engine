import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATEGORIES, enabledCategories, kindIds } from "./index";
import { cigars } from "./cigars";
import { systemPrompt } from "../extract/prompt";
import { dealTool } from "../extract/schema";

const snapshot = (name: string) => fs.readFileSync(new URL(`./snapshots/${name}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("the cigar prompt and tool schema built from settings are the original ones, word for word", () => {
  assert.equal(systemPrompt(cigars) + "\n", snapshot("cigars-prompt.txt"));
  // Compared as text so the order of the fields counts too: the model reads them in order.
  assert.equal(JSON.stringify(dealTool(cigars), null, 2) + "\n", snapshot("cigars-tool.json"));
});

test("every category's settings are usable", () => {
  assert.equal(new Set(CATEGORIES.map((c) => c.id)).size, CATEGORIES.length, "ids are unique");
  const shared = Object.keys(dealTool({ ...cigars, attributes: [] }).input_schema.properties.deals.items.properties);
  for (const c of CATEGORIES) {
    assert.match(c.id, /^[a-z]+$/, "an id is safe in keys and web addresses");
    assert.equal(new Set(kindIds(c)).size, kindIds(c).length, `${c.id}: kinds are unique and don't repeat promo or other`);
    for (const a of c.attributes) assert.ok(!shared.includes(a.key), `${c.id}: "${a.key}" would replace a shared field`);
    const text = systemPrompt(c) + JSON.stringify(dealTool(c));
    assert.doesNotMatch(text, /undefined|\[object/, `${c.id}: a prompt slot is missing`);
    if (c !== cigars) assert.doesNotMatch(text, /cigar|vitola|robusto/i, `${c.id}: cigar wording left in the prompt`);
  }
});

test("cigars can't be offered, whatever the setting says", () => {
  assert.deepEqual(enabledCategories({}).map((c) => c.id), ["fragrance", "golf"]);
  assert.deepEqual(enabledCategories({ CATEGORIES: "golf,cigars" }).map((c) => c.id), ["golf"]);
});
