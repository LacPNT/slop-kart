# Slop Kart — Graphic Design and Image Processing with Code

**Reviewed:** 2026-12-22  
**Scope:** code-driven 2D/3D graphics design, asset processing, shaders, procedural art, and runtime rendering for the browser kart-racing project.

## 1. Executive direction

For this game, graphics should be designed as a small visual system rather than as a collection of unrelated models and effects. The strongest approach is:

- use low-poly geometry and a controlled color palette for the kart, road, scenery, and UI;
- use Three.js materials and lighting for the baseline look;
- use procedural geometry and instancing for repeated track decoration;
- use small, targeted shaders for water, boost trails, gradients, and animated surface effects;
- use image processing offline or during asset import, not every frame on the CPU;
- use glTF/GLB for authored 3D assets and keep a license/processing ledger;
- make quality settings change pixel ratio, shadows, effects, and scenery density.

This keeps the code readable and gives the game a consistent identity. It also avoids the common failure mode of adding expensive post-processing before the base geometry, colors, camera, and lighting already look good.

## 2. The graphics pipeline

```text
Art direction
    ↓
Primitive/procedural geometry + authored glTF assets
    ↓
Asset preprocessing: resize, compress, atlas, validate, record license
    ↓
Three.js scene graph: meshes, materials, lights, camera
    ↓
GPU rendering: vertex transforms, rasterization, fragment shading
    ↓
Optional effects: fog, particles, simple post-processing
    ↓
Canvas output + HTML/CSS interface
```

There are two different kinds of “processing” in this pipeline:

1. **Design-time processing:** create or transform meshes, textures, palettes, atlases, and exported files before the game runs.
2. **Runtime processing:** animate transforms, evaluate shaders, update particles, render shadows, and apply gameplay-driven visual changes.

Design-time work can be slower and more detailed. Runtime work must be bounded and predictable every frame.

## 3. Visual design system

### 3.1 Shape language

Use a deliberate shape vocabulary:

- rounded or chamfered kart bodies;
- chunky wheels and readable silhouettes;
- wide track borders and clear checkpoint gates;
- large, simple scenery props;
- exaggerated item icons and effects;
- no tiny detail that cannot be read from the follow camera.

The camera is far enough from the kart that silhouette, color blocking, and motion are more important than dense topology. A low-poly model with strong proportions will read better than a detailed model with weak contrast.

### 3.2 Palette

Define colors as named tokens instead of scattering hex values throughout the code:

```ts
export const palette = {
  sky: 0x8bd7ff,
  grass: 0x6fc36f,
  road: 0x343846,
  roadEdge: 0xffd166,
  kartPrimary: 0xef476f,
  kartSecondary: 0x118ab2,
  boost: 0xffc857,
  danger: 0xef476f,
  uiPanel: 0x132238,
} as const;
```

Use the same tokens for 3D materials, HTML/CSS UI, particles, minimap marks, and item icons. This makes a track theme coherent and allows a theme swap without rewriting the scene.

### 3.3 Contrast and legibility

The player must be able to distinguish road, off-road, hazards, pickups, opponents, and UI at speed. Use:

- high value contrast between road and road edge;
- a consistent outline, glow, or color rule for items;
- a distinct silhouette for the player's kart;
- UI labels that do not rely on color alone;
- reduced visual clutter near checkpoints and tight corners.

Test the game at the actual camera distance and at a reduced-effects setting. A prop that looks attractive in an editor may become noise during a race.

## 4. Geometry generation with code

### 4.1 When to use primitives

Use Three.js primitives for the prototype and for repeated scenery:

- `BoxGeometry` for barriers and signs;
- `CylinderGeometry` for tires, posts, and trees;
- `SphereGeometry` or low-segment variants for clouds and rocks;
- `PlaneGeometry` for decals, billboards, and ground patches;
- `TubeGeometry` sparingly for rails, pipes, and decorative curves.

Benefits are fast iteration, small source files, and easy parameterization. Primitive geometry is particularly useful for a first track because the track can be regenerated when the centerline changes.

### 4.2 Procedural road mesh

Given sampled centerline points `p[i]`, estimate a tangent and use a perpendicular vector on the XZ plane to produce left and right road-edge vertices:

```ts
const tangent = next.clone().sub(previous).normalize();
const side = new THREE.Vector3(-tangent.z, 0, tangent.x);

left.copy(center).addScaledVector(side, roadWidth / 2);
right.copy(center).addScaledVector(side, -roadWidth / 2);
```

