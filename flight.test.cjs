const fs = require("node:fs"),
  assert = require("node:assert/strict");
const T = require("three");
const files = ["models", "rendering", "terrain", "flight", "fire", "battle"];
const source = files
  .map((f) => fs.readFileSync("dist/" + f + ".js", "utf8"))
  .join("\n");
const settings = { quality: 1 };
const canvas = {
  createImageData(w, h) {
    return { data: new Uint8ClampedArray(w * h * 4) };
  },
  putImageData(img) {
    this.data = img.data;
  },
};
const documentShim = {
  createElement() {
    return {
      getContext() {
        return canvas;
      },
    };
  },
};
const api = Function(
  "THREE",
  "actors",
  "settings",
  "document",
  "$",
  "sound",
  source + ";return {Flight,DragonFire,dragon,Battle,man}",
)(
  T,
  [0, 1, 2, 3, 4].map(() => ["", "", "", "", "", 200, 0xff5c17]),
  settings,
  documentShim,
  () => ({ style: {}, children: [] }),
  () => {},
);
const { Flight, dragon, DragonFire, Battle, man } = api;
function path(fps) {
  let f = Flight.start(0),
    p = { x: 0, z: 13 };
  const drive = (x, z, lift, n, boost = false) => {
    for (let i = 0; i < fps * n; i++) {
      let prev = f.yaw;
      Flight.step(f, p, x, z, lift, boost, 1 / fps);
      assert(Math.abs(f.yaw - prev) <= 1.9 / fps);
    }
  };
  drive(0, -1, 1, 1);
  assert(f.alt > 10 && f.pitch > 0 && f.speed > 10 && Math.abs(p.x) < 1e-8);
  drive(1, -1, 0, 1);
  assert(p.x > 3 && f.bank < -0.33 && f.yaw < -0.9);
  drive(0, 1, 0, 1);
  assert(f.speed < 0.08 && Math.abs(f.bank) < 0.04);
  const h = f.alt;
  drive(0, 0, 0, 1);
  assert(Math.abs(h - f.alt) < 0.001);
  const result = { ...p, ...f };
  drive(-1, 0, -1, 6);
  assert(f.alt === 3 && f.bank > 0 && f.yaw > Math.PI * 2);
  drive(0, 0, 1, 5);
  assert.equal(f.alt, 25);
  drive(0, -1, 0, 6, true);
  assert(Math.abs(p.x) <= 29 && Math.abs(p.z) <= 30 && f.speed < 0.02);
  return result;
}
const baseline = path(120);
for (let rate of [10, 24, 30, 60, 90, 144]) {
  const trial = path(rate);
  for (let k in trial)
    assert(
      Math.abs(trial[k] - baseline[k]) < 0.052,
      k + " differs at " + rate + " Hz",
    );
}
let scene = new T.Scene();
const b = Object.assign(Object.create(Battle.prototype), {
  p: { x: 0, z: 0 },
  index: undefined,
  yaw: 0.24,
  time: 0.5,
  boon: 0,
  wave: 1,
  light: new T.PointLight(),
  scene,
  bits: [],
  effects: [],
  team: [0, 1, 2, 3, 4].map((i) => ({
    hp: 200,
    model: i > 1 ? dragon(i) : man(i),
  })),
});
b.change(2);
const f = b.flight;
Object.assign(f, { yaw: 2.4, bank: 0.42, speed: 9.2, alt: 16.5 });
b.change(3);
assert.equal(b.flight, f);
assert.equal(b.p.model.rotation.y, 2.4);
b.change(2);
b.p.model.pose(0.5, 1, 0.6);
let foe = { x: 4, z: -9, hp: 110, stun: 0 };
b.strike([foe], foe, false);
assert.equal(b.p.model.rotation.y, 2.4);
assert(foe.hp < 110);
// Verify that the rear of the skull and the end of the neck actually overlap.
const head = b.p.model.mouth.parent,
  neck = head.parent;
const neckMesh = neck.children.find((o) => o.isMesh);
neckMesh.geometry.computeBoundingBox();
const skullBack = head.position.z - 2.6 + 0.523;
assert(
  skullBack > neckMesh.geometry.boundingBox.min.z,
  "head must join the neck",
);
const mouth = b.p.model.mouth.getWorldPosition(new T.Vector3());
assert(mouth.y > 15);
b.fire.update(0.64, b.p.model);
const fired = b.fire.pool.filter((o) => o.visible);
assert(fired.length > 35 && canvas.data.some((x) => x > 200));
assert(fired[0].position.distanceTo(mouth) < 0.6);
assert(
  fired.some((o) => o.plume === "fire" && o.position.y < 2 && o.scale.x > 1.5),
);
b.fire.update(1.33, b.p.model);
assert(b.fire.pool.some((o) => o.visible && o.plume === "smoke"));
b.fire.update(4, b.p.model);
assert(!b.fire.pool.some((o) => o.visible));
b.change(0);
assert.equal(b.flight, null);
b.change(4);
assert.equal(b.flight.alt, 5);
console.log(
  "Flight, banking, hover, altitude, switches, targeting and fire passed at 10–144 Hz.",
);
