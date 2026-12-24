# ASCII Animals

Animals drawn as ASCII on a canvas, crossing the screen along one course. Click the dragons and they breathe fire.

![Colourful ASCII dragons breathing fire](public/preview.png)

**[Open the live app](https://omkarshirole.github.io/ascii-animals/)**

Pick one from the row of animals in the top bar. Dark mode only, and each animal has its own colour:

| Animal | How it moves |
|---|---|
| Butterfly | blue morphos on migration: flutter, zigzag, glide with wings flat |
| Koi | lazy S-curves on bendy spines; kohaku, sanke, showa, ogon and chagoi; tap to drop food and koi close by swim over to eat |
| Jellyfish | bioluminescent magenta: each pulse lights the bell up, then the glow eases out; frilly twisting arms, marine snow (made for dark mode) |
| Dragonfly | emerald hawkers: hover, dart, cruise along for a while; white eyes with black pupils on the nearer ones, a striped green thorax, a dark body banded emerald, clear veined wings with a sweeping glint (made for dark mode) |
| Frog | spotted leopard frogs that sit, breathe and blink, then leap in an arc (bigger at the top), with a splash on landing |
| Crane | red-crowned, after the paintings: each flies its own way along the course, flapping at its own pace and gliding now and then (Folding flap in Tweaks for a slow downstroke and a quick, wrist-folding upstroke); broad white wings with splayed fingers and black secondaries, a red crown, dark eyes on the nearer ones |
| Crab | scuttle sideways in bursts, legs stepping, footprints in the sand; tap and they bolt away, claws up |
| Dragon | six colours and every size from hatchling to giant; click and the ones nearby turn their heads and breathe fire at the spot |

Everywhere:

- smaller ones are farther away: they move slower and fade into the background
- whoever leaves downstream comes back in upstream
- **click** to startle the ones nearby (each animal reacts its own way)
- the last animal picked is remembered between visits
- a liquid-glass chat input in the middle, a concept redesign after Dia's AI input (not affiliated with Dia):
  an ornate ASCII tree swaying in the wind (`logo.ts`) and a greeting by the time of day
  ("Still up, Omkar?" after 10pm) above it, then "Ask anything...",
  "Add tabs or files", voice and send (UI only: Enter fires a `chat:submit` event on the form with `{ text }`); the refraction
  uses an SVG filter in Chromium and falls back to frosted glass elsewhere
- a **Tweaks** panel (top right; on a phone, a sheet you can drag away): shared Movement and Look sliders plus each animal's own,
  saved per animal; double-click a label to reset it, **Copy** exports what you changed as JSON

## Run it

```sh
git clone https://github.com/omkarshirole/ascii-animals.git
cd ascii-animals
npm install && npm run dev
```

`?animal=koi` picks an animal, `?count=60` pins how many.

```ts
import { AnimalEngine } from "./src";

const engine = new AnimalEngine(canvas, { animal: "jellyfish", theme: "dark", tuning: { speed: 1.4 } });
engine.setAnimal("cranes");
engine.set("density", 2);
```

## How it's put together

- `src/flock.ts`: the world every animal shares (population, depth, the course, re-entry,
  startle, steering helpers) and the shared knobs
- `src/renderer.ts`: the ASCII renderer and the `Pen` animals draw with (supersampled
  silhouettes, line glyphs, dots, the trail)
- `src/animals/*.ts`: one file per animal: its behaviour, shape, paint and its own knobs
- `src/engine.ts`: the loop, resizing, input and switching animals
- `components/arc/`: the buttons and the animal bar, from [uiarc](https://uiarc.dev); `controls.tsx`
  mounts them into the page, and `page.css` themes them through their design tokens

The engine in `src/` has no dependencies. The page around it uses React and Motion for the uiarc controls.

## Accessibility

Controls work with a keyboard and have labels for screen readers. The interface follows your system
settings for reduced motion, reduced transparency and higher contrast. With reduced motion on, the
animals hold still.

## Deploying

Every push to `main` builds the site and publishes it to GitHub Pages
([.github/workflows/deploy.yml](.github/workflows/deploy.yml)).

## Credits

By [Omkar Shirole](https://github.com/omkarshirole). Based on ascii animals by drewdi, which is built
on the engine and renderer from [ascii-sharks](https://github.com/stackedlol/ascii-sharks).
[MIT](LICENSE)
