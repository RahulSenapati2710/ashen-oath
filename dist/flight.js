// Heading is continuous in radians. Positive yaw turns the nose left from -Z.
// Substeps bound integration error when rendering on slower devices.
const Flight = {
  start(yaw) {
    return { yaw, bank: 0, turn: 0, speed: 0, alt: 5, climb: 0, pitch: 0 };
  },
  step(f, p, x, z, lift, boost, dt, south = 30) {
    const count = Math.max(1, Math.ceil(dt * 120)),
      step = dt / count;
    const smooth = (value, goal, rate) =>
      value + (goal - value) * -Math.expm1(-rate * step);
    for (let j = 0; j < count; j++) {
      let steer = -clamp(x, -1, 1);
      let throttle = clamp(-z, 0, 1);
      let target = boost ? 22 : throttle * 12.8;
      const dx = -Math.sin(f.yaw),
        dz = -Math.cos(f.yaw);
      // Ease to a hover before a boundary. Banking away frees the throttle.
      const room = Math.min(
        dx > 0 ? (29 - p.x) / dx : dx < 0 ? (-29 - p.x) / dx : Infinity,
        dz > 0 ? (south - p.z) / dz : dz < 0 ? (-30 - p.z) / dz : Infinity,
      );
      target = Math.min(target, Math.max(0, room * 2.1));
      f.speed = smooth(
        f.speed,
        target,
        z > 0.05 ? 6 : room < 6 ? 5.5 : boost ? 7 : throttle ? 2.6 : 1.14,
      );
      f.turn = smooth(f.turn, steer * (1.89 - 0.025 * f.speed), 5.2);
      f.bank = smooth(
        f.bank,
        f.turn * (0.19 + 0.022 * Math.min(f.speed, 14)),
        6,
      );
      f.yaw += f.turn * step;
      f.climb = smooth(
        f.climb,
        clamp(lift * 8.5, (3 - f.alt) * 3, (25 - f.alt) * 3),
        lift ? 5 : 9,
      );
      f.alt = clamp(f.alt + step * f.climb, 3, 25);
      if (f.alt === 3 || f.alt === 25) f.climb = 0;
      f.pitch = smooth(f.pitch, Math.atan2(f.climb, 14 + f.speed * 0.6), 6);
      p.x = clamp(p.x - Math.sin(f.yaw) * f.speed * step, -29, 29);
      p.z = clamp(p.z - Math.cos(f.yaw) * f.speed * step, -30, south);
    }
  },
  aim(f, p, foes, range) {
    let best = null,
      score = Infinity;
    for (const v of foes) {
      const d = dist(p, v);
      const align =
        ((p.x - v.x) * Math.sin(f.yaw) + (p.z - v.z) * Math.cos(f.yaw)) /
        Math.max(d, 0.01);
      const cost = d * 0.55 + 13 * (1 - align) + (d > range ? 50 : 0);
      if (cost < score) {
        score = cost;
        best = v;
      }
    }
    return best;
  },
};
