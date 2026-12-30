const $ = (id) => document.getElementById(id),
  ui = $("ui");
const actors = [
  [
    "Aldren",
    "Knight",
    "Greatsword",
    "Shield quake",
    "Strike a wide arc. Shield quake stuns nearby foes and restores health.",
    235,
    0xffbc63,
  ],
  [
    "Maera",
    "Ranger",
    "Longbow",
    "Arrow rain",
    "Pick off riders from afar. Call down a volley on a cluster of foes.",
    145,
    0xafffaf,
  ],
  [
    "Pyrren",
    "Flame dragon",
    "Fire breath",
    "Inferno",
    "Scorch a path through the ranks. Ignite the ground around your prey.",
    190,
    0xff5c17,
  ],
  [
    "Iskra",
    "Frost dragon",
    "Ice lance",
    "Deep freeze",
    "Slow an attacker with ice. Freeze an entire formation in place.",
    210,
    0x7bdfff,
  ],
  [
    "Vael",
    "Storm dragon",
    "Arc bolt",
    "Tempest",
    "Hit from a distance. Chain lightning through the five closest foes.",
    165,
    0xcf98ff,
  ],
];
const chapters = [
  [
    "I",
    "The Red Ford",
    "The Iron Regent has sent his cavalry to seize the grain road. Your oath binds two rival banners and three wild dragons. Break the charge before the riders reach the pass.",
    "Defeat three waves and bring down the Marshal.",
  ],
  [
    "II",
    "The Hollow Keep",
    "Beneath the northern fortress, a bell has sounded for the first time in a century. The risen host marches on the last refuge in the mountains. Hold the gate until the bell falls silent.",
    "Protect the gate through three waves and slay the Bellkeeper.",
  ],
];
function load(key, def) {
  try {
    return JSON.parse(localStorage.getItem("ao." + key)) ?? def;
  } catch {
    return def;
  }
}
function save(key, data) {
  try {
    localStorage.setItem("ao." + key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
let settings = load("options", {
    volume: 45,
    mute: false,
    quality: 1,
    easy: false,
  }),
  checkpoint = load("save", null),
  chapter = 0,
  hero = 0,
  practice = false,
  boon = 0,
  game = null,
  mode = "home",
  back = null;
const music = new Audio("art/march.mp3");
music.loop = true;
function volume() {
  music.volume = settings.mute ? 0 : settings.volume * 0.006;
  $("audio").innerHTML =
    '<svg><use href="#' +
    (settings.mute || !settings.volume ? "muted" : "sound") +
    '"/></svg>';
  $("audio").title = settings.mute ? "Enable sound" : "Mute sound";
  save("options", settings);
}
volume();
let ac;
function unlock() {
  if (!settings.mute) {
    music.play().catch(() => {});
    try {
      ac ??= new AudioContext();
      if (ac.state == "suspended") ac.resume();
    } catch {}
  }
}
document.addEventListener("pointerdown", unlock);
document.addEventListener("keydown", unlock);
function sound(kind) {
  if (!ac || settings.mute) return;
  let ctx = ac,
    t = ctx.currentTime,
    g = ctx.createGain(),
    o = ctx.createOscillator(),
    hit = kind !== "click",
    len = kind == "boom" ? 0.6 : hit ? 0.21 : 0.17;
  o.type = hit ? "triangle" : "sine";
  o.frequency.setValueAtTime(hit ? 170 : 600, t);
  o.frequency.exponentialRampToValueAtTime(hit ? 30 : 360, t + len);
  g.gain.setValueAtTime(settings.volume * (hit ? 0.004 : 0.0013), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g);
  g.connect(ctx.destination);
  o.start();
  o.stop(t + len);
  if (hit) {
    let n = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate),
      v = n.getChannelData(0);
    for (let i = 0; i < v.length; i++) v[i] = Math.random() - 0.5;
    let a = ctx.createBufferSource(),
      f = ctx.createBiquadFilter();
    a.buffer = n;
    f.frequency.value = kind == "boom" ? 650 : 2300;
    a.connect(f);
    f.connect(g);
    a.start();
  }
}
$("audio").onclick = () => {
  settings.mute = !settings.mute;
  if (!settings.volume) settings.volume = 45;
  volume();
  unlock();
};
$("screen").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    $("screen").title = "Use browser full screen (F11)";
    $("screen").innerHTML = "F11";
  }
};
$("pauseBtn").onclick = () => pause();
const rule = '<div class="ornament"><i class="gem"></i></div>';
let actions = [],
  focus = -1;