Build two vertices per sample and connect adjacent samples into quads. Store UVs from accumulated track distance so road textures run consistently around corners. For a stylized game, a flat or gently banked road is easier to drive and easier to validate than a fully arbitrary terrain mesh.

### 4.3 Curves and sampling

Use a spline or a list of authored control points for the track centerline. Always sample it into a fixed ordered array for gameplay. The same samples should drive:

- road geometry;
- checkpoint gates;
- AI targets;
- respawn transforms;
- progress measurement;
- scenery placement.

Do not let the renderer create a “visual” curve that differs from the race logic's curve. That produces invisible shortcut bugs and mismatched AI behavior.

### 4.4 Repeated scenery and instancing

Three.js `InstancedMesh` is intended for many objects that share geometry and material but have different transforms, and it reduces draw calls. Use it for trees, lamps, rocks, hay bales, cheering signs, and repeated fence posts.

Example:

```ts
const mesh = new THREE.InstancedMesh(treeGeometry, treeMaterial, count);
const transform = new THREE.Object3D();

for (let i = 0; i < count; i++) {
  transform.position.set(x[i], y[i], z[i]);
  transform.rotation.y = rotation[i];
  transform.scale.setScalar(scale[i]);
  transform.updateMatrix();
  mesh.setMatrixAt(i, transform.matrix);
}

mesh.instanceMatrix.needsUpdate = true;
scene.add(mesh);
```

Use separate instanced groups for objects with different materials. A single large instanced object also has one bounding volume, so split distant scenery into sensible track sections if culling becomes important.

## 5. Materials, color, and lighting

### 5.1 Material selection

Start with the simplest material that communicates the surface:

| Use | Recommended starting material |
|---|---|
| Flat UI-like sign or unlit effect | `MeshBasicMaterial` |
| Kart, road, scenery with lighting | `MeshStandardMaterial` |
| Simple vertex-color stylized mesh | `MeshStandardMaterial` with vertex colors |
| Animated water/boost/gradient | `ShaderMaterial` or a material `onBeforeCompile` customization |
| Transparent particles | `SpriteMaterial` or a simple transparent mesh material |

`MeshStandardMaterial` supports physically based parameters such as base color, metalness, roughness, emissive color, normal maps, and displacement. Use those parameters artistically rather than aiming for photographic realism: painted plastic can have low metalness and moderate roughness; a metal rail can have higher metalness; rubber tires should be dark and rough.

### 5.2 Color management

Three.js documents that rendering and lighting calculations use a linear working color space while display images and color textures commonly use sRGB. Color textures should be explicitly marked as sRGB; data textures such as normal, roughness, and metallic maps should remain non-color data.

Practical rule:

```ts
const baseColor = await textureLoader.loadAsync('/assets/kart-basecolor.png');
baseColor.colorSpace = THREE.SRGBColorSpace;

const roughness = await textureLoader.loadAsync('/assets/kart-roughness.png');
roughness.colorSpace = THREE.NoColorSpace;
```

Incorrect color-space handling causes washed-out, too-dark, or inconsistent assets. Test a material under the same lighting used in the game, not only in an asset viewer.

### 5.3 Lighting recipe

For a colorful low-poly racer, start with:

- one hemisphere or ambient contribution for readable fill light;
- one directional key light for form and shadows;
- optional fog to separate distant scenery;
- a sky or environment color that supports the track palette;
- baked or fake contact shadows for important objects where dynamic shadows are too expensive.

Shadow maps render shadow-casting objects from each shadow-casting light's point of view. That means additional shadow lights and many shadow casters have a real render cost. Use one directional shadow light, a modest shadow-map size, and mark only important objects as shadow casters.

### 5.4 Fake shadows and stylization

Not every object needs a real shadow. A soft, transparent oval under each kart or large prop often communicates contact more cheaply. Use real shadows for the main kart, large track structures, or a single key landmark; use fake shadows for repeated scenery and effects.

## 6. Texture design and image processing

### 6.1 Texture roles

Separate texture types by meaning:

- **Base color/albedo:** visible color and patterns; usually sRGB.
- **Normal:** small surface direction changes; data texture.
- **Roughness:** reflection sharpness; usually grayscale data.
- **Metalness:** metal response; usually grayscale data.
- **Emission:** self-lit color and effects.
- **Occlusion:** baked contact darkening; data texture.
- **Mask/atlas:** packed channels for custom effects.

Do not place every possible map on every material. A simple stylized object may need only a base color and roughness value.

### 6.2 Texture sizing

Choose the smallest resolution that survives the final camera distance. A UI icon and a large road atlas do not need the same texture size. Prefer a consistent set such as 256, 512, or 1024 pixels, and avoid shipping a 4K texture for a prop occupying a few dozen screen pixels.

