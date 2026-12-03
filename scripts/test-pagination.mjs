// Tests des numéros de pages : node --test scripts/test-pagination.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { numeros } from "../lib/pagination.ts";

test("peu de pages : toutes sont montrées", () => {
  assert.deepEqual(numeros(1, 1), [1]);
  assert.deepEqual(numeros(3, 7), [1, 2, 3, 4, 5, 6, 7]);
});

test("beaucoup de pages : la première, la dernière et les voisines, avec « … »", () => {
  assert.deepEqual(numeros(1, 20), [1, 2, 3, "…", 19, 20]);
  assert.deepEqual(numeros(10, 20), [1, 2, "…", 8, 9, 10, 11, 12, "…", 19, 20]);
  assert.deepEqual(numeros(20, 20), [1, 2, "…", 18, 19, 20]);
});

test("un seul numéro manquant est montré plutôt que « … »", () => {
  assert.deepEqual(numeros(5, 20), [1, 2, 3, 4, 5, 6, 7, "…", 19, 20]);
});

test("200 pages (10 000 courriers à 50 par page)", () => {
  const n = numeros(120, 200);
  assert.deepEqual(n, [1, 2, "…", 118, 119, 120, 121, 122, "…", 199, 200]);
});
