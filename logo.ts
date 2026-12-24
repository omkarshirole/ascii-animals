/**
 * The logo: an ornamental tree in ASCII cells, moving in the wind.
 *
 * The drawing below is the tree itself. * leaves, # wood, o gold curls, ~ water; : ' and . are their
 * soft edges. Every frame each cell is drawn a little off its place: wood bends more the higher it is,
 * and leaves flutter on top of that. Light runs through the leaves with the wind and out along the
 * curls from the heart of the tree, the water ripples, and now and then a leaf comes down.
 */
const TREE = `

                 :***  **  ***:
             ::  ****: ** :****  ::
           ***** :*:  *##*  :*: *****
           **:: **:*  *##*  *:** ::**
       :**:::*oo '#   #''#   #' oo*:::**:
      ****:** oo  #'.o#  #o.'#  oo **:****
       ***''       #.o#..#o.#       ''***
   :**::**:.# . o.o####  ####o.o . #.:**::**:
   ***::*  o.## .o o###  ###o o. ##.o  *::***
   **::    .ooo#ooo ###..### ooo#ooo.    ::**
     :*:    oo..##oo'##  ##'oo##..oo    :*:
 ***:**     ..o  ##o ###### o##  o..     **:***
 ***  .o###'..    '##########'    ..'###o.  ***
 *****ooo '#####'   ########   '#####' ooo*****
    *: oo.    ####################    .oo :*
 **:**  .  '############'###########'  .  **:**
:**     #####'' .'####'##'####'. ''#####     **:
:*****##' ..o  ooo   ##'##'   ooo  o.. '##*****:
    :*:~~~o.o~~~.~    ##'#    ~.~~~o.o~~~:*:
  ***:     .          '##'          .     :***
  **     ~~~~~~~~~    #'##    ~~~~~~~~~     **
           ~~~~~~    '##'#'    ~~~~~~
                   ##########
                ################
              ##'  ##########  '##
                  #'  #  #  '#
                 ''   #  #   ''
`.slice(1, -1).split("\n");

const COLS = Math.max(...TREE.map((row) => row.length));
const ROWS = TREE.length;
/** Cell size in the drawing's own units, and room at the sides for leaves blown outward, in cells. */
const CW = 10;
const CH = 14;
const MARGIN = 2;
const WIDTH = (COLS + MARGIN * 2) * CW;
const HEIGHT = ROWS * CH;
/** Where the wood stops bending: the foot of the trunk. */
const FOOT = 20;
const FALLING = 3;

const WATER = "#5f93d8";

/** A colour at 0.7 to 1.5 of its own brightness, in twelve ready-made steps. */
const shades = (rgb: number[]) => Array.from({ length: 12 }, (_, i) => `rgb(${rgb.map((c) => Math.min(255, c * (0.7 + (i * 0.8) / 11)) | 0)})`);
const css = (set: string[], k: number) => set[Math.max(0, Math.min(11, Math.round(((k - 0.7) / 0.8) * 11)))];
const LEAF = shades([70, 200, 104]);
const WOOD = shades([176, 122, 72]);
const GOLD = shades([240, 197, 90]);
/** A fixed random number for each cell, so its glyph never flickers. */
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const pick = (set: string, n: number) => set[Math.floor(n * set.length)];

interface Cell {
  x: number;
  y: number;
  kind: string;
  n: number;
}
const CELLS: Cell[] = TREE.flatMap((row, y) => [...row].flatMap((kind, x) => (kind === " " ? [] : [{ x, y, kind, n: noise(x, y) }])));
const LEAVES = CELLS.filter((c) => c.kind === "*");

/** How far the wind pushes the wood at this height, in cells. */
function bend(y: number, t: number) {
  const height = Math.max(0, (FOOT - y) / FOOT);
  const gust = 0.65 + 0.35 * Math.sin(t * 0.37);
  return height ** 1.5 * gust * (0.7 * Math.sin(t * 1.3 - height) + 0.25 * Math.sin(t * 2.9));
}