function btn(label, fn, cls = "") {
  return (
    '<button class="' +
    cls +
    '" data-id="' +
    (actions.push(fn) - 1) +
    '">' +
    label +
    "</button>"
  );
}
function page(name, prev) {
  mode = name;
  back = prev;
  focus = -1;
  actions = [];
  ui.className = name == "home" || name == "battle" ? "" : "overlay";
  $("hud").hidden = $("pauseBtn").hidden = name != "battle";
  $("screen").hidden = false;
  ui.innerHTML = "";
  ui.scrollTop = 0;
}
function panel(tag, title, body, wide = false) {
  ui.innerHTML =
    '<section class="panel ' +
    (wide ? "" : "small") +
    '"><div class="eyebrow">' +
    tag +
    "</div><h2>" +
    title +
    "</h2>" +
    rule +
    body +
    (back ? btn("Back", back, "back") : "") +
    "</section>";
}
ui.onclick = (e) => {
  let b = e.target.closest("[data-id]");
  if (b) {
    sound("click");
    actions[b.dataset.id]();
  }
};
function home() {
  if (game) {
    game.destroy();
    game = null;
  }
  document.body.className = "";
  page("home");
  ui.innerHTML =
    '<div class="title"><svg class="crest"><use href="#crest"/></svg><h1><span>Ashen</span><span>Oath</span></h1>' +
    rule +
    '<nav class="menu">' +
    (checkpoint ? btn("Continue", resumeSave, "action") : "") +
    btn("New Campaign", newGame, checkpoint ? "" : "action") +
    btn("Battle Select", battles) +
    btn("How to Play", () => help(home)) +
    btn("Settings", () => options(home)) +
    '</nav></div><div class="foot version">v1.2</div><div class="foot hint"><kbd>↑ ↓</kbd><span>Navigate</span><kbd>Enter</kbd> Select</div>';
}
function newGame() {
  practice = false;
  chapter = 0;
  hero = 0;
  boon = 0;
  brief();
}
function resumeSave() {
  practice = false;
  ({ chapter, hero, boon } = checkpoint);
  brief();
}
function battles() {
  page("select", home);
  panel(
    "Single battle",
    "Battle Select",
    '<p>Practice either battle without changing your campaign.</p><div class="choices">' +
      chapters
        .map((c, i) =>
          btn(
            "<small>Battle " + c[0] + "</small><h3>" + c[1] + "</h3>" + c[3],
            () => {
              practice = true;
              chapter = i;
              hero = 0;
              boon = 0;
              brief();
            },
            "choice " + (i ? "winter" : "fire"),
          ),
        )
        .join("") +
      "</div>",
    true,
  );
}
function brief() {
  let c = chapters[chapter];
  page("brief", practice ? battles : home);
  panel(
    (practice ? "Single battle" : "Campaign") +
      " &nbsp; / &nbsp; Chapter " +
      c[0],
    c[1],
    "<p>" +
      c[2] +
      '</p><p style="color:var(--g)">' +
      c[3] +
      "</p>" +
      btn("Choose fighter", roster, "action"),
  );
}
function roster() {
  page("roster", brief);
  panel(
    "Chapter " +
      chapters[chapter][0] +
      " &nbsp; / &nbsp; " +
      chapters[chapter][1],
    "Choose your fighter",
    '<div class="roster">' +
      actors
        .map((a, i) =>
          btn(
            '<img alt="" src="art/' +
              i +
              '.webp"><span><b class="name">' +
              a[0] +
              "</b><small>" +
              a[1] +
              "</small></span>",
            () => pick(i),
            "card",
          ),
        )
        .join("") +
      '</div><div class="details" id="info"></div>' +
      btn("Enter Battle", start, "action") +
      (!practice && checkpoint && checkpoint.chapter === 1 && !chapter
        ? "<p>Entering replaces your current campaign checkpoint.</p>"
        : ""),
    true,
  );
  pick(hero);
}
function pick(i) {
  hero = i;
  let a = actors[i];
  ui.querySelectorAll(".card").forEach((b, j) =>
    b.classList.toggle("active", j === i),
  );
  $("info").innerHTML =
    "<b>" +
    a[2] +
    " &nbsp; ◆ &nbsp; " +
    a[3] +
    '</b><div style="margin-top:6px">' +
    a[4] +
    "</div>";
}
function help(prev) {
  page("help", prev);
  panel(
    "Field manual",
    "How to Play",
    [
      ["On foot", "W A S D &nbsp; or &nbsp; joystick"],
      ["Fly", "W accelerate · S brake · A / D bank"],
      ["Altitude", "E climb · Q dive · release to level"],
      ["Camera", "Drag · Q / E on foot · V side view in flight"],
      ["Attack marked foe", "Hold Space or Attack"],
      ["Special ability", "F &nbsp; / &nbsp; blue bar"],
      ["Dash / boost", "Shift &nbsp; / &nbsp; evade hits"],
      ["Switch fighter", "1 – 5 &nbsp; or portrait"],
      ["Pause", "Esc / P"],
    ]
      .map(
        (a) =>
          '<div class="row"><span>' +
          a[0] +
          "</span><span>" +
          a[1] +
          "</span></div>",
      )
      .join("") +
      "<p>Red marks foes, gold marks the boss and blue marks allies. Approach a foe until the targeting ring turns gold. Dragons glide before hovering. Fly toward a foe to favour it, then hold Space to attack. Switch between dragons to carry your speed and height across. Evade red circles before the volley lands. Clearing a wave grants 7% more damage and restores 20 HP. Each fighter has separate health and recovers while resting. If all five fall, the battle is lost.</p>",
  );
}
function options(prev) {
  page("settings", prev);
  panel(
    "Preferences",
    "Settings",
    '<div class="row">Sound volume<input aria-label="Sound volume" type="range" value="' +
      settings.volume +
      '" id="vol"></div><div class="row">Difficulty' +
      btn(settings.easy ? "Story" : "Standard", () => {
        settings.easy = !settings.easy;
        volume();
        options(prev);
      }) +
      '</div><div class="row">Graphics' +
      btn(settings.quality ? "High" : "Performance", () => {
        settings.quality ^= 1;
        volume();
        game?.resize();
        options(prev);
      }) +
      "</div>" +
      btn(
        "Lighting & water",
        () => visualSettings(() => options(prev)),
        "fx-link",
      ) +
      "<p>Story reduces incoming damage. Performance lowers resolution and disables the most demanding effects.</p>",
  );
  $("vol").oninput = (e) => {
    settings.volume = +e.target.value;
    settings.mute = !settings.volume;
    volume();
    unlock();
  };
}
function start() {
  if (game) {
    game.destroy();
    game = null;
  }
  page("battle", pause);
  document.body.className = "playing";
  try {
    game = new Battle(chapter, hero, boon);
    document.activeElement?.blur();
    if (!practice) {
      checkpoint = { chapter, hero, boon };
      save("save", checkpoint);
    }
    game.run();
  } catch (err) {
    console.error(err);
    page("error", home);
    panel(
      "Renderer",
      "Could not start",
      "<p>" +
        err.message +
        "</p><p>Try a recent version of Chrome, Edge or Firefox.</p>",
    );
  }
}
function pause() {
  if (mode != "battle") return;
  game.halt();
  page("paused", resume);
  panel(
    chapters[chapter][1],
    "Paused",
    '<nav class="menu">' +
      btn("Resume", resume, "action") +
      btn("How to Play", () => help(pauseMenu)) +
      btn("Settings", () => options(pauseMenu)) +
      btn("Restart Battle", start) +
      btn("Main Menu", home) +
      "</nav>",
  );
  ui.querySelector(".back").hidden = true;
}
function pauseMenu() {
  mode = "battle";
  pause();
}
function resume() {
  page("battle", pause);
  game.run();
}
function finish(win, score) {
  game.halt();
  hero = game.index;
  page("result", home);
  let next = win && !chapter && !practice;
  if (win && chapter && !practice) {
    checkpoint = null;
    save("save", null);
  }
  let body =
    "<p>" +
    (win
      ? chapter
        ? "The bell cracks. Dawn spills through the gate, and the risen host crumbles into snow."
        : "The Marshal falls. The grain road is open, but a messenger from the north brings a shard of frozen bronze."
      : game.gate <= 0
        ? "The northern gate has fallen. Intercept the wraiths before they reach it."
        : "Your company has fallen. Switch fighters early to give the wounded time to recover.") +
    "</p><small>" +
    score +
    " foes defeated</small>";
  if (next) {
    body +=
      '<p>Choose a blessing for the northern march.</p><div class="choices">' +
      ["Oath of Iron", "Oath of Fire"]
        .map((n, i) =>
          btn(
            "<h3>" +
              n +
              "</h3>" +
              (i
                ? "All attacks deal 25% more damage."
                : "All fighters gain 35% more health."),
            () => {
              boon = i + 1;
              chapter = 1;
              checkpoint = { chapter, hero, boon };
              save("save", checkpoint);
              brief();
            },
            "choice",
          ),
        )
        .join("") +
      "</div>";
  } else
    body +=
      '<div style="margin:25px">' +
      btn(
        win ? "Battle Select" : "Try Again",
        win ? battles : start,
        "action",
      ) +
      "</div>";
  panel(
    chapters[chapter][1],
    win ? (chapter && !practice ? "Oath Fulfilled" : "Victory") : "Defeat",
    body,
    next,
  );
  ui.querySelector(".back").textContent = "Main Menu";
}
window.addEventListener("keydown", (e) => {
  if (mode == "battle") {
    if (!e.repeat && ["Escape", "KeyP"].includes(e.code)) pause();
    return;
  }
  if (e.key == "Escape") {
    if (!e.repeat) back?.();
    return;
  }
  if (e.target.tagName == "INPUT") return;
  let bs = [...ui.querySelectorAll("button:not(:disabled):not([hidden])")];
  if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    let d = /Down|Right/.test(e.key) ? 1 : -1;
    focus =
      focus < 0
        ? d > 0
          ? 0
          : bs.length - 1
        : (focus + d + bs.length) % bs.length;
    bs[focus]?.focus();
    if (bs[focus]?.classList.contains("card")) pick(focus);
  }
  if (
    e.key == "Enter" &&
    mode === "roster" &&
    document.activeElement.classList.contains("card")
  ) {
    e.preventDefault();
    start();
    return;
  }
  if (e.key == "Enter" && document.activeElement.tagName != "BUTTON") {
    e.preventDefault();
    bs[0]?.click();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    pause();
    music.pause();
  } else unlock();
});
window.addEventListener("blur", () => {
  if (mode == "battle") pause();
});
home();
// Ambient cinders, kept independent from the WebGL scene.
const emb = $("sparks"),
  ctx = emb.getContext("2d"),
  dust = Array.from({ length: 95 }, () => [
    Math.random(),
    Math.random(),
    Math.random(),
    Math.random() * 6,
  ]);
