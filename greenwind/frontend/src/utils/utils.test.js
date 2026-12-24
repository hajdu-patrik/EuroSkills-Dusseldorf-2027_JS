import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateWindSpeed } from './utils.js';

// (x, y) = (0, 0) is the top left cell. For each wind direction: the unit step from a cell towards
// the side the wind comes from, matching the arrows drawn on the map (North blows top to bottom).
const UPWIND = { North: [0, -1], South: [0, 1], East: [1, 0], West: [-1, 0] };

// 20x20 Grass map with one changed cell, `distance` steps from (10, 10) along `step`
const modifierWith = (direction, step, distance, change) => {
  const cells = Array.from({ length: 400 }, (_, i) => ({ x: i % 20, y: Math.floor(i / 20), type: 'Grass', hasTurbine: false }));
  Object.assign(cells[(10 + step[1] * distance) * 20 + 10 + step[0] * distance], change);
  return calculateWindSpeed(cells[10 * 20 + 10], cells, 10, direction).modifier;
};

const EFFECTS = [
  { name: 'lake', change: { type: 'Lake' }, range: 2, modifier: 0.2 },
  { name: 'mountain', change: { type: 'Mountain' }, range: 5, modifier: -0.3 },
  { name: 'turbine wake', change: { hasTurbine: true }, range: 3, modifier: -0.15 }
];

for (const { name, change, range, modifier } of EFFECTS) {
  test(`${name} affects a cell only from the side the wind comes from, up to ${range} cells`, () => {
    for (const [direction, upwind] of Object.entries(UPWIND)) {
      for (const [side, step] of Object.entries(UPWIND)) {
        const expected = step === upwind ? modifier : 0;
        assert.equal(modifierWith(direction, step, 1, change), expected, `${direction} wind, ${name} to the ${side}`);
      }
      assert.equal(modifierWith(direction, upwind, range, change), modifier, `${direction} wind, ${name} at the range limit`);
      assert.equal(modifierWith(direction, upwind, range + 1, change), 0, `${direction} wind, ${name} out of range`);
    }
  });
}
