# Character GLB assets — Sara & Dalia

The runtime loader expects these two files:

- `sara.glb` → `/assets/characters/sara.glb`
- `dalia.glb` → `/assets/characters/dalia.glb`

## Approved candidate sources (CC0 1.0)

1. Sara candidate: [Woman Base Mesh — rigged GLB](https://grab3d.com/models/characters/woman-base-character/)
   - CC0 1.0, personal/commercial use, no attribution.
   - The publisher lists a separate rigged GLB with walk/run clips.
   - Approx. 12 MB rigged variant.
2. Dalia candidate: [Business Woman — rigged GLB](https://grab3d.com/models/characters/business-woman/)
   - CC0 1.0, personal/commercial use, no attribution.
   - The publisher lists a separate rigged GLB with walk/run clips.
   - Approx. 13 MB rigged variant.

The sources are distinct base characters, not claims of exact likeness to a real person. Both are intended to be styled as fictional adult characters.

## Required packaging checks

Before adding either binary to this repository:

1. Download the **Rigged** variant in GLB format from the source page.
2. Preserve the source-provided `LICENSE.txt` and `manifest.json` alongside the model under `assets/characters/licenses/`.
3. Verify that each GLB parses, has a skinned mesh and a non-empty skeleton, and includes at least one animation clip.
4. Optimize textures/meshes for mobile without removing skinning or animation tracks.
5. Test load time and memory on a real Android phone.

Do not rename a static GLB to these paths. The page's download metadata supplies the actual file URL; it must be downloaded and validated before this project claims the models are bundled.

## Runtime

`web/world.js` uses Three.js `GLTFLoader` and `AnimationMixer`, normalizes each character to 1.7 m, and uses embedded clips when present. Missing files are reported visibly; no primitive mannequin is substituted.
