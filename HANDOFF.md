# Developer handoff

## Current scope

The playable prototype has two linked battles, practice mode, five playable forms, three waves per battle, a boss in each third wave, allied AI, a gate health objective, delayed area hazards, cooldowns, chapter checkpoints, a blessing choice and endings. No accounts, servers, multiplayer or open world. Dragons use banked flight, height control, a choice of two cameras and assisted targeting. The rider is visual. The player commands one fighter at a time.

## Project map

| File | Responsibility |
| --- | --- |
| dist/index.html | Canvas, HUD, icon symbols and script order |
| dist/style.css | Menus, field controls, responsive breakpoints |
| dist/ui.js | Character data, campaign state, local storage, music, sound effects and menus |
| dist/models.js | Procedural geometry, rigid mesh batching, animation joints for fighters, mounts and dragons |
| dist/terrain.js | Forts, ground, sky, fire, snow, fog, light and flags |
| dist/flight.js | Substepped heading, throttle, altitude, bank and aim selection |
| dist/fire.js | Reusable procedural sprite textures, mouth tracking and lingering impact plumes |
| dist/art/plains.js | Two WebP data URLs shared by both renderers for offline texture access |
| flight.test.cjs | Flight invariants, frame-rate comparison, dragon changes, neck continuity, damage and fire lifetimes |
| dist/battle.js | Main loop, party, targets, combat, waves, hazards, radar and victory |
| dist/rendering.js | Shared procedural maps, river, WebGL2 materials, render targets and shader passes |
| graphics.test.cjs | Material, preset, pass order and CPU image tests |
| dist/software.js | CPU fallback rasterizer using the same camera, poses and geometry |
| dist/art | Compressed original menu, portrait and music assets |
| sim.cjs | Seeded headless combat checks |

Open dist/index.html to play. Deploy the contents of dist on a static host. Scripts are classic scripts and must load in the order specified in index.html. To run developer checks, install Node.js, then run `npm ci` and `npm test` at the project root. No build step is necessary. To create another portable package, zip dist, README.md, HANDOFF.md, flight.test.cjs, graphics.test.cjs, sim.cjs and both package manifests together.

## State and conventions

- The negative Z axis is forward. One unit is about one metre. Models expose a pose(time, movement, attack) function. The attack argument follows a sine pulse.
- Actor order is Aldren, Maera, Pyrren, Iskra, Vael. Preserve this order in portraits, actor data, damage arrays, key bindings and test fixtures. The campaign uses zero-based indices.
- The active Battle owns its scene, renderer, input handlers and animation frame. halt freezes the simulation. destroy also cleans up the renderer and listeners.
- Local storage keys are ao.save for chapter, hero and boon, and ao.options for audio, graphics and Story difficulty. Practice does not overwrite the chapter. No per-frame game state is saved.
- The CPU renderer implements depth-tested triangles, simple shading and particles. It approximates terrain and lighting. GPU shaders, textures and shadows require separate browser QA. Any new skinned or texture-heavy model needs a low-detail CPU alternative.

## Version 1.2 flight and art

- Flight.step integrates at up to 1/120 s per substep. Positive yaw turns left. A turn changes heading continuously, with the angular rate reducing at speed. The camera follows on a separate spring-like exponential response. E and Q change vertical speed and release damps it toward zero. Height is limited to 3–25 m above the playfield datum. Dragon-to-dragon switching carries the entire state. The model applies a separate small visual wingbeat bob.
- Flight.aim prefers aligned opponents, prioritising those in horizontal range. It never writes yaw. Attacks tilt the neck independently. Archers can still hit at altitude with reduced damage. The marked volley is dangerous at any height. Side view rotates the camera only. Mouse drag temporarily adjusts the aerial view.
- DragonFire builds four reusable noise textures and pools sprites for the hot core, outer flame, additive glow and smoke. The beam origin follows the animated mouth in world space. Impact remnants are cosmetic. Damage occurs in Battle.strike. Firing toward open terrain does not spend the special cooldown.
- The warm map uses a dry grass tile and distant cloud panorama, six carts, animated flags and 438 low-detail reserve figures on High. These ranks are decorative and separate from the 32 active foes. Performance hides alternate ranks. Software rendering uses simplified sphere indices at distance, half-resolution terrain samples on larger displays and lower-frequency river reflections. Its mirror omits reserves.
- To replace the field or horizon images, edit the corresponding data URL in plainsArt. Use a seamless square image for the field and a 3-to-1 panoramic sky with the horizon roughly 83 percent down. Match the CPU and GPU longitude and elevation formulae in software.js and terrain.js.
- For a quick manual check, start the Red Ford with Pyrren, accelerate and bank, climb and release, switch to Iskra and back, then try V and F with a target in range. Check for a continuous neck and fire origin. Check the fortress wall at the south gate from low and high altitude in the Hollow Keep.

