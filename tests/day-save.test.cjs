const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./harness.cjs');

// Values built inside the vm have foreign prototypes, so compare plain copies.
const plain = value => JSON.parse(JSON.stringify(value));
const sleep = ({ game, el }) => { game.Expedition.open('camp'); el('sleepNow').onclick(); };

test('sleeping at home is free, restores energy, regrows fruit and starts the next day at 07:00', () => {
  const run = boot(), { game } = run;
  Object.assign(game.playerStatus, { meal: 20, sleep: 5, hygiene: 10, happiness: 30 });
  game.INTERACTABLES[0].taken = true;
  game.gameTime.set(21, 30);
  sleep(run);
  assert.equal(game.Expedition.progress.day, 2);
  assert.deepEqual(plain(game.playerStatus), { meal: 65, sleep: 100, hygiene: 100, happiness: 85, money: 100 });
  assert.equal(game.INTERACTABLES[0].taken, false);
  const saved = game.GameStorage.read();
  assert.deepEqual([saved.progress.day, saved.hour, saved.minute], [2, 7, 0]);
  assert.equal(game.gamePaused, false);
});

test('camping away from home costs 10 coins and is refused without them', () => {
  const run = boot(), { game } = run;
  game.placePlayerAtMap(1700, 3030);
  game.playerStatus.money = 9;
  sleep(run);
  assert.equal(game.Expedition.progress.day, 1);
  assert.equal(game.playerStatus.money, 9);
  game.playerStatus.money = 10;
  sleep(run);
  assert.equal(game.Expedition.progress.day, 2);
  assert.equal(game.playerStatus.money, 0);
  assert.deepEqual(game.getPlayerMapPos(), { x: 1700, y: 3030 });
});

test('staying up past midnight starts a day without restoring energy', () => {
  const { game } = boot();
  game.playerStatus.sleep = 12;
  game.INTERACTABLES[0].taken = true;
  game.gameTime.set(23, 59);
  game.gameTime.advance(1);
  assert.equal(game.Expedition.progress.day, 2);
  assert.equal(game.playerStatus.sleep, 12);
  assert.equal(game.INTERACTABLES[0].taken, false);
  game.gameTime.advance(2 * 1440);
  assert.equal(game.Expedition.progress.day, 4);
});

test('fast travel takes an hour, costs 15 coins and can cross midnight once', () => {
  const { game } = boot();
  const bali = game.AdventureData.regions.findIndex(r => r.id === 'Bali');
  game.gameTime.set(23, 30);
  game.Expedition.travel(bali);
  assert.equal(game.playerStatus.money, 100, 'undiscovered regions are not reachable');
  game.Expedition.record('visit', 'Bali');
  game.Expedition.travel(bali);
  assert.equal(game.playerStatus.money, 85);
  assert.equal(game.Expedition.progress.day, 2);
  assert.deepEqual([game.GameState.hour, game.GameState.minute], [0, 30]);
  assert.deepEqual(plain(game.Expedition.progress.today.visits), ['Bali']);
  game.playerStatus.money = 14;
  game.Expedition.travel(bali);
  assert.equal(game.playerStatus.money, 14);
  assert.equal(game.GameState.hour, 0);
});

test('day periods change exactly at their boundary hours', () => {
  const { game } = boot();
  const at = hour => game.gameTime.getDayPeriod(hour);
  assert.deepEqual([4.99, 5, 7, 12, 17, 18.99, 19].map(at), ['Night', 'Fajar', 'Morning', 'Noon', 'Evening', 'Evening', 'Night']);
});

