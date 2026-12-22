# Credits and asset ledger

## Project assets

| Asset | Source | Author | License | Notes |
| --- | --- | --- | --- | --- |
| Game code, 3D geometry, track layouts, kart models, scenery, textures, particles | Created for this project | Slop Kart project | Project-local original work | Generated procedurally at runtime by code in `src/`; no external image, model, or font files are bundled. |
| UI styling and layout | Created for this project | Slop Kart project | Project-local original work | `src/style.css` |
| Engine audio, sound effects, background music | Created for this project | Slop Kart project | Project-local original work | Synthesized at runtime with the Web Audio API in `src/audio/audio.ts`. |
| `assets/icon.svg` | Pre-existing file supplied with the repository | Not recorded | Not recorded | Created outside this implementation; confirm provenance and license before redistribution. |
| Fonts | Operating system font stack (`Trebuchet MS`, `Segoe UI`, system-ui) | — | System fonts | No web fonts are downloaded or embedded. |

No characters, logos, track names, sounds, or UI from existing kart-racing games were copied. Track, kart, item, and character names are original to this project.

## Technical graphics references

These references informed the procedural graphics implementation; they are not bundled assets:

- [Three.js Color Management](https://threejs.org/manual/pages/color-management.html) — explicit sRGB output and color-texture guidance.
- [Three.js ShaderMaterial](https://threejs.org/docs/pages/ShaderMaterial.html) — the small GPU shader used for animated boost-pad stripes.
- [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) — shared procedural scenery geometry and draw-call guidance.
- [Three.js Shadows](https://threejs.org/manual/pages/shadows.html) — the cheap procedural contact shadow used when shadow maps are unavailable or disabled.

No external image, model, font, music, or sound asset was downloaded or added as part of this graphics pass.

## Build and runtime dependencies

| Package | Version | License | Use |
| --- | --- | --- | --- |
| [three](https://threejs.org/) | ^0.170.0 | MIT | WebGL 2 3D rendering |
| [vite](https://vite.dev/) | ^5.4.11 | MIT | Dev server and production build |
| [typescript](https://www.typescriptlang.org/) | ^5.6.3 | Apache-2.0 | Type checking |
| [vitest](https://vitest.dev/) | ^2.1.8 | MIT | Unit and headless simulation tests |
| [@types/three](https://www.npmjs.com/package/@types/three) | ^0.170.0 | MIT | TypeScript declarations for Three.js |

License texts are available in each package's distribution under `node_modules/`.