Power-of-two dimensions remain useful for predictable mipmapping and older constraints, although modern browsers support more flexible texture sizes. If a texture repeats or uses mipmaps, validate its dimensions and wrapping behavior on the target devices.

### 6.3 CPU image processing with Canvas

Canvas 2D's `getImageData()` returns pixel data for a rectangle, and `putImageData()` writes pixel data back. This is appropriate for offline or infrequent operations such as:

- palette conversion;
- generating a simple noise or checker texture;
- creating a kart-color preview;
- baking a small minimap;
- producing a texture atlas;
- converting a source image to grayscale or a mask.

It is usually a poor choice for a full-screen effect every frame because it moves a large pixel buffer through JavaScript. For runtime full-screen effects, prefer a fragment shader or a lower-resolution render target.

Example palette tinting for a small preview image:

```ts
function tintImage(image: HTMLImageElement, tint: [number, number, number]) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');

  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < pixels.data.length; i += 4) {
    const alpha = pixels.data[i + 3];
    if (alpha === 0) continue;
    pixels.data[i] = (pixels.data[i] * tint[0]) / 255;
    pixels.data[i + 1] = (pixels.data[i + 1] * tint[1]) / 255;
    pixels.data[i + 2] = (pixels.data[i + 2] * tint[2]) / 255;
  }

  ctx.putImageData(pixels, 0, 0);
  return canvas;
}
```

Cross-origin images need appropriate CORS headers before pixel reads are allowed. For project assets, keep processing local to the repository or process them in a build script so runtime behavior is predictable.

### 6.4 Texture atlases

A texture atlas combines several small images into one GPU texture. It can reduce material switches and draw calls, but it requires UV rectangles and padding between sprites to prevent bleeding when mipmaps are used. Use an atlas for repeated UI icons, billboards, or scenery decals; do not force unrelated high-resolution PBR maps into one atlas if it makes material management harder.

### 6.5 GPU-compressed textures

Khronos' KTX Artist Guide describes KTX 2.0/Basis Universal as a way to keep textures GPU-compressed after upload, reducing GPU memory use compared with formats that must be fully decompressed in GPU memory. This is valuable for a multi-track game with many textures, but it adds a preprocessing step and requires testing the loader and fallback path.

Recommended progression:

1. Start with PNG/JPEG/WebP and establish correct materials.
2. Measure download size and GPU memory pressure.
3. Add KTX2/Basis compression for large or repeated texture sets if profiling justifies it.
4. Keep a fallback or clearly report unsupported texture loading during development.

## 7. Shaders and coded visual effects

### 7.1 What shaders do

A vertex shader transforms vertices and can apply procedural displacement. A fragment shader runs for pixels covered by a primitive and determines their final color. Use shaders when the effect is naturally per-vertex or per-pixel and would be too expensive or awkward to reproduce by creating many JavaScript objects.

Good shader candidates for this game:

- animated water or lava color;
- boost-pad scrolling stripes;
- a kart boost glow;
- a soft dissolve or hit flash;
- a sky gradient;
- a stylized rim-light or fresnel-like edge;
- a low-cost color grading pass.

Bad first shader candidates:

- a fully custom physically based material for every mesh;
- complex procedural noise across the whole screen;
- multiple full-resolution post-processing passes before profiling;
- effects that obscure the road or cause motion discomfort.

### 7.2 Small shader example: scrolling boost pad

```glsl
// fragment shader idea; uniforms are supplied by Three.js
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;

void main() {
  float stripes = step(0.5, fract((vUv.x + vUv.y * 0.5) * 8.0 - uTime * 2.0));
  float glow = mix(0.35, 1.0, stripes);
  gl_FragColor = vec4(uColor * glow, 1.0);
}
```

Keep shader inputs explicit and expose quality switches. A reduced-effects mode can replace this with a static emissive material instead of trying to make the shader branch for every pixel.

### 7.3 Time and precision

Pass elapsed time as a uniform, but keep gameplay timing in the simulation. Visual effects can use smoothed or presentation time; item expiration, collision, and race state must not depend on shader time. Avoid unbounded time values if a shader accumulates precision problems; wrap long-running effect time with a modulus.

## 8. Asset formats and processing pipeline

### 8.1 glTF/GLB

Use glTF 2.0 or binary GLB as the primary authored 3D format. Khronos defines glTF materials around a metallic-roughness PBR model, which gives portable material intent across renderers. Three.js's color-management guidance also recommends glTF 2.0 for more reliable color-space information than older formats.

