import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVisionJson } from "../lib/grading/vision-schema";

const good = '{"corners":{"score":8.5,"notes":"ok"},"edges":{"score":9,"notes":"clean"},"surface":{"score":"8","notes":"line"},"glare_detected":false,"image_quality":"good"}';

test("accepts strict JSON and ```json fences", () => {
  assert.equal(parseVisionJson(good).ok, true);
  assert.equal(parseVisionJson("```json\n" + good + "\n```").ok, true);
});

test("rejects missing fields, bad enums, out-of-range scores and prose", () => {
  assert.equal(parseVisionJson('{"corners":{"score":8,"notes":""}}').ok, false);
  assert.equal(parseVisionJson(good.replace('"good"', '"great"')).ok, false);
  assert.equal(parseVisionJson(good.replace("8.5", "14")).ok, false);
  assert.equal(parseVisionJson("Sure! The card looks great.").ok, false);
});
