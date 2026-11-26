import test from 'node:test';
import assert from 'node:assert/strict';
import { generateHeightField } from '../js/terrain.js';

test('seeded terrain is reproducible and normalized', () => {
  const options = { size: 33, seed: 'campus' };
  const out = generateHeightField(options);
  assert.equal(out.field.length, 33 ** 2);
  assert.ok(out.field.every(value => Number.isFinite(value) && value >= 0 && value <= 1));
  assert.deepEqual(out.field, generateHeightField(options).field);
  assert.notDeepEqual(out.field, generateHeightField({ ...options, seed: 'next' }).field);
});

test('invalid dimensions are rejected before allocation', () => {
  for (const size of [2, 32, 33.5, NaN, '33', 2049]) {
    assert.throws(() => generateHeightField({ size }), /尺寸/);
  }
});
