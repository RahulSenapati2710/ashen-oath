const clamp = (v, a, b) => Math.min(b, Math.max(v, a)),
  dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ranges = [3.75, 27, 17, 21, 24],
  power = [45, 38, 26, 39, 31],
  tempo = [0.53, 0.44, 0.27, 0.56, 0.38],
  recharge = [8, 8, 10, 10, 9];
function closest(u, list) {
  let best = null,
    d = Infinity;
  for (let v of list) {
    let r = dist(v, u);
    if (v.hp > 0 && r < d) {
      best = v;
      d = r;
    }
  }
  return best;
}
function face(u, v) {
  u.model.rotation.y = Math.atan2(u.x - v.x, u.z - v.z);
}
function go(u, v, n) {
  let k = Math.min(1, n / Math.max(0.01, dist(u, v)));
  u.x += (v.x - u.x) * k;
  u.z += (v.z - u.z) * k;
}
function ring(scene, color, size, width = 0.095) {
  let o = mesh(
    scene,
    new T.RingGeometry(size - width, size, 48),
    new T.MeshBasicMaterial({
      color,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.92,
    }),
  );
  o.rotation.x = -pi / 2;
  o.castShadow = false;
  return o;
}
class Battle {
  constructor(ch, i, boon) {
    this.ch = ch;
    this.boon = boon;
    this.wave = 0;
    this.score = 0;
    this.hazard = null;
    this.volley = 9;
    this.gate = 600;
    this.door = { x: 0, z: 30, hp: 1 };
    this.time = 0;
    this.notice = 0;
    this.yaw = 0;
    this.sideView = false;
    this.viewMix = 0;
    this.tilt = 0;
    this.dash = 0;
    this.evade = 0;
    this.shake = 0;
    this.rest = 0;
    this.units = [];
    this.effects = [];
    this.keys = {};
    this.stick = [0, 0];
    this.scene = new T.Scene();
    this.cam = new T.PerspectiveCamera(54, 1, 0.1, 300);
    let canvas = $("world"),
      gl = canvas.getContext("webgl2", { antialias: true });
    this.renderer = gl
      ? new T.WebGLRenderer({ canvas, context: gl })
      : new SoftRenderer(canvas, ch);
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.resize();
    this.env = terrain(this.scene, ch);
    if (gl) this.pipeline = new RenderKit.Pipeline(this);
    this.team = actors.map((a, j) => {
      let max = a[5] * (boon == 1 ? 1.35 : 1),
        m = j < 2 ? man(j) : dragon(j);
      this.scene.add(m);
      m.visible = false;
      return { hp: max, max, spell: 0, model: m };
    });
    this.p = { x: 0, z: 13, atk: 0, hit: 0, hp: 1, cd: 0 };
    this.light = new T.PointLight(0xff6622, 0, 12);
    this.scene.add(this.light);
    this.lock = ring(this.scene, 0xffbb38, 1.04);
    this.reticle = ring(this.scene, 0xffe4ac, 0.71, 0.04);
    this.puffs = new T.InstancedMesh(
      new T.IcosahedronGeometry(0.1, 0),
      new T.MeshBasicMaterial({ color: new T.Color(2.4, 2.4, 2.4) }),
      1200,
    );
    this.puffs.frustumCulled = false;
    this.puffs.count = 0;
    this.scene.add(this.puffs);
    this.bits = [];
    this.bind();
    this.change(i);
    this.spawn();
  }
  resize() {
    this.cam.aspect = innerWidth / innerHeight;
    this.cam.updateProjectionMatrix();
    this.renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        settings.quality ? 1.35 : 0.72,
        Math.sqrt(
          (settings.quality ? 1750000 : 860000) / (innerWidth * innerHeight),
        ),
      ),
    );
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.shadowMap.enabled = !!settings.quality;
    this.pipeline?.resize();
  }
  bind() {
    this.abort = new AbortController();
    let on = (o, k, fn) =>
      o.addEventListener(k, fn, { signal: this.abort.signal });
    on(window, "resize", () => this.resize());
    on(window, "keydown", (e) => {
      if (mode != "battle") return;
      if (
        ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
          e.code,
        )
      )
        e.preventDefault();
      this.keys[e.code] = true;
      if (!e.repeat && ["KeyF", "Space", "ShiftLeft"].includes(e.code))
        this.tapped = e.code;
      if (e.code === "KeyV" && !e.repeat && this.flight) this.toggleView();
      if (e.code.startsWith("Digit")) this.change(+e.key - 1);
    });
    on(window, "keyup", (e) => (this.keys[e.code] = false));
    let world = $("world"),
      drag = null;
    on(world, "pointerdown", (e) => {
      world.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY];
      if (e.pointerType == "mouse") this.keys.Mouse = true;
    });
    on(world, "pointermove", (e) => {
      if (drag) {
        let offset = (e.clientX - drag[0]) * 0.006;
        if (this.flight) this.look = clamp(this.look - offset, -2.5, 2.5);
        else this.yaw -= offset;
        this.tilt = clamp(this.tilt + (e.clientY - drag[1]) * 0.013, -1.5, 6);
        drag = [e.clientX, e.clientY];
      }
    });
    on(world, "lostpointercapture", () => {
      drag = null;
      this.look = 0;
      this.keys.Mouse = false;
    });
    let joy = $("joy"),
      move = (e) => {
        let r = joy.getBoundingClientRect(),
          x = e.clientX - r.x - r.width / 2,
          z = e.clientY - r.y - r.height / 2,
          d = Math.max(32, Math.hypot(x, z));
        this.stick = [x / d, z / d];
        joy.firstChild.style.transform =
          "translate(" + (x / d) * 30 + "px," + (z / d) * 30 + "px)";
      };
    on(joy, "pointerdown", (e) => {
      joy.setPointerCapture(e.pointerId);
      move(e);
    });
    on(joy, "pointermove", (e) => {
      if (joy.hasPointerCapture(e.pointerId)) move(e);
    });
    on(joy, "lostpointercapture", () => {
      this.stick = [0, 0];
      joy.firstChild.style.transform = "";
    });
    $("team").innerHTML = actors
      .map(
        (a, j) =>
          '<button aria-label="' +
          a[0] +
          '"><img alt="" src="art/' +
          j +
          '.webp"><b>' +
          (j + 1) +
          "</b></button>",
      )
      .join("");
    [...$("team").children].forEach((b, j) =>
      on(b, "click", () => this.change(j)),
    );
    $("abilities").innerHTML = ["Space", "F", "Shift"]
      .map((a, j) => "<button><kbd>" + a + "</kbd><span></span></button>")
      .join("");
    [...$("abilities").children].forEach((b, j) => {
      let key = ["Space", "KeyF", "ShiftLeft"][j];
      on(b, "pointerdown", (e) => {
        b.setPointerCapture(e.pointerId);
        this.keys[key] = true;
        this.tapped = key;
      });
      on(b, "lostpointercapture", () => (this.keys[key] = false));
    });
    [...$("lift").children].forEach((b, j) => {
      const key = j ? "KeyQ" : "KeyE";
      on(b, "pointerdown", (e) => {
        b.setPointerCapture(e.pointerId);
        this.keys[key] = true;
      });
      on(b, "lostpointercapture", () => (this.keys[key] = false));
    });
    on($("flightView"), "click", () => this.toggleView());
    $("gateBox").hidden = !this.ch;
  }
  toggleView() {
    this.sideView = !this.sideView;
    $("flightView").setAttribute("aria-pressed", this.sideView);
    $("viewName").textContent = this.sideView ? "Chase view" : "Side view";
  }
  change(i) {
    let h = this.team[i];
    if (!h || h.hp <= 0 || this.index === i) return;
    if (this.p.model) {
      this.p.model.visible = false;
      h.model.rotation.y = this.p.model.rotation.y;
      this.say(actors[i][0], 0.75);
    }
    if (i < 2) {
      this.viewMix = 0;
      if (this.sideView) this.toggleView();
    }
    this.look = 0;
    this.flight = i >= 2 ? this.flight || Flight.start(this.yaw) : null;
    h.model.flight = this.flight;
    if (this.flight) h.model.rotation.y = this.flight.yaw;
    $("flightHud").hidden = !this.flight;
    if (this.fire && i !== 2) this.fire.until = -1;
    this.index = i;
    this.p.model = h.model;
    h.model.visible = true;
    this.p.atk = 0;
    $("who").textContent = actors[i][0];
    $("face").src = "art/" + i + ".webp";
    [...$("team").children].forEach((b, j) => {
      b.classList.toggle("active", i === j);
      b.disabled = this.team[j].hp <= 0;
    });
  }
  say(s, d = 2) {
    $("message").textContent = s;
    this.notice = d;
  }
  soldier(x, z, ally, boss, mount, assault) {
    let m = man(ally ? 2 : this.ch ? 4 : 3, boss, mount);
    this.scene.add(m);
    let hp = ally
      ? 104
      : boss
        ? this.ch
          ? 945
          : 850
        : (this.ch ? 115 : 98) + this.wave * 14;
    let marker = mesh(
      this.scene,
      new T.PlaneGeometry(1, 0.087),
      new T.MeshBasicMaterial({
        color: ally ? 0x72c8ff : boss ? 0xffcd50 : 0xff4939,
        depthTest: false,
        transparent: true,
      }),
    );
    marker.castShadow = false;
    this.units.push({
      x,
      z,
      ally,
      boss,
      mount,
      assault,
      hp,
      max: hp,
      model: m,
      marker,
      atk: 0,
      stun: 0,
      slow: 0,
      hit: 0,
      cd: rnd(),
      offset: rnd() * 5,
      speed: ally ? 3.25 : mount ? 5.4 : boss ? 3.24 : 2.86 + rnd() * 0.82,
    });
  }
  spawn() {
    this.wave++;
    this.volley = this.wave === 3 ? 2.2 : 7;
    let n = [0, 8, 11, 13][this.wave] + this.ch * 2;
    for (let j = 0; j < n; j++) {
      let boss = this.wave == 3 && j == n - 1;
      this.soldier(
        boss ? 0 : ((j % 8) - 3.5) * 3.8,
        -16 - 7 * Math.floor(j / 8) - rnd() * 4,
        false,
        boss,
        !this.ch && (boss || j % 3 !== 1),
        this.ch && j % 3 !== 0,
      );
    }
    let count = this.units.filter((u) => u.ally && u.hp > 0).length;
    for (let j = count; j < 6; j++)
      this.soldier(
        (j - 2.5) * 3.6,
        this.wave == 1 ? 6 : 16,
        true,
        false,
        false,
        false,
      );
    this.say(
      this.wave == 3
        ? this.ch
          ? "The Bellkeeper"
          : "The Marshal"
        : this.wave == 1
          ? chapters[this.ch][1]
          : "Reinforcements arrive",
      2.6,
    );
  }
  run() {
    this.last = performance.now();
    this.running = true;
    this.frame(this.last);
  }
  halt() {
    cancelAnimationFrame(this.raf);
    this.running = false;
    this.keys = {};
    this.stick = [0, 0];
    this.tapped = null;
    this.look = 0;
    $("joy").firstChild.style.transform = "";
  }
  destroy() {
    this.halt();
    this.abort.abort();
    let res = new Set();
    this.scene.traverse((o) => {
      if (o.geometry) res.add(o.geometry);
      if (o.material) {
        res.add(o.material);
        if (o.material.map) res.add(o.material.map);
      }
      if (o.shadow) o.shadow.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    if (this.fire)
      for (let tex of Object.values(this.fire.textures)) res.add(tex);
    for (let r of res) r.dispose();
    this.pipeline?.dispose();
    this.renderer.dispose();
  }
  frame(now) {
    if (!this.running) return;
    let dt = clamp((now - this.last) * 0.001, 0, 0.11);
    this.last = Math.max(this.last, now);
    this.update(dt);
    if (!this.running) return;
    this.draw(dt);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }
  burst(x, y, z, color, n = 18, strength = 1) {
    for (let i = 0; i < n; i++)
      this.bits.push({
        x,
        y,
        z,
        dx: (rnd() - 0.5) * 7 * strength,
        dy: rnd() * 5 * strength,
        dz: (rnd() - 0.5) * 7 * strength,
        life: 0.18 + rnd() * 0.45,
        color,
        scale: 0.4 + rnd() * 1.2,
      });
  }
  pulse(u, r, color) {
    let o = ring(this.scene, color, 1, 0.044);
    o.position.set(u.x, 0.14, u.z);
    this.effects.push({ o, d: 0.55, time: 0.55, r });
  }
  beam(a, b, color, rad = 0.058, high = 0) {
    let start = V(a.x, high || 1.4, a.z),
      end = V(b.x, b.y ?? (b.mount ? 1.75 : 1.14), b.z),
      v = end.clone().sub(start),
      c = start.clone().lerp(end, 0.5);
    let o = mesh(
      this.scene,
      new T.CylinderGeometry(rad, rad * 0.46, v.length(), 6),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        blending: T.AdditiveBlending,
      }),
      c.x,
      c.y,
      c.z,
    );
    o.quaternion.setFromUnitVectors(V(0, 1, 0), v.normalize());
    o.castShadow = false;
    this.effects.push({ o, d: 0.18, time: 0.18 });
    if (rad > 0.1)
      for (let i = 0; i < 17; i++) {
        let q = start.clone().lerp(end, i / 17);
        this.burst(q.x, q.y, q.z, i % 3 ? color : 0xffd037, 3, 0.43);
      }
  }
  hurt(u, d, color, stun = 0) {
    if (u.hp <= 0) return;
    u.hp -= d;
    u.hit = 0.17;
    u.stun = Math.max(stun * (u.boss ? 0.4 : 1), u.stun);
    this.burst(u.x, 1, u.z, color, u.hp <= 0 ? 20 : 7);
    if (u.hp <= 0) {
      u.marker.visible = false;
      u.dead = 0.89;
      if (!u.ally) this.score++;
    }
  }
  strike(foes, target, special) {
    let p = this.p,
      i = this.index,
      h = this.team[i],
      color = actors[i][6],
      mult = this.boon == 2 ? 1.25 : 1;
    mult *= 1 + 0.07 * (this.wave - 1);
    if (i === 2 && !special && (!target || dist(p, target) > ranges[i])) {
      target = {
        x: p.x - Math.sin(this.flight.yaw) * ranges[i],
        z: p.z - Math.cos(this.flight.yaw) * ranges[i],
      };
    }
    if (!target || dist(p, target) > ranges[i] + (special ? 6 : 0)) {
      if (this.notice < 0.1) this.say("Move closer", 0.65);
      return;
    }
    if (!this.flight) face(p, target);
    p.atk = 0.35;
    p.cd = special ? 0.5 : tempo[i];
    sound(special ? "boom" : "hit");
    this.shake = special ? 0.22 : 0.048;
    this.light.color.setHex(color);
    this.light.position.set(target.x, 2, target.z);
    this.light.intensity = special ? 125 : 55;
    if (i === 2) {
      this.fire ??= new DragonFire(this.scene);
      this.fire.shoot(this.time, target, special);
      this.burst(
        target.x,
        0.74,
        target.z,
        0xffaa29,
        special ? 59 : 10,
        special ? 1.72 : 0.64,
      );
    }
    const mouth = this.flight ? p.model.mouth.getWorldPosition(V()) : null;
    if (special) {
      h.spell = recharge[i];
      let center = i ? target : p,
        r = [7, 6, 7, 9, 0][i];
      this.say(actors[i][3], 0.9);
      if (!i) h.hp = Math.min(h.max, h.hp + 45);
      if (i == 4) {
        let prev = mouth;
        for (let q of foes
          .slice()
          .sort((a, b) => dist(p, a) - dist(p, b))
          .slice(0, 5)) {
          this.beam(prev, q, color, 0.09, prev === mouth ? mouth.y : 1.2);
          this.hurt(q, 114 * mult, color, 0.75);
          prev = q;
        }
      } else {
        if (i !== 2) this.pulse(center, r, color);
        if (i !== 2) this.burst(center.x, 1, center.z, color, 115, 2);
        for (let q of foes)
          if (dist(center, q) < r) {
            this.hurt(
              q,
              [88, 110, 132, 69][i] * mult,
              color,
              [2, 0.25, 0.5, 4][i],
            );
            if (i === 1)
              this.beam({ x: q.x - 1, z: q.z + 1 }, q, color, 0.042, 13);
          }
      }
    } else {
      if (i !== 2 && i)
        this.beam(
          mouth || p,
          target,
          color,
          [0, 0.023, 0, 0.089, 0.052][i],
          mouth?.y ?? 1.44,
        );
      else if (!i) this.pulse(p, 3.15, color);
      for (let q of foes)
        if (
          q === target ||
          (!i && dist(p, q) < 3.55) ||
          (i == 2 && dist(target, q) < 2.9)
        ) {
          this.hurt(q, power[i] * mult, color);
          if (i === 3) q.slow = 1.7;
        }
    }
  }
  update(dt) {
    this.time += dt;
    this.notice -= dt;
    this.dash -= dt;
    this.evade -= dt;
    this.shake *= Math.exp(-9 * dt);
    this.light.intensity *= Math.exp(-8 * dt);
    let k = this.keys,
      p = this.p,
      h = this.team[this.index],
      held = (key) => k[key] || this.tapped === key;
    this.team.forEach((q) => {
      q.spell = Math.max(0, q.spell - dt);
      if (q !== h && q.hp > 0) q.hp = Math.min(q.max, q.hp + dt * 1.7);
    });
    if (!this.flight)
      this.yaw += ((k.KeyQ ? 1 : 0) - (k.KeyE ? 1 : 0)) * dt * 2.24;
    let x =
        (k.KeyD || k.ArrowRight ? 1 : 0) -
        (k.KeyA || k.ArrowLeft ? 1 : 0) +
        this.stick[0],
      z =
        (k.KeyS || k.ArrowDown ? 1 : 0) -
        (k.KeyW || k.ArrowUp ? 1 : 0) +
        this.stick[1],
      co = Math.cos(this.yaw),
      sn = Math.sin(this.yaw);
    let mag = Math.hypot(x, z);
    if ((held("ShiftLeft") || k.ShiftRight) && this.dash <= 0) {
      this.evade = 0.32;
      this.dash = 2.7;
      this.pulse(p, 2, 0xe6d0a1);
      sound("click");
    }
    if (this.flight) {
      const f = this.flight;
      Flight.step(
        f,
        p,
        x,
        z,
        Number(!!k.KeyE) - Number(!!k.KeyQ),
        this.evade > 0,
        dt,
        this.ch ? 27 : 30,
      );
      p.model.rotation.y = f.yaw;
      this.viewMix +=
        ((this.sideView ? 1 : 0) - this.viewMix) * (1 - Math.exp(-dt * 5.1));
      this.yaw += (f.yaw + this.look - this.yaw) * (1 - Math.exp(-dt * 8));
      mag = f.speed / 13;
    } else {
      if (!mag && this.evade > 0) {
        z = -1;
        mag = 1;
      }
      let speed =
          ((this.evade > 0 ? 21 : this.index > 1 ? 10 : 7.1) * dt) /
          Math.max(1, mag),
        dx = (x * co + z * sn) * speed,
        dz = (z * co - x * sn) * speed;
      p.x = clamp(p.x + dx, -29, 29);
      p.z = clamp(p.z + dz, -30, this.ch ? 27 : 30);
      if (mag > 0.01 && p.atk <= 0) p.model.rotation.y = Math.atan2(-dx, -dz);
    }
    p.cd -= dt;
    p.atk -= dt;
    p.hit -= dt;
    let foes = this.units.filter((u) => !u.ally && u.hp > 0),
      allies = this.units.filter((u) => u.ally && u.hp > 0),
      target = this.flight
        ? Flight.aim(this.flight, p, foes, ranges[this.index])
        : closest(p, foes);
    this.target = target;
    p.model.position.set(p.x, 0, p.z);
    if (this.flight) {
      const m = p.model;
      const onFire = this.index === 2 && this.fire?.until > this.time;
      const focus = onFire ? this.fire.target : target;
      const aiming =
        !!focus && (held("Space") || k.Mouse || p.atk > 0 || onFire);
      const offset = focus
        ? Math.atan2(p.x - focus.x, p.z - focus.z) - this.flight.yaw
        : 0;
      const yaw = aiming
        ? clamp(Math.atan2(Math.sin(offset), Math.cos(offset)), -1.09, 1.09)
        : 0;
      const pitch = aiming
        ? -Math.min(
            1,
            Math.atan2(this.flight.alt - 0.7, Math.max(1, dist(p, focus) - 2)),
          )
        : 0;
      const rate = 1 - Math.exp(-dt * 11);
      m.aimYaw = (m.aimYaw || 0) * (1 - rate) + yaw * rate;
      m.aimPitch = (m.aimPitch || 0) * (1 - rate) + pitch * rate;
      m.flame = onFire;
      m.pose(this.time, Math.min(1, mag), 0);
    }
    if (p.cd <= 0 || (held("KeyF") && !h.spell)) {
      if (held("KeyF") && !h.spell) this.strike(foes, target, true);
      else if (held("Space") || k.Mouse) this.strike(foes, target, false);
    }
    this.tapped = null;
    // The siege crews mark the position where their shots will land.
    if (foes.length && !this.hazard && (this.volley -= dt) <= 0) {
      let radius = this.wave === 3 ? 5 : 3.6,
        mark = ring(this.scene, 0xff2e16, radius, 0.19);
      mark.position.set(p.x, 0.13, p.z);
      this.hazard = { x: p.x, z: p.z, mark, radius, delay: 1.9 };
      this.say(this.ch ? "Icefall • evade" : "Arrow volley • evade", 1.2);
    }
    if (this.hazard) {
      let q = this.hazard;
      q.delay -= dt;
      q.mark.material.opacity = 0.65 + 0.35 * Math.cos(q.delay * 14);
      if (q.delay <= 0) {
        let color = this.ch ? 0x89cfff : 0xff8133;
        this.scene.remove(q.mark);
        q.mark.geometry.dispose();
        q.mark.material.dispose();
        this.burst(q.x, 0.35, q.z, color, 70, 1.45);
        this.pulse(q, q.radius, color);
        sound("boom");
        for (let j = 0; j < 13; j++) {
          let x = q.x + Math.sin(j * 4) * rnd() * q.radius,
            z = q.z + Math.cos(j * 4) * rnd() * q.radius;
          this.beam(
            { x: x + 1, z: z - 4 },
            { x, z },
            color,
            0.037,
            Math.max(14, (this.flight?.alt || 0) + 6),
          );
        }
        if (dist(p, q) < q.radius && this.evade <= 0) {
          h.hp -= (this.wave === 3 ? 48 : 32) * (settings.easy ? 0.55 : 1);
          p.hit = 0.32;
          this.shake = 0.23;
        }
        this.hazard = null;
        this.volley = this.wave === 3 ? 4.4 : 7;
      }
    }
    for (let u of this.units) {
      if (u.hp <= 0) {
        u.dead -= dt;
        u.model.rotation.x = -Math.min(1, (0.9 - u.dead) * 3) * 1.49;
        u.model.position.y =
          Math.max(0, u.dead - 0.45) * 0.5 - Math.max(0, 0.45 - u.dead) * 2;
        continue;
      }
      u.cd -= dt;
      u.atk -= dt;
      u.hit -= dt;
      u.stun -= dt;
      u.slow -= dt;
      let v = u.ally ? closest(u, foes) : closest(u, [p, ...allies]);
      if (!u.ally && u.assault && (!v || dist(u, v) > 3.8)) v = this.door;
      let move = 0;
      if (v && u.stun <= 0) {
        face(u, v);
        let d = dist(u, v),
          range =
            v === p && this.flight
              ? u.boss
                ? 9
                : 5.8
              : v === this.door
                ? 2.9
                : u.boss
                  ? 2.75
                  : u.mount
                    ? 2.42
                    : 1.83;
        if (d > range) {
          go(u, v, dt * u.speed * (u.slow > 0 ? 0.36 : 1));
          move = 1;
        } else if (u.cd <= 0) {
          u.atk = 0.35;
          u.cd = u.ally ? 1.4 : u.boss ? 1.16 : 1.65 + rnd() * 0.59;
          let damage = (u.boss ? 29 : 11) * (settings.easy ? 0.55 : 1);
          if (v === p) {
            if (this.evade <= 0) {
              h.hp -= damage * (this.flight ? 1 - this.flight.alt * 0.017 : 1);
              p.hit = 0.23;
              this.shake = 0.135;
              this.burst(p.x, this.flight?.alt || 1, p.z, 0xe94724, 8);
              if (this.index > 1)
                this.beam(u, { x: p.x, z: p.z, y: this.flight.alt }, 0xff5332);
            }
          } else if (v === this.door) {
            this.gate -= damage * 1.4;
            this.burst(u.x, 1, u.z, 0xffc36d);
            if (this.notice < 0) this.say("Gate under attack", 0.95);
          } else this.hurt(v, u.ally ? 11 : u.boss ? 39 : 16, 0xffbf79);
        }
      }
      for (let q of this.units) {
        if (q === u || q.hp <= 0) continue;
        let d = dist(u, q);
        if (d < 1.31 && d > 0.001) go(u, q, -(1.31 - d) * dt * 5);
      }
      u.model.position.set(u.x, 0, u.z);
      u.model.pose(
        this.time + u.offset,
        move,
        Math.sin((pi * Math.max(0, u.atk)) / 0.35),
      );
      u.model.rotation.z = u.hit > 0 ? 0.17 : u.stun > 0 ? 0.29 : 0;
      u.marker.position.set(
        u.x,
        (u.mount ? 2.97 : 2.28) * (u.boss ? 1.39 : 1),
        u.z,
      );
      u.marker.scale.x = Math.max(0.01, u.hp / u.max) * (u.boss ? 2.7 : 1);
      u.marker.material.color.setHex(
        u.stun > 0
          ? 0x70ffff
          : u.ally
            ? 0x55bcff
            : u.boss
              ? 0xffc52a
              : 0xff4021,
      );
    }
    this.units = this.units.filter((u) => {
      if (u.dead <= 0) {
        this.scene.remove(u.model, u.marker);
        u.model.traverse((o) => o.geometry?.dispose());
        u.marker.geometry.dispose();
        u.marker.material.dispose();
        return false;
      }
      return true;
    });
    p.model.position.set(p.x, 0, p.z);
    p.model.pose(
      this.time,
      Math.min(1, mag),
      Math.sin((pi * Math.max(0, p.atk)) / 0.35),
    );
    if (h.hp <= 0) {
      let j = this.team.findIndex((q) => q.hp > 0);
      if (j < 0) {
        finish(false, this.score);
        return;
      }
      this.change(j);
      this.evade = 0.45;
      this.say("Fallen • " + actors[j][0] + " takes command", 1.6);
    }
    if (this.gate <= 0) {
      finish(false, this.score);
      return;
    }
    if (!foes.length) {
      if (!this.rest) {
        this.rest = 3;
        this.say(
          this.wave === 3 ? "The field is yours" : "Rank up • +7% damage",
          2,
        );
        for (let q of this.team)
          if (q.hp > 0) q.hp = Math.min(q.max, q.hp + 20);
      }
      this.rest -= dt;
      if (this.rest <= 0) {
        this.rest = 0;
        if (this.wave === 3) {
          finish(true, this.score);
          return;
        }
        this.spawn();
      }
    }
  }
  draw(dt) {
    let i = this.index,
      p = this.p,
      dr = i > 1,
      h = this.team[i],
      cam = this.cam,
      mix = dr ? this.viewMix : 0,
      view = this.yaw + 1.24 * mix,
      co = Math.cos(view),
      sn = Math.sin(view),
      alt = this.flight?.alt || 0,
      d = dr ? 12.9 + this.flight.speed * 0.097 + 5.18 * mix : 6.35;
    if (cam.aspect < 1) d *= 1.32;
    if (!dr) {
      let limit = this.ch ? 30.5 : 35;
      if (co > 0) d = Math.min(d, (limit - p.z) / co);
      if (co < 0) d = Math.min(d, (-38 - p.z) / co);
      if (sn !== 0) d = Math.min(d, (35 - Math.sign(sn) * p.x) / Math.abs(sn));
    }
    let jitter = () => this.shake * (rnd() - 0.5);
    const offset = dr ? 2.48 * (1 - mix) : 0,
      cx = p.x - mix * 5.6 * Math.sin(this.yaw),
      cz = p.z - mix * 5.6 * Math.cos(this.yaw);
    cam.position.set(
      cx + sn * d + co * offset + jitter(),
      (dr ? alt + 3.16 + alt * 0.408 : 3.94) + this.tilt + jitter(),
      cz + co * d - sn * offset,
    );
    cam.lookAt(
      cx - sn * 3 * (1 - mix) + co * offset * 0.66,
      dr ? alt * (0.86 - 0.21 * mix) + 1.44 * (1 - mix) : 1.23,
      cz - co * 3 * (1 - mix) - sn * offset * 0.66,
    );
    for (let u of this.units) u.marker.quaternion.copy(cam.quaternion);
    this.reticle.position.set(p.x, 0.085, p.z);
    this.lock.visible = !!this.target && this.target.hp > 0;
    if (this.target) {
      this.lock.position.set(this.target.x, 0.09, this.target.z);
      this.lock.material.color.setHex(
        dist(p, this.target) <= ranges[i] ? 0xffcc48 : 0xbb2d26,
      );
    }
    this.effects = this.effects.filter((q) => {
      q.time -= dt;
      if (q.time <= 0) {
        this.scene.remove(q.o);
        q.o.geometry.dispose();
        q.o.material.dispose();
        return false;
      }
      let t = q.time / q.d;
      q.o.material.opacity = t;
      if (q.r) q.o.scale.setScalar(q.r * (1 - t * t));
      return true;
    });
    let matrix = new T.Matrix4(),
      color = new T.Color();
    this.bits = this.bits.filter((b) => (b.life -= dt) > 0).slice(-1200);
    this.bits.forEach((b, j) => {
      b.x += dt * b.dx;
      b.y += dt * b.dy;
      b.z += dt * b.dz;
      b.dy -= dt * 12;
      let s = b.scale * Math.min(1, b.life * 5);
      matrix.makeScale(s, s * 1.6, s);
      matrix.setPosition(b.x, b.y, b.z);
      this.puffs.setMatrixAt(j, matrix);
      this.puffs.setColorAt(j, color.setHex(b.color));
    });
    this.puffs.count = this.bits.length;
    this.puffs.instanceMatrix.needsUpdate = true;
    if (this.puffs.instanceColor) this.puffs.instanceColor.needsUpdate = true;
    this.fire?.update(this.time, i === 2 ? p.model : null);
    this.env.update(this.time, dt, cam);
    if (this.pipeline) this.pipeline.render();
    else this.renderer.render(this.scene, cam, this.time);
    this.hud(h, i, p, co, sn);
  }
  hud(h, i, p, co, sn) {
    $("life").style.width = (100 * h.hp) / h.max + "%";
    $("skill").style.width = 100 * (1 - h.spell / recharge[i]) + "%";
    $("health").textContent =
      Math.ceil(h.hp) + " / " + Math.ceil(h.max) + " HP  •  RANK " + this.wave;
    $("wave").textContent =
      "Wave " +
      this.wave +
      " / 3   ◆   " +
      this.units.filter((u) => !u.ally && u.hp > 0).length +
      " foes";
    $("goal").textContent = this.ch
      ? "Defend the gate"
      : this.wave == 3 && this.units.some((u) => u.boss && u.hp > 0)
        ? "Defeat the Marshal"
        : "Break the charge";
    $("gate").style.width = (100 * this.gate) / 600 + "%";
    $("message").style.opacity = this.notice > 0 ? 1 : 0;
    $("hud").style.boxShadow = p.hit > 0 ? "inset 0 0 100px #e72a17aa" : "";
    if (this.flight) {
      $("flightStats").textContent =
        "ALT  " +
        this.flight.alt.toFixed(1) +
        " m   ·   " +
        Math.round(this.flight.speed * 3.6) +
        " km/h";
    }
    let labels = [
      actors[i][2],
      h.spell > 0 ? h.spell.toFixed(1) + " s" : actors[i][3],
      this.dash > 0
        ? this.dash.toFixed(1) + " s"
        : this.flight
          ? "Boost"
          : "Dash",
    ];
    [...$("abilities").children].forEach((b, j) => {
      if (b.lastChild.textContent !== labels[j])
        b.lastChild.textContent = labels[j];
    });
    let c = $("radar").getContext("2d");
    c.clearRect(0, 0, 240, 240);
    c.save();
    c.translate(120, 120);
    c.fillStyle = "#0a1017ac";
    c.strokeStyle = "#dfbc7e";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 115, 0, pi * 2);
    c.fill();
    c.stroke();
    c.clip();
    c.fillStyle = "#ffe8bb24";
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-103, -116);
    c.lineTo(103, -116);
    c.fill();
    c.fillStyle = "white";
    c.save();
    if (this.flight) c.rotate(this.yaw + 1.24 * this.viewMix - this.flight.yaw);
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(8, 7);
    c.lineTo(-8, 7);
    c.fill();
    c.restore();
    for (let u of this.ch ? [...this.units, this.door] : this.units) {
      if (u.hp <= 0) continue;
      let x = (u.x - p.x) * 3.7,
        z = (u.z - p.z) * 3.7,
        k = Math.min(1, 106 / Math.hypot(x, z));
      c.fillStyle =
        u === this.door
          ? "white"
          : u.boss
            ? "#ffdd42"
            : u.ally
              ? "#62c6ff"
              : "#ff5846";
      c.beginPath();
      c.arc(
        (x * co - z * sn) * k,
        (x * sn + z * co) * k,
        u.boss || u === this.door ? 8 : 5,
        0,
        7,
      );
      c.fill();
    }
    c.restore();
  }
}