function embers(t) {
  if (!game && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
    if (emb.width != innerWidth || emb.height != innerHeight) {
      emb.width = innerWidth;
      emb.height = innerHeight;
    }
    ctx.clearRect(0, 0, emb.width, emb.height);
    ctx.shadowColor = "#ff5a08";
    ctx.shadowBlur = 5;
    for (let p of dust) {
      let y = 1 - ((t * (0.000014 + p[2] * 0.00004) + p[1]) % 1),
        x = p[0] + Math.sin(t * 0.001 + p[3]) * 0.013 - 0.08 * (1 - y);
      ctx.fillStyle =
        "rgba(255,139,49," +
        Math.max(
          0,
          Math.sin(y * 3.14) * (0.55 + 0.4 * Math.sin(p[3] + t * 0.003)),
        ) +
        ")";
      ctx.fillRect(x * emb.width, y * emb.height, 1 + p[2], 1 + 3 * p[2]);
    }
  }
  requestAnimationFrame(embers);
}
requestAnimationFrame(embers);

function visualSettings(prev) {
  page("lighting", prev);
  const descriptions = {
    reflections: "Planar reflections",
    fog: "Volumetric fog",
    bloom: "Emissive bloom",
    occlusion: "Ambient occlusion",
    scattering: "Subsurface scattering",
    rim: "Fresnel rim light",
    caustics: "Water caustics",
    shadows: "Soft sun shadows",
  };
  const highOnly = ["reflections", "fog", "bloom", "shadows"];
  const label = (key) =>
    !settings.quality && highOnly.includes(key)
      ? "High only"
      : RenderKit.enabled(key)
        ? "On"
        : "Off";
  let show = () => {
    save("options", settings);
    if (game) {
      game.resize();
      game.draw(0);
    }
    for (const b of ui.querySelectorAll(".fx-switch")) {
      const key = b.dataset.key;
      b.querySelector("b").textContent = label(key);
      b.setAttribute("aria-pressed", label(key) === "On");
    }
    $("exposure").value = Math.round((settings.exposure ?? 1.03) * 100);
    $("exposureValue").textContent = (settings.exposure ?? 1.03).toFixed(2);
  };
  const keys = RenderKit.flags;
  const switches = keys
    .map((key) =>
      btn(
        "<span>" + descriptions[key] + "</span><b>" + label(key) + "</b>",
        () => {
          if (!settings.quality && highOnly.includes(key)) return;
          settings[key] = !RenderKit.enabled(key);
          show();
        },
        "fx-switch",
      ),
    )
    .join("");
  panel(
    game
      ? game.pipeline
        ? game.pipeline.hdr
          ? "WebGL 2 • HDR"
          : "WebGL 2"
        : "CPU • simplified effects"
      : "Graphics • " + (settings.quality ? "High" : "Performance"),
    "Lighting & water",
    '<div class="fx-grid">' +
      switches +
      "</div>" +
      '<label class="row">Exposure<input id="exposure" type="range" min="55" max="165" step="1"><output id="exposureValue"></output></label>' +
      "<p>Water effects appear at the Red Ford. " +
      (settings.quality
        ? "Normal and roughness maps are always active."
        : "Select High in Settings to enable all effects.") +
      "</p>" +
      btn(
        "Reset lighting",
        () => {
          for (const k of keys) delete settings[k];
          delete settings.exposure;
          show();
        },
        "fx-reset",
      ),
  );
  ui.classList.add("fx-menu");
  [...ui.querySelectorAll(".fx-switch")].forEach((b, i) => {
    b.dataset.key = keys[i];
    if (label(keys[i]) === "High only") b.disabled = true;
  });
  $("exposure").oninput = (e) => {
    settings.exposure = e.target.value / 100;
    show();
  };
  show();
}