## Version 1.1 rendering

- The 256 × 256 tile uses seven octaves of periodic value noise. Central differences generate a tangent normal texture. The second texture packs local occlusion, roughness and noise in RGB. Non-colour data uses linear sampling. Terrain maps feed MeshStandardMaterial. Batched meshes carry a response attribute for metalness, thin tissue and emissive intensity.
- Wings and exposed skin use thickness-dependent coloured transmission with wrapped backlighting, a real-time approximation of subsurface scattering. The Fresnel rim term depends on the view angle and sun. Soft PCF directional shadows use a 1536-square shadow map.
- At the Red Ford, a mirrored camera draws a half-resolution reflection. The water hides itself, ground, grass and interface markers in that pass. Two moving normal samples distort the projective lookup. Animated cellular caustics illuminate the submerged riverbed. The CPU mirror reflects mesh geometry into a separate depth buffer.
- High renders scene colour and depth offscreen. EXT_color_buffer_float enables half-float HDR. Other WebGL2 devices use an 8-bit intermediate. Ten screen-space depth samples estimate ambient occlusion. The atmosphere integrates ten height- and noise-dependent steps per pixel using the directional shadow map. A quarter-resolution separable highlight blur adds bloom. The final pass applies Three.js ACES filmic tone mapping and sRGB conversion. Performance renders directly with ACES.
- Settings are stored in ao.options. The Light and water controls redraw a paused frame without stepping combat. The CPU path uses a fitted per-channel tone curve, analytic haze, projected soft character shadows and lower-cost surface and glow effects. It does not run GLSL.
- Keep the GLSL river profile in sync with RenderKit.ford and RenderKit.width. If changing the shader patches, verify against the pinned Three.js release before upgrading. Pipeline.dispose releases the textures and render targets when leaving a fight.

## Checks and limits

The graphics tests check the map ranges, wing masks and emission, the mirror camera and restoration, pass scheduling with a stub renderer and actual CPU colour-buffer differences with reflections enabled versus disabled. Both battles were checked in Chrome on the CPU path. The flight test compares the same control sequence at seven rates from 10 to 144 Hz. It also checks bounds, hover, banking, dragon changes, neck overlap, attack heading and sprite expiry. The WebGL2 shader sources expanded by Three.js were compiled and linked separately with OpenGL ES 3.2 on Mesa. Hardware rendering, frame rate and GPU appearance remain unverified.

The deterministic simulation plays both chapters starting with each fighter, then checks idle defeat in each. It expects 32 and 38 defeated opponents, respectively, and a breached gate in the second idle run. It drives the actual combat update with synthetic inputs and bypasses the browser UI. It does not measure rendering, controls, or checkpoint persistence.

Confirm WebGL2 on a physical GPU and touch layout on an actual phone before a broad release. Other current limits include simple contact-based melee, overlapping actors in packed formations, scenery without collision and camera occlusion near peripheral props.

## Suggested next work

1. Start with a GPU performance pass. Measure the final wave on integrated graphics at 1366 by 768. Check both quality settings, shadows, shader compilation and camera clearance at the gate. Keep the CPU fallback working.
2. For higher realism, build one original knight in Blender with rigged limbs and a cloth cape. Export a glTF model, map its animation clips to the existing pose contract, then add the horse and dragon rigs. Keep file-based offline play in mind when loading external assets.
3. For deeper flight, add landing and ground-target previews. Balance them with ranged enemy units and attack warnings. Recheck the gate objective with each dragon.
4. For a longer RPG, add separate chapter data, dialogue choices and a persistent skill tree. Version the save schema before adding fields and preserve practice isolation.

## Starter prompt for another agent

Read README.md and HANDOFF.md. Run npm ci and npm test. Play both chapters and inspect the rendering path on your machine. Improve the first outstanding milestone, preserve the controls and offline launch, rerun the checks and record what you verified. Use original or supplied art and audio.