function draw(g: CanvasRenderingContext2D, t: number) {
  g.clearRect(0, 0, WIDTH, HEIGHT);
  g.font = "700 12px 'Geist Mono', ui-monospace, Menlo, monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const cell = (x: number, y: number, glyph: string, fill: string | null, ink: string) => {
    const px = (x + MARGIN) * CW;
    const py = y * CH;
    if (fill) {
      g.fillStyle = fill;
      g.fillRect(px, py, CW - 1, CH - 1);
    }
    g.fillStyle = ink;
    g.fillText(glyph, px + CW / 2, py + CH / 2);
  };

  for (const { x, y, kind, n } of CELLS) {
    if (kind === "~") {
      const wave = Math.sin(x * 0.9 - t * 2.4 + y);
      cell(x, y + wave * 0.12, wave > 0 ? "~" : "-", null, WATER);
      continue;
    }
    const sway = bend(y, t);
    if (kind === "#" || kind === "'") {
      cell(x + sway, y, kind === "#" ? pick("#%8", n) : pick("':", n), kind === "#" ? css(WOOD, 0.88 + 0.24 * n) : null, kind === "#" ? "#40260f" : css(WOOD, 1.1));
    } else if (kind === "o" || kind === ".") {
      // A glow that starts at the heart of the tree and runs out along the curls.
      const out = Math.hypot(x - COLS / 2, (y - 10) * 1.4);
      const glow = 0.8 + 0.42 * Math.max(0, Math.sin(t * 1.9 - out * 0.29)) ** 3;
      cell(x + sway, y, kind === "o" ? pick("o*=", n) : ".", kind === "o" ? css(GOLD, glow) : null, kind === "o" ? "#5a3c08" : css(GOLD, glow));
    } else {
      // Leaves flutter a cluster at a time, and turn their pale side up as the wind crosses them.
      const flutter = Math.sin(t * 3.1 + x * 0.6 + y * 0.9);
      const light = 0.85 + 0.25 * n + 0.4 * Math.max(0, Math.sin(t * 1.3 - x * 0.16 + y * 0.09)) ** 4;
      const solid = kind === "*";
      cell(x + sway + flutter * 0.24, y + flutter * 0.1, solid ? pick("*%&+", n) : pick(":;'", n), solid ? css(LEAF, light) : null, solid ? "#14491f" : css(LEAF, light));
    }
  }

  // Falling leaves: each lets go somewhere new every time round.
  for (let i = 0; i < FALLING; i++) {
    const clock = t / 7 + i / FALLING;
    const q = clock % 1;
    const from = LEAVES[Math.floor(noise(i, Math.floor(clock)) * LEAVES.length)];
    const y = from.y + (ROWS - 2 - from.y) * q;
    g.globalAlpha = Math.min(1, q * 8, (1 - q) * 4);
    cell(from.x + Math.sin(q * 11 + i) * 1.4, y, q * 9 % 1 < 0.5 ? "*" : "%", css(LEAF, 1.25), "#14491f");
    g.globalAlpha = 1;
  }
}

/** Draw the tree on this canvas and keep it moving, unless someone's system asks for less motion. */
export function mountLogo(canvas: HTMLCanvasElement) {
  const g = canvas.getContext("2d")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let last = 0;

  const paint = (now: number) => {
    const k = canvas.width / WIDTH;
    g.setTransform(k, 0, 0, k, 0, 0);
    draw(g, still.matches ? 0 : now / 1000);
  };
  const frame = (now: number) => {
    if (still.matches) return paint(0);
    requestAnimationFrame(frame);
    // 20 a second is plenty at this size, and leaves the rest to the animals.
    if (now - last < 48 || canvas.width === 0) return;
    last = now;
    paint(now);
  };

  new ResizeObserver(([entry]) => {
    const { width } = entry.contentRect;
    canvas.width = Math.round(width * Math.min(devicePixelRatio || 1, 2));
    canvas.height = Math.round((canvas.width * HEIGHT) / WIDTH);
    paint(performance.now());
  }).observe(canvas);
  still.addEventListener("change", () => requestAnimationFrame(frame));
  requestAnimationFrame(frame);
}
