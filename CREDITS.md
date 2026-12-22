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

## Build and runtime dependencies

| Package | Version | License | Use |
| --- | --- | --- | --- |
| [three](https://threejs.org/) | ^0.170.0 | MIT | WebGL 2 3D rendering |
| [vite](https://vite.dev/) | ^5.4.11 | MIT | Dev server and production build |
| [typescript](https://www.typescriptlang.org/) | ^5.6.3 | Apache-2.0 | Type checking |
| [vitest](https://vitest.dev/) | ^2.1.8 | MIT | Unit and headless simulation tests |
| [@types/three](https://www.npmjs.com/package/@types/three) | ^0.170.0 | MIT | TypeScript declarations for Three.js |

License texts are available in each package's distribution under `node_modules/`.
