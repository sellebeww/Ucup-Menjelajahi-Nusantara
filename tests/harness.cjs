// Runs the real game scripts against a minimal DOM. Pass the same store twice to simulate a reload.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const SCRIPTS = ['storage', 'adventure-data', 'progression-core', 'characters', 'pause', 'gamestate', 'dialogue', 'time', 'expedition', 'minigames', 'rhythm'];
const HOME = { x: 1745, y: 1500 };

function boot(store = new Map()) {
  const elements = new Map();
  const el = id => {
    if (!elements.has(id)) elements.set(id, {
      style: {}, dataset: {}, isConnected: true,
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      setAttribute() {}, addEventListener() {}, insertAdjacentHTML() {}, focus() {},
      querySelector: selector => el(selector.replace('#', '')), querySelectorAll: () => []
    });
    return elements.get(id);
  };
  let position = { ...HOME };
  const fruit = ['Apel', 'Pisang', 'Nanas', 'Semangka', 'Lemon', 'Cherry'].map(name => ({ name, img: `${name}.png` }));
  const context = {
    console, gameOver: false, musicStarted: false,
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) },
    document: {
      hidden: false, body: el('body'), activeElement: el('body'), addEventListener() {},
      getElementById: el, querySelector: el, querySelectorAll: () => []
    },
    addEventListener() {}, dispatchEvent() {}, CustomEvent: class {},
    performance: { now: () => 0 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
    playerStatus: { meal: 85, sleep: 90, hygiene: 85, happiness: 90, money: 100 },
    inventoryItems: [], itemDef: name => fruit.find(item => item.name === name),
    INTERACTABLES: [{ id: 'it_apel', type: 'item', taken: false }, { id: 'it_nanas', type: 'item', taken: false }],
    NPC_DATA: [{ id: 'atok', map: HOME }], SPAWN: HOME, player: {}, background: {},
    getPlayerMapPos: () => ({ ...position }), placePlayerAtMap: (x, y) => { position = { x, y }; },
    // Regions resolve only at their arrival points; the home spawn counts as Kampung.
    getCurrentLocation: () => position.x === HOME.x && position.y === HOME.y ? 'Kampung'
      : context.AdventureData.regions.find(r => r.map.x === position.x && r.map.y === position.y)?.id || '',
    checkGameOver: () => ['meal', 'sleep', 'hygiene', 'happiness'].some(key => context.playerStatus[key] === 0),
    Adventure: { arrive() {}, enhanceJournal() {}, enhanceFriends() {}, enhanceCamp() {} },
    setEvent() {}, updateStatusUI() {}, renderInventory() {}, renderDiscovered() {}, showInventoryPanel() {},
    showGameOverOverlay() {}, closeSettings() {}, applySelectedCharacter() {}
  };
  context.window = context;
  vm.createContext(context);
  for (const name of SCRIPTS) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', `${name}.js`), 'utf8'), context, { filename: `${name}.js` });
  return { game: context, el, store };
}

module.exports = { boot };
