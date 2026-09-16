import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, distanceMeters } from '../public/simulation.mjs';

test('known one-degree equatorial distance', () => {
  assert.ok(Math.abs(distanceMeters([0, 0], [0, 1]) - 111194.93) < 1);
});
test('elapsed time determines distance and interpolation', () => {
  const sim = new Simulation({ coordinates: [[0, 0], [0, 0.01]], speed_mps: 2 });
  const s = sim.advance(100);
  assert.equal(s.distance, 200);
  assert.ok(Math.abs(distanceMeters([0, 0], s.position) - 200) < 0.01);
});
test('crosses corners, clamps completion, then resets', () => {
  const sim = new Simulation({ coordinates: [[0, 0], [0, 0.001], [0.001, 0.001]], speed_mps: 2 });
  const s = sim.advance(70);
  assert.equal(s.trail.length, 3);
  assert.ok(s.position[0] > 0);
  const end = sim.advance(1e6);
  assert.equal(end.progress, 1);
  assert.equal(end.completed, true);
  assert.deepEqual(end.position, [0.001, 0.001]);
  sim.reset();
  assert.equal(sim.snapshot().distance, 0);
  assert.deepEqual(sim.snapshot().position, [0, 0]);
});
test('duplicate starting point is safe; malformed routes rejected', () => {
  const sim = new Simulation({ coordinates: [[0, 0], [0, 0], [0, 0.01]], speed_mps: 1 });
  assert.deepEqual(sim.snapshot().position, [0, 0]);
  assert.ok(sim.advance(10).position.every(Number.isFinite));
  assert.throws(() => new Simulation({ coordinates: [[0, 0], [0, 0]], speed_mps: 1 }));
  assert.throws(() => new Simulation({ coordinates: [[91, 0], [0, 0]], speed_mps: 1 }));
  assert.throws(() => sim.advance(-1));
});

test('recorded replay skips gaps without adding connecting distance', async () => {
  const { RecordingReplay } = await import('../public/simulation.mjs');
  const replay = new RecordingReplay({samples:[[100,0,0],[101,0,0.001],[1000,1,1],[1001,1,1.001]],breaks:[0,2]});
  assert.equal(replay.duration,3);
  replay.seek(2/3);
  const s=replay.snapshot();
  assert.equal(s.timestamp,1000);
  assert.equal(s.trail.length,2);
  assert.ok(s.distance<120);
  replay.seek(1);
  assert.equal(replay.snapshot().completed,true);
  assert.ok(replay.total<230);
});