Use:

- `.glb` for a self-contained kart or prop;
- `.gltf` + `.bin` + textures when separate files are useful during iteration;
- `GLTFLoader` in the runtime;
- named nodes for wheels, exhaust, steering, and animated parts;
- a processing step that removes unused cameras/lights and verifies texture references.

### 8.2 Authoring-to-runtime checklist

For every external or authored model:

1. Set scale and forward direction consistently.
2. Apply transforms before export where appropriate.
3. Name important nodes predictably.
4. Check normals, tangents, UVs, and material assignments.
5. Reduce invisible back-side geometry.
6. Bake or simplify detail that does not matter at the game camera distance.
7. Export glTF/GLB.
8. Test in a glTF viewer and in the actual game lighting.
9. Compress geometry/textures only after the uncompressed asset is correct.
10. Record source, author, license, modifications, and processing commands.

### 8.3 Asset manifest

Keep an asset manifest in the project:

```ts
export type AssetRecord = {
  id: string;
  path: string;
  kind: 'model' | 'texture' | 'audio' | 'font';
  license: string;
  sourceUrl?: string;
  author?: string;
  attribution?: string;
  processedBy?: string;
};
```

This makes the final credits screen and future asset replacement much easier.

## 9. Runtime effects architecture

Keep gameplay, visual state, and rendering objects separate:

```text
Gameplay state: speed, drift, boost, hit, item, race progress
        ↓
Presentation state: wheel angle, body tilt, exhaust intensity, particles
        ↓
Three.js objects: meshes, materials, lights, sprites, shader uniforms
```

Example mapping:

```ts
kartVisual.body.rotation.z = THREE.MathUtils.lerp(
  kartVisual.body.rotation.z,
  -state.steer * 0.08,
  1 - Math.exp(-12 * delta),
);

boostMaterial.emissiveIntensity = state.isBoosting ? 3 : 0.4;
exhaustPool.setIntensity(state.boostStrength);
```

Use smoothing for presentation-only values such as body lean and camera lag. Do not smooth collision positions in a way that changes the authoritative physics state.

## 10. Camera and composition

The follow camera is part of graphic design, not just a technical accessory. It determines what the player can see and how the track reads.

Recommended camera behavior:

- follow behind and above the kart;
- look toward a point ahead of the kart, not directly at its origin;
- widen field of view slightly at high speed;
- damp position and rotation transitions;
- clamp camera height and distance on tight corners;
- avoid aggressive camera shake by default;
- provide reduced-effects and motion-comfort options.

The road should occupy enough of the screen to communicate upcoming turns. Decorative objects should frame the route, not hide it.

## 11. Performance model

### Main costs

1. Pixel cost: screen resolution, transparency, overdraw, post-processing.
2. Draw calls: separate meshes/materials and state changes.
3. Geometry: vertices, skinning, morphing, and repeated objects.
4. Shadows: shadow-casting lights and casters multiply rendering work.
5. JavaScript: allocations, scene traversal, object creation, and image-data copies.
6. Asset upload: texture decoding and GPU upload during a race.

### Optimization order

1. Profile the real build on reference devices.
2. Cap pixel ratio and remove unnecessary transparency.
3. Share materials and geometry.
4. Instance repeated scenery.
5. Reduce shadow casters and shadow-map size.
6. Pool particles and temporary objects.
7. Compress textures and models.
8. Add level-of-detail or scenery-density controls.
9. Add post-processing only if the base game remains within the frame budget.

Three.js's `InstancedMesh` documentation specifically identifies reduced draw calls as its purpose. Do not assume instancing fixes every problem: a large mesh can still be expensive, and one shared bounding volume can reduce culling quality. Measure after each change.

## 12. Quality settings design

```ts
type GraphicsQuality = 'low' | 'medium' | 'high';

type GraphicsSettings = {
  quality: GraphicsQuality;
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  sceneryDensity: number;
  particles: boolean;
  postProcessing: boolean;
  reducedEffects: boolean;
};
```

Suggested defaults:

| Setting | Low | Medium | High |
|---|---:|---:|---:|
| Pixel-ratio cap | 1 | 1.5 | 2 |
| Shadows | off or fake only | one key shadow | one key shadow, higher map |
| Scenery density | 40% | 75% | 100% |
| Particles | low | medium | high |
| Post-processing | off | limited | enabled if measured safe |

Let users change quality outside a race or apply changes at a safe boundary. Avoid rebuilding the whole scene every frame when a setting changes.

## 13. Recommended graphics milestones

### Graphics Gate A — readable prototype

