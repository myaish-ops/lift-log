import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePlan, decodePlan, payloadIn, planUrl } from '../../src/lib/planLink.js';

const ex = (name, extra = {}) => ({ name, libKey: null, kind: 'weighted', sets: 3, target: { kind: 'reps', min: 8, max: 10, perSide: false }, group: null, notes: '', steps: null, stepLoads: null, ...extra });
const plan = {
  name: 'Yaish’s plan 💪',
  days: [
    { name: 'Monday – Upper', exercises: [ex('Bench press', { libKey: 'barbell-bench-press', notes: 'Rest 2 min · “slow”' }), ex('Pull-ups', { kind: 'bodyweight', target: { kind: 'amrap' } }), ex('Curl', { group: 'A', steps: [{ min: 10, max: 10 }, { min: 8, max: 8 }], stepLoads: [20, 22.5], sets: 2 })] },
    { name: 'Tuesday', exercises: [ex('Plank', { kind: 'time', target: { kind: 'time', min: 45, max: 60 } }), ex('Lunge', { target: { kind: 'reps', min: 10, max: 10, perSide: true } }), ex('Carry', { kind: 'distance', target: { kind: 'distance', min: 30, max: 40 } })] },
  ],
};

test('a plan survives the trip through a link', async () => {
  const p = await encodePlan(plan);
  assert.match(p, /^z[\w-]+E$/);
  const r = await decodePlan(p);
  assert.equal(r.ok, true);
  assert.deepEqual(r.draft, plan);
  assert.equal(payloadIn(`Try this: ${planUrl(p, 'https://x.app')} it's good`), p);
});

test('only plan fields go in the link', async () => {
  const p = await encodePlan({ ...plan, secret: 'x', days: [{ name: 'D', id: 'day-id', exercises: [ex('Squat', { slotId: 'slot-9', lastWeight: 100 })] }] });
  const json = JSON.stringify((await decodePlan(p)).draft);
  assert.doesNotMatch(json, /slot-9|day-id|secret|lastWeight/);
});

const raw = (data) => `j${Buffer.from(JSON.stringify(data)).toString('base64url')}E`;

test('cut, damaged and foreign links are explained', async () => {
  const p = await encodePlan(plan);
  assert.match((await decodePlan(p.slice(0, -20))).error, /cut short|damaged/);
  assert.match((await decodePlan(`${p.slice(0, 40)}${p.slice(60)}`)).error, /damaged/);
  assert.match((await decodePlan('hello')).error, /doesn't hold/);
  assert.match((await decodePlan(raw([2, 'x', []]))).error, /newer version/);
  assert.match((await decodePlan(raw([1, 'x', []]))).error, /doesn't hold/);
});

test('hostile values are cleaned', async () => {
  const r = await decodePlan(raw([1, 'N'.repeat(500), [['', [
    ['<img src=x onerror=alert(1)>', 'not-a-lift', 99, 9999, ['reps', -5, 'x'], '__proto__', 'n'.repeat(5000), [[1, 'a']], [1]],
    ['', 0, 0, 3], 'junk', null]], 'junk', [5, 5]]]), (k) => k === 'barbell-squat');
  assert.equal(r.ok, true);
  assert.equal(r.draft.name.length, 60);
  assert.equal(r.draft.days.length, 1);
  const [e] = r.draft.days[0].exercises;
  assert.equal(r.draft.days[0].exercises.length, 1);
  assert.deepEqual([e.libKey, e.kind, e.sets, e.group, e.steps, e.stepLoads, e.notes.length], [null, 'weighted', 3, null, null, null, 280]);
  assert.deepEqual(e.target, { kind: 'reps', min: 8, max: 10, perSide: false });
});

test('a tiny link that unpacks to something huge is refused', async () => {
  const bomb = new Uint8Array(5_000_000).fill(32);
  const packed = Buffer.from(await new Response(new Blob([bomb]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()).toString('base64url');
  assert.equal((await decodePlan(`z${packed}E`)).ok, false);
});

test('the shared message carries the link, and a message that lost it is recognised', async () => {
  const { shareMessage, lostLink, payloadIn: find } = await import('../../src/lib/planLink.js');
  const msg = shareMessage('2027 programme', 'https://lift-log-v2.netlify.app/#/shared/zAbc-_9');
  assert.equal(find(msg), 'zAbc-_9');
  assert.equal(lostLink(msg), false);
  assert.equal(lostLink('My workout plan "2027 programme" on Lift Log:'), true);
  assert.equal(lostLink('https://lift-log-v2.netlify.app/'), true);
  assert.equal(lostLink('Monday\nBench press 3x8'), false);
});
