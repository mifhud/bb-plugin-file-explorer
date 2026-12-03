import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_SEARCH_RESULT_LIMIT,
  DEFAULT_SEARCH_RESULT_LIMIT,
  MAX_SEARCH_RESULT_LIMIT,
  MIN_SEARCH_RESULT_LIMIT,
  normalizeSearchResultLimit,
} from "./search-limit";

test("normalizeSearchResultLimit falls back for missing or unusable values", () => {
  assert.equal(normalizeSearchResultLimit(undefined), DEFAULT_SEARCH_RESULT_LIMIT);
  assert.equal(normalizeSearchResultLimit(null), DEFAULT_SEARCH_RESULT_LIMIT);
  assert.equal(normalizeSearchResultLimit(Number.NaN), DEFAULT_SEARCH_RESULT_LIMIT);
  assert.equal(normalizeSearchResultLimit(Number.POSITIVE_INFINITY), DEFAULT_SEARCH_RESULT_LIMIT);
  assert.equal(normalizeSearchResultLimit("not a number"), DEFAULT_SEARCH_RESULT_LIMIT);
});

test("normalizeSearchResultLimit clamps to the usable range", () => {
  assert.equal(normalizeSearchResultLimit(0), MIN_SEARCH_RESULT_LIMIT);
  assert.equal(normalizeSearchResultLimit(-10), MIN_SEARCH_RESULT_LIMIT);
  assert.equal(normalizeSearchResultLimit(1_000_000), MAX_SEARCH_RESULT_LIMIT);
});

test("normalizeSearchResultLimit accepts a stored number or numeric string", () => {
  assert.equal(normalizeSearchResultLimit(800), 800);
  assert.equal(normalizeSearchResultLimit("800"), 800);
  assert.equal(normalizeSearchResultLimit(1234.6), 1235);
});

test("the show-all budget is above the normal maximum", () => {
  assert.ok(ALL_SEARCH_RESULT_LIMIT > MAX_SEARCH_RESULT_LIMIT);
});
