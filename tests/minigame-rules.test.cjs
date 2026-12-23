const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./harness.cjs');

function play(id) {
  const { game, el } = boot();
  const mini = game.Minigames;
  let now = 0;
  mini.start(id);
  el('miniStart').onclick();
  // 50 ms steps, like a slow device.
  const wait = ms => { for (const end = now + ms; now < end;) mini.tick(now += 50); };
  return { game, mini, wait, progress: game.Expedition.progress, status: game.playerStatus };
}

function fish(hits) {
  const run = play('fishing'), { mini, wait } = run;
  for (let i = 0; i < 5; i++) {
    mini.cursor = i < hits ? mini.targetStart : mini.targetStart - .01;
    mini.catchFish();
    wait(850);
  }
  return run;
}

function cook(correct) {
  const run = play('cooking'), { mini, wait } = run;
  for (let i = 0; i < 5; i++) {
    wait(3000);
    if (i < correct) for (const spice of [...mini.recipe]) mini.addSpice(spice);
    else mini.addSpice((mini.recipe[0] + 1) % 6);
    wait(1100);
  }
  return run;
}

function drum(correct) {
  const run = play('rhythm'), { mini, wait } = run;
  for (let i = 0; i < 8; i++) {
    mini.beatTime = 2000;
    mini.hitNote(i < correct ? mini.expectedNote : (mini.expectedNote + 1) % 4);
    wait(650);
  }
  return run;
}

function match(wrongTurns) {
  const run = play('memory'), { mini, wait } = run;
  const pairs = [...new Set(mini.cards)].map(name => mini.cards.flatMap((card, i) => card === name ? [i] : []));
  for (let i = 0; i < wrongTurns; i++) { mini.flip(pairs[0][0]); mini.flip(pairs[1][0]); wait(950); }
  for (const [a, b] of pairs) { mini.flip(a); mini.flip(b); }
  wait(700);
  return run;
}

for (const [id, round, needed, friend] of [['fishing', fish, 3, 'sari'], ['cooking', cook, 3, 'gori'], ['rhythm', drum, 5, 'atok']]) {
  test(`${id}: ${needed} successes win, pay 35 + 5 per point and unlock ${friend}`, () => {
    const { mini, progress, status } = round(needed);
    assert.equal(mini.finished, true);
    assert.equal(mini.score, needed);
    assert.equal(progress.wins[id], 1);
    assert.equal(progress.best[id], needed);
    assert.equal(status.money, 100 + 35 + needed * 5);
    assert.ok(progress.unlocked.includes(friend));
  });
  test(`${id}: ${needed - 1} successes lose but still pay the 10 coin consolation`, () => {
    const { mini, progress, status } = round(needed - 1);
    assert.equal(mini.finished, true);
    assert.equal(progress.wins[id], 0);
    assert.equal(progress.best[id], needed - 1);
    assert.equal(progress.daily.play, 1);
    assert.equal(status.money, 110);
    assert.equal(progress.unlocked.includes(friend), false);
  });
}

test('memory: finding the last pair on turn 18 still wins', () => {
  const { mini, progress, status } = match(12);
  assert.equal(mini.turns, 18);
  assert.equal(progress.wins.memory, 1);
  assert.equal(status.money, 165);
  assert.ok(progress.unlocked.includes('kirana'));
});

test('memory: running out of turns with one pair missing loses', () => {
  const { mini, progress } = match(13);
  assert.equal(mini.finished, true);
  assert.equal(progress.wins.memory, 0);
  assert.equal(progress.best.memory, 5);
});

test('memory: the same card or a matched card cannot be played again', () => {
  const { mini } = play('memory');
  const pair = mini.cards.flatMap((card, i) => card === mini.cards[0] ? [i] : []);
  mini.flip(pair[0]); mini.flip(pair[0]);
  assert.equal(mini.turns, 0);
  mini.flip(pair[1]); mini.flip(pair[0]);
  assert.equal(mini.turns, 1);
  assert.equal(mini.flipped.length, 0);
});

test('fishing: both edges of the green zone count and a cast expires after 7 seconds', () => {
  const { mini, wait } = play('fishing');
  mini.cursor = mini.targetStart + mini.targetWidth;
  mini.catchFish(); mini.catchFish();
  assert.equal(mini.score, 1);
  wait(850);
  mini.cursor = mini.targetStart + mini.targetWidth + .01;
  mini.catchFish();
  assert.equal(mini.score, 1);
  wait(850);
  wait(7000);
  assert.deepEqual([...mini.catchResults], [true, false, false]);
});

test('cooking: spices are ignored during the preview and time runs out after 15 seconds', () => {
  const { mini, wait } = play('cooking');
  mini.addSpice(mini.recipe[0]);
  assert.equal(mini.inputIndex, 0);
  wait(3000);
  assert.equal(mini.phase, 'input');
  wait(15000);
  assert.equal(mini.phase, 'result');
  assert.equal(mini.score, 0);
});

test('rhythm: only the golden window counts and missed notes break the combo', () => {
  const { mini, wait } = play('rhythm');
  for (const [time, score] of [[1559, 0], [1560, 1], [2340, 2], [2341, 2]]) {
    mini.beatTime = time; mini.hitNote(mini.expectedNote);
    assert.equal(mini.score, score, `at ${time} ms`);
    wait(650);
  }
  assert.equal(mini.combo, 0);
  wait(2700);
  assert.equal(mini.beatResults.length, 5);
  assert.equal(mini.beatResults.at(-1), false);
});

test('Kirana earns 20% more coins and a finished round pays only once', () => {
  const { game, mini, progress, status } = play('fishing');
  game.GameState.character = game.getCharacter('kirana');
  mini.finish(true, 5, 5);
  mini.finish(true, 5, 5);
  assert.equal(status.money, 172);
  assert.equal(progress.wins.fishing, 1);
});

test('leaving a round early gives no coins or progress and resumes the world', () => {
  const { game, mini, wait, progress, status } = play('fishing');
  mini.cursor = mini.targetStart; mini.catchFish();
  mini.close();
  wait(10000);
  assert.equal(status.money, 100);
  assert.equal(progress.daily.play, 0);
  assert.equal(game.gamePaused, false);
});
