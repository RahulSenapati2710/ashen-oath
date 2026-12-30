# Ashen Oath

**A single-player, 3D dragon-combat RPG for the browser** · v1.2 · Created by [Rahul Senapati](https://github.com/RahulSenapati2710)

![Ashen Oath cover art](dist/art/oath.webp)

I wanted to capture the scale of a *Game of Thrones* cavalry charge from both sides of the battlefield. In **Ashen Oath**, you can meet the charge on foot, switch to a dragon, climb above the riders and bank into a fire attack, all in one continuous fight. The five fighters, two battles and story are original to this game.

[**Play Ashen Oath**](https://ashen-oath-mu.vercel.app/) · [Alternate link](https://ashen-oath-dragonbound-2710.usefulmacaw512.chatgpt.site) · [Play locally](#play-locally) · [Controls](#controls) · [How I built it](#how-i-built-it) · [Developer notes](HANDOFF.md)

## Play locally

1. Choose **Code → Download ZIP** on GitHub and extract the archive.
2. Open **`dist/index.html`** in a recent desktop browser. All runtime assets are included, so you can play offline.
3. Choose **New Campaign** for the story or **Battle Select** to practise either chapter without changing your campaign save.

**Try this first** — Pick **The Red Ford → Pyrren**. Hold **W** and ease into a turn with **A** or **D**. Climb with **E**, release to level out, then tap **V** for a side view. When the targeting ring turns gold, hold **Space** to breathe fire or use **F** for Inferno.

## The campaign

| Chapter | Objective | Main threat |
| --- | --- | --- |
| I · The Red Ford | Hold the grain road through three waves of cavalry and infantry. | Dodge arrow volleys and defeat the Marshal. |
| II · The Hollow Keep | Protect the northern gate from the risen host. | Intercept attackers near the gate, evade falling ice and stop the Bellkeeper. |

Between battles, choose **Iron** for 35% more health or **Fire** for 25% more damage. Each fighter has a separate health pool and special cooldown. Injured fighters recover while resting, so switching at the right time can save a run.

## Choose a fighter

| <img src="dist/art/0.webp" width="115" alt="Aldren"> | <img src="dist/art/1.webp" width="115" alt="Maera"> | <img src="dist/art/2.webp" width="115" alt="Pyrren"> | <img src="dist/art/3.webp" width="115" alt="Iskra"> | <img src="dist/art/4.webp" width="115" alt="Vael"> |
| :---: | :---: | :---: | :---: | :---: |
| **1 · Aldren** | **2 · Maera** | **3 · Pyrren** | **4 · Iskra** | **5 · Vael** |
| Knight | Ranger | Flame dragon | Frost dragon | Storm dragon |
| Greatsword | Longbow | Fire breath | Ice lance | Arc bolt |
| Shield quake | Arrow rain | Inferno | Deep freeze | Tempest |

The cover and portraits are illustrations. Combat uses animated 3D models constructed in JavaScript.

## Controls

| Input | On foot | In flight |
| --- | --- | --- |
| W / S | Move forward or back | Accelerate or brake to hover |
| A / D | Move left or right | Bank left or right |
| E / Q | Orbit the camera | Climb or dive |
| Drag | Turn the camera | Look around |
| V | — | Toggle chase and side views |
| Shift | Dash | Boost |
| Hold Space | Attack | Use the dragon's primary attack |
| F | Use special ability | Use special ability |
| 1–5 | Switch fighter | Switch fighter |
| Esc / P | Pause | Pause |

Dragons fly between **3 and 25 metres**. Switching between dragons preserves altitude, speed and heading. On touchscreens, use the joystick and hold **Climb** or **Dive**. Landscape orientation works best.

## How I built it

I used **HTML, CSS and vanilla JavaScript** with **Three.js r160** and **WebGL 2**. The game runs entirely in the browser. The `dist/` directory contains the editable game code and its assets, with no bundling step.

| System | Implementation |
| --- | --- |
| [Flight](dist/flight.js) | The controller smooths speed, turn rate, bank and vertical velocity. It integrates movement in steps of at most 1/120 second. Attacking turns the neck independently of the flight path. |
| [Combat](dist/battle.js) | Allied and enemy AI, target selection, damage, cooldowns, wave progression and the gate defence objective. |
| [Characters](dist/models.js) | Procedural 3D geometry, rigid mesh batching and animated joints for wings, jaws, tails, riders and horses. |
| [Terrain](dist/terrain.js) | Dry grass, a cloud panorama, animated banners, a river ford, snowy fortifications and distant reserve formations. |
| [Fire](dist/fire.js) | Reusable noise textures and overlapping sprites form a widening jet, a bright core, impact flames and smoke. The jet follows the animated mouth. |
| [Lighting and water](dist/rendering.js) | GLSL shaders, procedural noise, normal and roughness maps, ambient occlusion, soft directional shadows, approximate subsurface scattering, planar reflections, caustics, Fresnel rim lighting, volumetric fog, bloom and ACES filmic tone mapping. |
| [Software renderer](dist/software.js) | A CPU triangle rasterizer with its own depth buffer and simplified lighting for devices without WebGL 2. |
| [Menus and sound](dist/ui.js) | Web Audio combat effects, a looping soundtrack, touch controls and localStorage for settings and chapter checkpoints. |

**On an integrated GPU**, start with **Settings → Performance**. For individual adjustments, pause a battle and open **Settings → Lighting & water**. Reflections and volumetric fog are good places to start. The CPU fallback can run more slowly.

## Tools and AI assistance

I designed the battles, chose the visual references and directed the iterations on flight and combat. My AI assistants included **Astra**, **Gemini**, **ChatGPT** and **OpenAI Codex**. I used ChatGPT and Codex for implementation, debugging, browser playtesting and automated checks. Image generation supplied the cover, portraits, ground texture and cloud panorama. **Sound** generated the instrumental loop. The game runs locally without any AI service or API key.

## Development and tests

For more reliable checkpoint storage, use a local server. With Python 3 installed, run this from the repository root and open [localhost:8000](http://localhost:8000/).

```sh
python -m http.server 8000 --directory dist
```

For the development checks, install Node.js and run the following from the repository root.

```sh
npm ci
npm test
```

- [Flight tests](flight.test.cjs) compare flight paths across seven simulated update rates from 10 to 144 Hz and check banking, altitude limits, switching and flame behaviour.
- [Graphics tests](graphics.test.cjs) cover material data, render passes and CPU reflection output.
- [Combat simulations](sim.cjs) exercise both chapters with all five starting fighters and check defeat when the player stays idle.

See [HANDOFF.md](HANDOFF.md) for the project map, rendering details, known limits and next development tasks. The live game runs on Vercel. For a new deployment, [vercel.json](vercel.json) tells Vercel to serve `dist/` directly. You can also publish that directory to another static host. Campaign saves are stored in your browser and stay on the domain where you played.

### Continuing with another coding assistant

To work on the game with Astra, Gemini or another coding assistant, give it [the developer handoff](HANDOFF.md) alongside the source files. Ask it to run the tests before and after each change. For flight changes, check that switching dragons mid-turn preserves the heading and that fire still starts at the mouth in side view.

## Deploy a copy

- **Vercel** — Import this repository as a new project, keep the repository root selected and choose **Other** if asked for a framework. [vercel.json](vercel.json) serves `dist/` directly and skips the install and build steps.
- **Static hosting** — Upload the contents of `dist/` to a static host. For a manual deploy with [Vercel Drop](https://vercel.com/drop) or [Netlify Drop](https://app.netlify.com/drop), drag the `dist` folder onto the upload page.

No server keys, database or environment variables are required. Each site keeps its own local checkpoints.

## Credits

Ashen Oath is an independent project inspired by *Game of Thrones*. It is unaffiliated with HBO or the franchise's rights holders. The game includes [Three.js](dist/vendor/three.txt), [Cinzel](dist/vendor/cinzel.txt) and [Barlow](dist/vendor/barlow.txt) with their respective licences.
