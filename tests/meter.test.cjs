'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, '..', 'web', name + '.js'), 'utf8');
const core = read('core').replace(/^const seed=unpack.*$/m, '');
const { normalize, effective, compare, setBarMeter, defaultScore, audit } = Function(
  core + '\nreturn {normalize, effective, compare, setBarMeter, defaultScore, audit}'
)();

// Expose the timing plan without starting browser audio.
const renderer = read('music').replace(/window\.music3=\{[^}]*\};/, 'window.music3={prepare};');
const { prepare } = Function('let window={};\n' + renderer + '\nreturn window.music3;')();

test('2250 种拍号组合，改一节不影响其他小节', () => {
  const inputs = ['', '2/4', '3/4', '4/4', '6/8'];
  let tested = 0;
  for (const opening of ['', '2/4', '3/4'])
  for (const current of inputs)
  for (const following of inputs)
  for (let index = 0; index < 6; index++)
  for (const value of inputs) {
    const score = defaultScore();
    score.bars = Array.from({ length: 6 }, (_, j) => ({ id: j, rest: true }));
    if (opening) score.bars[0].meter = opening;
    if (current) score.bars[2].meter = current;
    if (following) score.bars[3].meter = following;
    score.bars[4].bpm = 104;
    score.bars[5].signature = -2;

    const before = normalize(score);
    const states = effective(before);
    const out = structuredClone(before);
    const expected = structuredClone(states);
    expected[index].meter = value || states[index - 1]?.meter || before.meter;
    setBarMeter(out, index, value, states);

    const actual = normalize(out);
    const delta = compare(before, actual);
    assert.deepEqual(effective(actual), expected);
    assert.equal(delta.length, Number(expected[index].meter !== states[index].meter));
    if (delta.length) {
      assert.equal(delta[0].b, index);
      assert.equal(delta[0].k, '拍号');
    } else {
      assert.deepEqual(actual, before);
    }
    const oldCounts = audit(before).counts;
    const newCounts = audit(actual).counts;
    for (let i = 0; i < 6; i++) {
      if (i !== index) assert.deepEqual(oldCounts[i], newCounts[i]);
    }
    tested++;
  }
  assert.equal(tested, 2250);
});

test('每分钟 80 拍时，4/4、2/4、4/4 分别占 3、1.5、3 秒', () => {
  const score = defaultScore();
  score.bars = [{ id: 1, rest: true }, { id: 2, rest: true }, { id: 3, rest: true }];
  setBarMeter(score, 1, '2/4', effective(score));
  const seconds = [0, 1, 2].map(i =>
    prepare(score, { click: true, rate: 1, from: i, to: i }).length / 32000
  );
  assert.deepEqual(seconds, [3, 1.5, 3]);
  assert.throws(() => setBarMeter(score, 0, '2/0', effective(score)), /拍号/);
});
