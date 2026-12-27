# Sara & Dalia — Interactive 3D Companion World

Status: implementation specification / isolated feature branch. This document does not claim that 3D models, animation assets, or a deployed experience already exist.

## Product goal
Add an opt-in, adult-only virtual environment for fictional AI characters Sara and Dalia. The uploaded bedroom image is the visual reference for the shared bedroom composition and two adult-looking fictional character archetypes. Preserve their visual identity consistently across views; do not represent them as real people or claim exact biometric identity matching.

## Experience
- Sara's private room and wardrobe.
- Dalia's private room and wardrobe.
- One shared bedroom where the user can summon Sara, Dalia, or both.
- Shared-room staging follows the reference: warm neutral palette, upholstered bed, natural window light, bedside lighting, calm modern decor, two characters seated and conversing.
- Each character has a persistent profile, appearance configuration, animation rig, outfit selection, and room location.
- Wardrobes use a catalog of permitted outerwear, homewear, and non-explicit underwear-style fashion. Clothing changes are outfit swaps over a clothed, non-explicit base character; no explicit nudity or sexual anatomical detail.
- Character age is fixed and visibly adult (25+); the +18 gate is a product access gate, not a bypass of content restrictions.

## Natural-language command system
Free text is interpreted as a request, never executed as source code. A parser returns a validated, typed action object. Only allowlisted actions reach the scene controller:
- move_to: move to a named safe point in the current room.
- sit, stand, turn, wave, look_at, walk_to_user.
- enter_room, leave_room, summon_character, dismiss_character.
- change_outfit: select an existing catalog outfit by stable ID.
- emote: a bounded non-explicit expression or gesture.
- speak: generate a conversational response; speech does not itself trigger scene actions.

Every action is validated against the current scene, character, allowed target points, and action schema. Reject unknown actions, code, URLs, shell commands, SQL, tool instructions, or requests to manipulate application state. If intent is ambiguous, ask a short clarification. Commands only control the fictional scene; they cannot send external messages, spend money, access customer data, or perform business operations. Any future external action requires a separate permissioned workflow and explicit user approval.

## Suggested typed action contract
```ts
type SceneAction =
  | { type: 'move_to'; character: 'sara' | 'dalia'; point: 'bed_left' | 'bed_right' | 'door' | 'wardrobe' | 'window' }
  | { type: 'sit' | 'stand' | 'turn' | 'wave' | 'walk_to_user'; character: 'sara' | 'dalia' }
  | { type: 'enter_room' | 'leave_room'; character: 'sara' | 'dalia'; room: 'sara_room' | 'dalia_room' | 'shared_room' }
  | { type: 'summon_character' | 'dismiss_character'; character: 'sara' | 'dalia'; room: 'shared_room' }
  | { type: 'change_outfit'; character: 'sara' | 'dalia'; outfitId: string }
  | { type: 'emote'; character: 'sara' | 'dalia'; emote: 'smile' | 'laugh' | 'nod' | 'surprised' | 'shy' };
```
The parser must produce JSON matching the schema; the scene controller independently validates it. Never eval, execute generated JavaScript, or dispatch arbitrary tool names from model output.

## Architecture plan
1. Keep the existing web app and chat APIs intact. Add a separate virtual-world route/module so existing Sara, Dalia, and trio chat flows are not regressed.
2. Build the scene with a real-time 3D renderer (Three.js/WebGL for the web client); do not fake a 3D feature with static portraits or CSS-only movement.
3. Use properly licensed, adult, fictional, rigged character assets with facial expression blendshapes, skeletal animation, and clothing meshes. The uploaded image is a look-and-composition reference; it is not a 3D asset.
4. Create three room scenes and persist only user-approved room/outfit preferences. Keep personal data isolated from company workspaces.
5. Add a command parser endpoint that returns schema-validated actions, then animate locally with bounded movement, collision checks, and safe scene coordinates.
6. Add a visible +18 access interstitial, privacy lock, and a clear fictional-AI disclosure.
7. Load large models lazily and provide a low-performance fallback for mobile devices. Keep existing text chat usable when WebGL or model assets are unavailable.

## Delivery phases and acceptance criteria
### Phase A — Scene shell
- New isolated route and navigation entry.
- +18 gate and privacy lock.
- Three room selector states and shared-room summon/dismiss controls.
- No production deployment.
### Phase B — Character assets
- Two distinct, consistently recognizable, clearly adult fictional characters.
- Rigged skeletons, facial expressions, idle/sit/stand/walk animations.
- Wardrobe catalog and stable outfit IDs.
- No placeholder portraits presented as completed 3D models.
### Phase C — Command execution
- Arabic natural-language intent parsing.
- Strict action schema validation and allowlist.
- Clear clarification for ambiguous commands.
- Tests prove arbitrary text/code cannot execute and scene commands cannot invoke external business actions.
### Phase D — QA
- Mobile WebGL performance checks and graceful fallback.
- Room transition, animation, wardrobe persistence, privacy-lock, and parser tests.
- Accessibility checks and security review.
- CI evidence before considering a pull request ready.

## Explicit non-goals
- No production deployment, merge, database migration, or secret changes as part of this initial branch.
- No arbitrary execution of whatever text the user types.
- No explicit sexual content or explicit nudity.
- No claim that photorealistic 3D characters or animation assets are already generated.