test('recovering from exhaustion starts a rested day and keeps coins, XP and items', () => {
  const { game } = boot();
  game.Expedition.record('collect', 'Apel');
  game.inventoryItems.push(game.itemDef('Apel'));
  const xp = game.Expedition.progress.xp;
  game.playerStatus.meal = 0;
  game.gameOver = true;
  game.Pause.set('exhaustion', true);
  game.Expedition.recover();
  assert.equal(game.gameOver, false);
  assert.equal(game.gamePaused, false);
  assert.equal(game.playerStatus.meal, 65);
  assert.equal(game.playerStatus.money, 100);
  assert.equal(game.Expedition.progress.xp, xp);
  assert.equal(game.inventoryItems.length, 1);
  assert.equal(game.GameState.hour, 7);
});

test('reloading restores progress, status, bag, clock, position, NPCs and harvested fruit', () => {
  const { game, store } = boot();
  game.Expedition.record('talk', 'atok');
  game.Expedition.record('relic', 'compass');
  Object.assign(game.playerStatus, { meal: 41, money: 222 });
  game.inventoryItems.push(game.itemDef('Apel'), game.itemDef('Apel'));
  Object.assign(game.GameState.npc('atok'), { talked: 3, rewarded: true });
  game.GameState.discovered['Kerangka Raksasa'] = { x: 3600, y: 1990 };
  game.INTERACTABLES[1].taken = true;
  game.placePlayerAtMap(2000, 2100);
  game.gameTime.set(13, 24);
  assert.equal(game.Expedition.save(), true);

  const { game: next } = boot(store);
  assert.deepEqual(plain(next.Expedition.progress), plain(game.Expedition.progress));
  assert.deepEqual(plain(next.playerStatus), plain(game.playerStatus));
  assert.deepEqual(plain(next.inventoryItems.map(i => i.name)), ['Apel', 'Apel']);
  assert.deepEqual(plain(next.GameState.npcState.atok), { talked: 3, rewarded: true });
  assert.deepEqual(plain(next.GameState.discovered), { 'Kerangka Raksasa': { x: 3600, y: 1990 } });
  assert.deepEqual(plain(next.INTERACTABLES.map(o => o.taken)), [false, true]);
  assert.deepEqual(next.getPlayerMapPos(), { x: 2000, y: 2100 });
  assert.deepEqual([next.GameState.hour, next.GameState.minute], [13, 24]);
});

test('out-of-range saves are clamped and unknown items dropped', () => {
  const { game, store } = boot();
  game.GameStorage.write({
    progress: {}, status: { meal: 900, sleep: -5, hygiene: 'x', money: -1 }, hour: 99, minute: -3,
    position: { x: -500, y: 99999 }, inventory: ['Apel', 'Palsu', ...Array(30).fill('Nanas')]
  });
  const { game: next } = boot(store);
  assert.deepEqual(plain(next.playerStatus), { meal: 100, sleep: 0, hygiene: 85, happiness: 90, money: 0 });
  assert.deepEqual([next.GameState.hour, next.GameState.minute], [23, 0]);
  assert.deepEqual(next.getPlayerMapPos(), { x: 32, y: 4448 });
  assert.equal(next.inventoryItems.length, 15);
  assert.equal(next.gameOver, true, 'an exhausted save reopens on the recovery screen');
});

test('saves from another version are ignored', () => {
  const store = new Map([['ucup.expedition.v2', JSON.stringify({ version: 1, progress: { day: 9 }, hour: 20 })]]);
  const { game } = boot(store);
  assert.equal(game.Expedition.progress.day, 1);
  assert.equal(game.GameState.hour, 7);
});

test('cancelling a conversation gives nothing; finishing it completes once', () => {
  const { game } = boot();
  const Dialogue = game.Dialogue;
  let completed = 0;
  const talk = () => Dialogue.open('Atok', ['Halo', 'Dadah'], { onDone: () => completed++ });
  talk(); Dialogue.next(); Dialogue.close();
  assert.equal(completed, 0);
  assert.equal(game.gamePaused, false);
  talk();
  for (let i = 0; i < 4; i++) Dialogue.next();
  assert.equal(completed, 1);
  assert.equal(Dialogue.active, false);
});
