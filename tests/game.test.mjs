import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

class FakeClassList {
  values = new Set();

  add(value) {
    this.values.add(value);
  }

  remove(value) {
    this.values.delete(value);
  }

  toggle(value, force) {
    if (force) this.add(value);
    else this.remove(value);
  }
}

class FakeElement {
  constructor(id) {
    this.id = id;
    this.classList = new FakeClassList();
    this.listeners = new Map();
    this.textContent = "";
  }

  addEventListener(type, callback) {
    this.listeners.set(type, callback);
  }

  click() {
    this.listeners.get("click")?.({ preventDefault() {}, target: this });
  }

  setAttribute() {}

  closest() {
    return null;
  }

  getBoundingClientRect() {
    return { width: 420, height: 720, left: 0 };
  }
}

const gradient = { addColorStop() {} };
const context2d = new Proxy(
  {
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
  },
  {
    get(target, property) {
      if (property in target) return target[property];
      return () => {};
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  },
);

const ids = [
  "gameCanvas",
  "gameStage",
  "score",
  "speed",
  "finalScore",
  "bestScore",
  "startScreen",
  "gameOverScreen",
  "startButton",
  "restartButton",
  "soundButton",
  "leftButton",
  "rightButton",
];
const elements = Object.fromEntries(ids.map((id) => [id, new FakeElement(id)]));
elements.gameCanvas.getContext = () => context2d;

const windowListeners = new Map();
const storage = new Map();
const sandbox = {
  console,
  performance,
  Math,
  Number,
  String,
  Set,
  Array,
  document: {
    hidden: false,
    getElementById: (id) => elements[id],
    addEventListener() {},
  },
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
  window: {
    devicePixelRatio: 1,
    addEventListener: (type, callback) => windowListeners.set(type, callback),
    setTimeout: (callback) => callback(),
  },
  requestAnimationFrame: () => 1,
  cancelAnimationFrame() {},
};
sandbox.window.window = sandbox.window;

const source = await readFile(new URL("../game.js", import.meta.url), "utf8");
vm.runInNewContext(source, sandbox, { filename: "game.js" });

assert.equal(sandbox.window.__neonDrive.getState().state, "idle");

const speedCases = [
  [0, 1],
  [1999, 1],
  [2000, 1.2],
  [2999, 1.2],
  [3000, 1.4],
  [3999, 1.4],
  [4000, 1.6],
  [4999, 1.6],
  [5000, 1.8],
  [5999, 1.8],
  [6000, 2],
  [100000, 2],
];
for (const [score, expectedMultiplier] of speedCases) {
  assert.equal(sandbox.window.__neonDrive.getSpeedMultiplier(score), expectedMultiplier);
}

elements.startButton.click();
assert.equal(sandbox.window.__neonDrive.getState().state, "playing");

const scoreBeforeFuel = sandbox.window.__neonDrive.getState().score;
sandbox.window.__neonDrive.spawnFuel();
assert.equal(sandbox.window.__neonDrive.getState().collectibles, 1);
sandbox.window.__neonDrive.step(0);
assert.equal(sandbox.window.__neonDrive.getState().collectibles, 0);
assert.equal(sandbox.window.__neonDrive.getState().fuelCollected, 1);
assert.equal(sandbox.window.__neonDrive.getState().score, scoreBeforeFuel + 250);

windowListeners.get("keydown")({
  key: "ArrowRight",
  code: "ArrowRight",
  preventDefault() {},
});
assert.equal(sandbox.window.__neonDrive.getState().lane, 2);

sandbox.window.__neonDrive.end();
assert.equal(sandbox.window.__neonDrive.getState().state, "gameover");

windowListeners.get("keydown")({
  key: " ",
  code: "Space",
  preventDefault() {},
});
assert.equal(sandbox.window.__neonDrive.getState().state, "playing");
assert.equal(sandbox.window.__neonDrive.getState().lane, 1);

console.log("Game flow test passed");