- primitive kart and road;
- one palette;
- one directional light and ambient fill;
- follow camera;
- no custom shaders;
- stable resize and pixel-ratio cap.

### Graphics Gate B — designed track

- procedural road mesh;
- track-edge color system;
- checkpoint gates;
- instanced repeated scenery;
- fog or distance treatment;
- fake contact shadows.

### Graphics Gate C — authored asset support

- glTF/GLB loader;
- asset manifest and credits;
- kart material variants;
- texture sizing and color-space validation;
- loading/error UI.

### Graphics Gate D — effects

- boost material or particle effect;
- item pickup feedback;
- hit flash and shield feedback;
- optional water/lava/animated surface shader;
- reduced-effects replacements.

### Graphics Gate E — optimization and release

- instanced scenery;
- pooled particles;
- quality settings;
- compressed or optimized textures where justified;
- reference-device profiling;
- production build tested at the deployed path.

## 14. Common mistakes to avoid

- Mixing sRGB color textures with linear data maps.
- Using one large texture for every object in the game.
- Creating and destroying particles or meshes every frame.
- Giving every light a shadow map.
- Applying screen-space effects before the base scene is readable.
- Using CPU `getImageData()` for a full-screen per-frame filter.
- Using a visual curve different from the gameplay track curve.
- Letting procedural randomness change between runs without a seed.
- Loading large assets synchronously during a race.
- Importing “free” assets without recording the license.
- Making effects so bright or shaky that they hide the road.

## 15. Implementation checklist

- [ ] Define palette tokens and track themes.
- [ ] Choose a low-poly shape language and camera distance.
- [ ] Create a procedural track mesh from the same centerline used by race logic.
- [ ] Use shared materials and geometry for repeated props.
- [ ] Add `InstancedMesh` for trees, posts, rocks, or signs after the visual baseline works.
- [ ] Mark color textures as sRGB and data maps as non-color textures.
- [ ] Keep authored models in glTF/GLB and test them in the game lighting.
- [ ] Add an asset manifest and license ledger.
- [ ] Use Canvas 2D processing for small or offline transformations only.
- [ ] Use shaders for targeted GPU effects, not as a replacement for art direction.
- [ ] Add quality presets and reduced-effects mode.
- [ ] Profile draw calls, frame time, pixel ratio, shadows, and GPU memory pressure.
- [ ] Test the deployed build on the reference desktop and mobile devices.

## 16. Sources

Primary sources consulted on 2026-12-22:

1. [Three.js Color Management](https://threejs.org/manual/pages/color-management.html) — linear working color space, sRGB color textures, non-color data textures, and glTF color-space guidance.
2. [Three.js Textures](https://threejs.org/manual/pages/textures.html) — loading textures, texture atlases, mip levels, and texture cost considerations.
3. [Three.js Texture documentation](https://threejs.org/docs/pages/Texture) — texture color-space and immutable texture properties.
4. [Three.js MeshStandardMaterial documentation](https://threejs.org/docs/pages/MeshStandardMaterial.html) — standard/PBR material properties and map roles.
5. [Three.js Shadows](https://threejs.org/manual/pages/shadows.html) — shadow-map rendering cost and fake-shadow alternatives.
6. [Three.js InstancedMesh documentation](https://threejs.org/docs/pages/InstancedMesh.html) — instancing repeated geometry and reducing draw calls.
7. [Khronos glTF 2.0 specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) — glTF material model, texture color encoding, and PBR representation.
8. [Khronos PBR in glTF](https://www.khronos.org/gltf/pbr/) — base color, metalness, roughness, normals, emissive, and material interpretation.
9. [Khronos KTX Artist Guide](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md) — KTX2/Basis Universal texture compression and GPU-memory tradeoffs.
10. [MDN `getImageData()`](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/getImageData) — Canvas pixel access and cross-origin restrictions.
11. [MDN: Adding 2D content to a WebGL context](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/Tutorial/Adding_2D_content_to_a_WebGL_context) — vertex/fragment shader roles and GLSL execution.
12. [Three.js WebGPURenderer manual](https://threejs.org/manual/pages/webgpurenderer) — current WebGPU/WebGL2 fallback direction and shader tooling context.

## 17. Bottom line

Code should make the visual system more consistent and cheaper to maintain, not replace all design decisions with procedural noise. Establish the palette, silhouette, camera, road readability, and lighting first. Then use geometry generation, instancing, image processing, and shaders where each technique has a clear job. For Slop Kart, the best first graphics target is a colorful, low-poly, single-track scene that is readable at speed and can run with effects disabled on weaker devices.
