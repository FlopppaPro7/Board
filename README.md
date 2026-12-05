# Board

A simple infinite whiteboard that runs in the browser. Plain HTML/CSS/JS, no build step — host the folder anywhere (Vercel, GitHub Pages) or open it from a local server.

## Features
- Tools: select/move, hand (pan), pen, eraser, line, arrow, rectangle, ellipse, text
- **Size** (select a shape → **Size ▾**): choose what the corner handles do — **Keep shape** (it grows and shrinks as it is)
  or **Stretch** (pull it any way, so an oval can become a circle; Shift swaps the two). With **click to a circle or square**
  on, a shape that is nearly round or square while you stretch or draw it becomes exactly round or square. Type the width
  and height (px, or m when Physics is on; in Keep shape the other side follows), or tap **Make circle** / **Make square**.
- **Snap to grid** (in **Background** or **Size ▾**): **1**, **0.5**, **0.25** or **0.1** of a grid square (1 square = 1 m =
  50 px, the physics scale). Shapes, lines and arrows start and end on the grid as you draw, moved things land with their
  top-left corner on it, and resizing goes in whole steps (Stretch snaps width and height, Keep shape snaps the longer side).
  The grid shows faintly while you drag (whole squares darker); background dots and lines sit on it. Hold Alt to drag freely.
- **Add-ons**: Chemistry, Chem+, Physics, Physics+, Math notes and Handwriting to text are off until you turn them on, so the board starts simple.
  Press **Add-ons** in the top bar (in TV mode: the puzzle-piece tab in the cube, or hold the board → **Add-ons…**) and
  flip the switches. Turning one on adds its buttons: Chemistry adds the Lab stamps and Molecules tools (and the Lab tab
  in TV mode) and the chemistry calculator; Chem+ (it turns Chemistry on too) adds the atom viewer and four calculator tabs; Physics adds the pendulum button among the tools; Physics+ (it turns Physics on too) adds exact numbers to the physics panel; Math notes adds **= Answer** for
  written math and the **Math** text style; Handwriting adds
  **To text** and **Train my handwriting…**. Turning one off only hides its buttons and keys: things already on the board
  keep working, and opening a board that uses an add-on that is off says where to turn it on. The choice is remembered.
- Color palettes (Default, Markers, Pastel, Neon, Earth, Grayscale, Chalk) + custom picker + **My colors**
- Per-page background color and pattern (none / dots / grid / lines)
- Pages strip: add, duplicate, reorder, clear, delete
- Save / open `.board` files (all pages in one file)
- **Chemistry**: Formula text (`H2O` → H₂O, `Fe^3+` / `Fe3+` → Fe³⁺, `->` → →, `<=>` → ⇌, `x^2` → x², `\Delta` → Δ, `CuSO4.5H2O` → CuSO₄·5H₂O)
  and Lab stamps (beaker, conical & round-bottom flask, test tube, measuring cylinder, funnel, Bunsen burner, burette,
  thermometer, retort stand, tripod, petri dish). Fill Light/Solid pours liquid in the current color.
- **Molecules / chem select** (Molecule tool, key **M**): tap the board and type a formula — `NH3`, `CH3COOH`, `C2H5OH`,
  `H2SO4`, `CO3^2-`, `NaCl`, `CuSO4.5H2O`, names like `water` or `baking soda`, even phone typing like `Ch3cooh`.
  It is drawn as a displayed formula: every atom and bond is its own piece. Already wrote `NH3` with the Text tool?
  Tap it with the Molecule tool and it turns into the molecule.
  - Tap an atom or bond to pick it, drag to move it, box-drag to pick several, double-tap = whole molecule
  - **Take out** pulls the picked atoms out into their own piece (its hydrogens come along)
  - Tap a picked bond again: single → double → triple. Pick two atoms + a bond button to join them (even across molecules)
  - Element buttons add a bonded atom (or **Change** the picked atoms), − / + charge, +H fills up hydrogens, −H removes them, Tidy redraws
  - Looks: Letters, Colors (element colours), Balls (ball-and-stick), Lone pairs (Lewis dots). Panel shows formula + molar mass
  - Equations work too: `N2 + 3H2 -> 2NH3` builds the molecules in a row
- **Mixing in glassware**: drop a molecule (or a formula text) into a beaker, flask or test tube and it reacts. The steps are
  written under it, e.g. `CH3COOH + H2O ⇌ CH3COO⁻ + H3O⁺`. Glassware with liquid in it counts as water.
  Acids/bases in water (strong and weak), neutralisation, salts dissolving into ions, precipitates (AgCl, Cu(OH)₂, PbI₂...),
  fizzing gases (CO₂, H₂, NH₃), metals with acid / water, displacement (Fe + Cu²⁺), burning, limewater test.
  Coloured ions tint the liquid (Cu²⁺ blue), solids settle at the bottom, gases bubble. Hold the glassware for:
  put a substance in, what is inside, universal indicator (pH colour), pour out as molecules, empty.
  With the glassware selected, the formula buttons in the panel put that substance straight in.
- **Reaction effects**: every mix plays out like the real thing, drawn simply. Drops splash in and crystals sink and
  dissolve. Colours swirl into the liquid (Cu²⁺ blue, indicator red/purple). CO₂ fizzes with a foamy head, and metals in
  acid stream H₂ bubbles and shrink away. Precipitates cloud up and settle, and neutralisation and H₂SO₄ + water steam.
  Sodium and potassium whizz round on the water with a yellow / lilac flame. H₂ + O₂ goes off with a flash, fireball, shock
  ring and sparks, and the glass shakes. Magnesium burns dazzling white and sulfur blue. Iron throws sparks, NH₃ + HCl
  makes white smoke, and H₂O₂ + MnO₂ foams out of the top (elephant's toothpaste). Zinc in copper sulfate gets a copper
  coat. Sounds (fizz, pop, bang, whoosh) are made on the fly.
  - **Flame test**: drop a formula like `NaCl`, `KCl`, `CuCl2`, `SrCl2` on a Bunsen burner to colour its flame.
- **Heating with the Bunsen burner**: put glassware just above a lit burner (on a tripod, or a test tube held at the
  flame's tip) and it heats up.
  - **Water**: shimmering streaks and tiny bubbles appear, then a rolling boil with steam at 100 °C. The level drops as
    it boils away, and when it is dry the salts are left as crystals (salt water → NaCl, copper sulfate → blue CuSO₄·5H₂O).
  - **Dry solids** keep getting hotter and break down at their own temperature. Baking soda gives off CO₂ and steam. Blue
    CuSO₄·5H₂O turns white, and green CuCO₃ turns black. KMnO₄ crackles out oxygen, and nitrates give brown NO₂. Iodine
    sublimes into purple vapour, NH₄Cl turns into white smoke, sugar chars black and limestone needs strong heat. Each
    one writes its equation (`2NaHCO3 —Δ→ Na2CO3 + H2O + CO2(g)`).
  - **Thermometer**: stand one in the glass to read the temperature. Off the heat, things cool back down.
  - **Burner menu**: hold the burner to light it, turn it off, or switch between the hot blue flame and the gentle
    yellow one (air hole shut).
  - Hold the glassware → **Play the reaction again ▶**. Effects and Sound can be turned off in the Lab stamps panel or that
    menu. Reduced-motion settings skip the flash and shake.
- **Math notes** (turn on **Math notes** in Add-ons): write math with the pen, select it (drag a box around it) and tap
  **= Answer** in the bar above it (or hold it → **= Answer the math**). The answer appears beside the `=` in orange, and a
  note says what it read. Nothing is worked out until you ask. Leave off the `=` and it adds `= answer` after your writing.
  No calculator box to type in.
  - It reads fractions written one above the other, powers written small and raised (`x²`, `2¹⁰`, `10⁻²⁴`), roots `√`,
    brackets (tall ones around fractions too: `(2 × 5 × 10² / 20)(1/2) =` → **25**),
    `× ÷ + −`, decimals and units: `5 cm × 1 m / 100 cm =` → **0.05 m**, `3 kg × 9.8 m/s² =` → **29.4 N**,
    `60 km / 2 h =` → **30 km/h**, `25 °C in K` → 298.15 K, `5 ft in cm`, `4/0 =` says it can't divide by zero.
  - **Solve formulas by hand**: write what you know, one per line, and ask for the rest with **?**, then select them all:
    `P = 2 atm`, `V = 5 L`, `T = 300 K`, `PV = nRT`, `n = ?` → **0.406 mol** (from PV = nRT). Lines you answered before
    count too: answer `x = 6` (it says *Noted*), then later select just `x + x =` → **12**. `n = ? mmol` gives it in mmol.
    It uses the formulas you wrote first, then ones it knows (PV = nRT, P₁V₁ = P₂V₂, n = m/M, c = n/V, q = mcΔT, ΔG = ΔH − TΔS,
    F = ma, v = d/t, …) and checks the units fit. `x² − 4 = 0` then `x = ?` → 2 or −2.
  - Typed text works the same way: select it → **= Answer**. Changed something? Select it and tap **= Answer** again: the
    new answer replaces the old one. Drag an answer and it stays where you put it; type over it and it is yours.
  - **Math** text style (next to Plain and Formula): `(1)/(2)` or `1/2` stand stacked, `x^2` rises, `√(x)` gets a root
    sign, brackets grow around fractions — `x = (−b + √(b^2 − 4ac))/(2a)`. **To text** on handwritten math makes Math text.
- **Atom shells (Bohr diagrams)** (Chemistry): hold the board → **Atom shells (Bohr)…** and type an element or ion (`Na`,
  `Cl-`, `Fe3+`, `O2-`), or hold a text like `Mg^2+` or a molecule. It draws the nucleus (symbol and protons) with the
  electrons on their shells — 2, 8, 8, 2 up to calcium, the real shells after that (Fe 2, 8, 14, 2; Cu 2, 8, 18, 1) —
  and ions in brackets with their charge (a positive ion loses its outer electrons first: Fe³⁺ 2, 8, 13). Hold it for
  **Next element**, **Lose / Gain an electron** and **Write its shells**.
- **Handwriting → text**: write an equation with the pen, then box it with the Molecule tool (or select the strokes and press
  **To text**). It becomes formula text: `C3H8 + O2 -> CO2 + H2O`, `H3PO4(aq) + H2O(l) ⇌ H2PO4⁻(aq) + H3O⁺(aq)`.
  It reads letters, numbers, subscripts, raised charges (`Fe³⁺`, `e⁻`), + → ⇌ ↑ ↓, brackets and the state symbols
  (s) (l) (g) (aq), printed or joined-up. Several lines at once are fine. It runs on the board itself (no internet needed).
  - It **learns your handwriting**: if a reading is wrong, hold it → **Fix the reading** (or double-tap it with Select) and
    type it right — the strokes of the characters you changed are kept as examples of how you write them. **Read as …**
    offers the next best readings. Learnt examples stay in this browser.
  - A **small neural network** (inknet.js) helps read each character. It was trained on over a million random
    computer-made scribbles (the stroke templates slanted, stretched, wobbled, strokes joined up or lifted, plus real
    handwriting) and now reads messy writing much better: on a test of 72 messy formulas it read 59 right instead of 40.
    Short formulas with one capital and a raised charge (`Fe³⁺`, `Mg²⁺`) also read right much more often.
    To train it again: `node tools/train-inknet.js` (writes inknet-weights.js; `--hold` reports how it reads real samples
    it has not seen).
  - **Handwriting training page** (hold the board → **Train my handwriting…**, or open `train.html`): it shows random
    things to write, like `100A`, `BC`, `H2SO4`, `Fe³⁺`, `NaCl(aq)` or `2H2 + O2 → 2H2O`, and says how it read them.
    Characters it reads wrongly become examples for the reader straight away, and every character you write is kept
    as a training sample. **Train on my writing** then trains the network further on your samples, in the browser
    (a few seconds), checking it still reads every other character. Modes: Mixed, Letters & numbers, Formulas, Ions,
    States, Equations, **Math** (`3+4=`, `x²`, stacked fractions, `P=2atm`, `n=?`…) and **My hardest** (the characters it
    gets wrong most). An open board picks up what it learned.
  - **It learns from every fix on the board too**: the characters you correct become samples, and a few seconds later the
    network trains on them quietly in the background (it keeps the new network only if it still reads everything else
    as well). It remembers which characters you get mixed up — `1 l I`, `0 O`, `x ×`, `2 z`, `5 S` — and leans towards what
    you usually mean, and practises those pairs harder. Each sample is also copied slanted and stretched, so a few fixes
    go a long way.
    **Back to the built-in network** and **Forget my handwriting** undo it.
  - Hold the text for **Balance the equation** (`C3H8 + O2 -> CO2 + H2O` → `C3H8 + 5O2 -> 3CO2 + 4H2O`, works with ions too),
    **Add states** (fills in the missing ones: water (l), gases (g), dissolved salts/acids/ions (aq), metals and
    precipitates (s)) and **Back to handwriting**.
- **Equation tools** (hold an equation): **Net ionic equation** (full ionic equation, net ionic equation and the spectator ions,
  e.g. `AgNO3 + NaCl -> AgCl + NaNO3` → `Ag⁺(aq) + Cl⁻(aq) → AgCl(s)`), **Amounts…** and, for ⇌, **Equilibrium constant K…**.
- **Chemistry calculator** (hold the board → Chemistry calculator, or the Calculator button in the Molecules panel / Lab tab).
  Every answer shows the working, and **Write on board** puts it on the board as formula text.
  - **Amounts**: give grams, moles, a solution (M + mL) or a gas volume for any substances in an equation → moles and masses
    of everything, the **limiting reagent**, what is left over, gas volumes at RTP and **% yield**.
  - **pH**: strong and weak acids and bases, salts (NH₄Cl, CH₃COONa, Na₂CO₃), amphoteric ions (HCO₃⁻), buffers
    (Henderson–Hasselbalch), H₂SO₄, H₃PO₄… The textbook working (Ka = x²/(c − x), √(Ka·c)…) plus the exact answer.
  - **K**: the Kc (and Kp) expression with units, Kc from equilibrium concentrations, and **ICE tables** (find the equilibrium
    concentrations from the starting ones and K).
  - **Formulas**: n = m/M, c = n/V, C₁V₁ = C₂V₂, PV = nRT, pH ↔ [H⁺] ↔ pOH ↔ [OH⁻], Ka ↔ pKa ↔ Kb ↔ pKb, Ksp ↔ solubility.
- **Titration**: pick what is in the flask and in the burette (e.g. 25.0 mL of 0.100 M CH₃COOH with 0.100 M NaOH) and the
  indicator (it suggests the right one). It sets up a burette over a conical flask and a **pH curve** that draws itself as you add:
  + drop, +0.5, +1, +5 mL or **Run** (slows to drop-by-drop near the end point and stops when the indicator changes colour).
  The liquid takes the indicator's colour (phenolphthalein, methyl orange, methyl red, bromothymol blue, litmus, universal).
  End points are marked on the curve; **Write result** writes the titre calculation (n = c × V, mole ratio, concentration).
  Hold any flask or beaker → **Titration…** to use it.
- **Chem+** (turn on **Chem+** in Add-ons): high school to university chemistry.
  - **Watch the atoms**: type a reaction (or hold an equation on the board → **Watch the atoms move…**, or the board menu →
    **Watch atoms react…**). It balances it, builds every molecule and animates it in three steps: the bonds that break flash
    red and let go, the atoms travel to where they end up (in a redox reaction the electrons e⁻ travel too, from the atoms that
    are oxidised to the ones that are reduced), and the new bonds glow green as they form. A list says what happens:
    "H moves from Cl to N (a proton transfer)", "Zn loses 2 e⁻ (oxidised, 0 → +2)", "NH₄⁺ forms (an ion)", bonds broken and
    made, and ΔH from bond enthalpies. Play / pause, **Step**, speed, balls or letters, **Write on board**, and ready-made
    examples (proton transfer, combustion, metal displacement, Haber process, esters, …). Each atom is matched so that the
    fewest bonds break: it shows where every atom ends up, not the real step-by-step mechanism.
  - **Gases**: PV = nRT and the combined gas law (P₁V₁/T₁ = P₂V₂/T₂, also Boyle, Charles, Gay-Lussac), gas density and
    molar mass (M = dRT/P, it guesses the gas), partial pressures (Dalton), effusion (Graham), molar volume at any T and P,
    real gases (van der Waals), and a unit converter. Every box takes its own unit: atm, kPa, bar, mmHg, torr, Pa, psi;
    L, mL, dm³, cm³, m³; K, °C, °F.
  - **Energy**: ΔH°, ΔS°, ΔG° and K of a reaction from built-in data tables (Hess's law, about 140 substances and ions with
    states; it says if it is spontaneous and above or below which temperature), ΔH from bond enthalpies, q = mcΔT with ΔH per
    mole, ΔG = ΔH − TΔS, ΔG° = −RT ln K, Kp = Kc(RT)^Δn (Δn read from the equation), van 't Hoff, Le Chatelier (what each
    change does), Clausius–Clapeyron.
  - **Rates**: the rate law and k from initial rates (one or two reactants), integrated rate laws (zero, first, second order)
    with half-life, radioactive decay, Arrhenius (Ea from two temperatures, or k = A e^(−Ea/RT)).
  - **Electro**: a galvanic cell from two half-cells picked from a table of standard reduction potentials (E°cell, the
    overall balanced equation, cell notation, ΔG° and K), the Nernst equation, electrolysis (Faraday: mass, current or time),
    ΔG = −nFE.
  Fill in all but one box and the empty one is worked out, with the working shown; **Write on board** writes it as formula text.
- **Physics sandbox** (turn on **Physics** in Add-ons, then press the pendulum button among the tools; in TV mode it's in the cube's Tools tab). Draw with the normal tools,
  press **▶ Play**, and the drawing falls, rolls, bounces and swings. **■ Stop** puts everything back; **Keep** leaves things
  where they ended up (Undo puts them back). **Step** moves on 1/30 s; speed ¼× to 2× for slow motion.
  - What moves: rectangles, ellipses (round = a rolling ball), lab stamps and closed pen shapes. Lines and open pen lines are
    fixed ground (draw a ramp, a hill or a funnel). Text, molecules and graphs are ignored. Select a thing to change it:
    **Moves / Fixed / Ignore**, and what it's **made of** (plastic, wood, metal, rubber, ice, super ball, balloon), which sets
    its mass, friction and bounce. Fixed things are hatched like supports in a textbook.
  - **Speed arrows:** an arrow that starts inside a shape is its starting speed (10 px of arrow = 1 m/s). The label shows
    the speed before you play.
  - **Connectors:** Rod, Rope, Spring, Hinge, Weld and Motor. Pick one, then tap: a rod, rope or spring gets two taps (one end
    on empty board = fixed to the board); a hinge, weld or motor gets one tap where two things overlap (on one thing = pinned to
    the board). Select a spring to set its stiffness, damping and rest length, or a motor to set its speed and direction.
  - **World:** gravity (Earth, Moon, Mars, Jupiter, none), air resistance, floor (hatched line), walls at the screen edges.
  - **Show:** velocity arrows, forces on the picked thing (weight W, normal N, friction f, tension T, as a free-body diagram),
    trails, and numbers (mass, speed, height, kinetic and potential energy, momentum). The bar shows time and total energy.
  - **Graphs:** **Graph: motion** (height and speed against time) or **Graph: energy** (KE, PE, total) of the picked thing.
    The graph records while the simulation runs and keeps the data after Stop.
  - While it runs: drag things to push or throw them, tap one to pick it, drag the board to look around. Space = play/pause,
    Esc = stop.
  - **Ready-made set-ups**, from basic to advanced: falling & bouncing, heavy vs light, ramp & friction, projectile,
    collisions & momentum, dominoes, knock down the tower, pendulums, spring & mass, Newton's cradle, seesaw (lever),
    car with motors, rope bridge, double pendulum, balloon on a string. Each opens on a new page with a short "try this".
  - **Physics+** (turn on **Physics+** in Add-ons): exact numbers in the physics panel (Settings). Angles are like in maths:
    0° points right, 90° up, 180° left, 270° down, anything from 0° to 359.9°.
    - Select a thing: its **position** (x and height in m), how far it is **turned** (°), its **size** in m, its **mass** in kg
      (instead of working it out from size × material; the weight W = m·g is shown), a **starting speed** (m/s at an angle),
      a **starting spin** (°/s) and a **steady push** (N at an angle — like a rocket, wind or a hand; tick *Turns with it* for a
      thruster that turns with the thing). The push and the starting speed are drawn as arrows with their numbers.
    - **Gravity** any strength (m/s²) and any way (°), even while it runs: 270° is normal, 0° pulls everything to the right.
    - **Hinges, welds and motors** snap to the exact middle of a ball, box or drawn shape when you tap near it (a ring shows
      where), and the exact spot can be typed as x and y from the middle (m), or put back with **Put it in the exact middle**.
    - **Motors:** speed in rad/s or rpm (+ turns clockwise, − anticlockwise), a **max torque** in N·m (empty = as strong as
      needed), and **Starts after** (s) — it turns freely until then. Springs and ropes take a length in m.
    - More graphs: **angle** (angle turned and ω), **x & y** (position) and **vx & vy** (velocity, up is +).
  - Scale: 1 m = 50 px of board. The engine (physics.js) is a small impulse solver with friction, bounce, soft joints and
    stable stacking.
- **TV mode** (for touch-screen TVs): the toolbar, colors, pages and file buttons all fold into one small cube.
  Tap the cube to open it (tabs: Tools / Style / Lab / Pages / File), drag it anywhere on the board. The cube shows the
  current tool and color. Pin button keeps it open while you draw; drag the corner grip to resize it
  (width and height, double-tap the grip to reset). Finger-friendly: bigger touch areas around lines and handles, palm rejection,
  double-tap to edit text, two-finger pinch/pan. Turns on by itself on touch-first screens.
  Chemistry in TV mode:
  - The **Lab** tab has two pages: **Molecules** (formula box, quick formulas, elements, bonds, looks) and
    **Glassware** (pick the liquid first, then the kind). It opens on the right page for the current tool.
  - Picking the Molecule or lab-stamp tool shows a short how-to, since TV mode has no hint line.
  - With atoms picked, the bar at the top has big buttons: Take out, Whole, +H, bonds — = ≡, charge − +,
    **Atoms…** (opens the Lab tab) and Delete.
  - With the Select tool, the bar gets **Lab ▾** for glassware (put in, inside, indicator, pour out, empty),
    **Atoms** for a molecule, or **Molecule** for formula text.

## Mouse / touch (left click only)
- Hand tool or two-finger drag to move around, pinch or −/+ buttons to zoom, **Fit** to see everything
- Select: click, drag to move, drag corner squares to resize, round handle to rotate
- **Hold** on the board or on a page thumbnail = menu (same as right-click)

## Keyboard (Blender-style)
| Key | Action |
| --- | --- |
| V P E L T H K M, 1–9, 0 | tools (K lab stamps, M molecules) |
| Space / Esc (physics on) | play–pause / stop and put back |
| G / S / R | move / scale / rotate selection (X/Y lock axis, Ctrl snaps, click/Enter confirm, Esc/right-click cancel) |
| Shift+D | duplicate and move |
| X / Delete | delete (in the Molecule tool: the picked atoms / bonds) |
| A / Alt+A | select all / none |
| Ctrl+Z, Ctrl+Shift+Z | undo, redo |
| Ctrl+C / Ctrl+V | copy / paste |
| Ctrl+S, Ctrl+Shift+S, Ctrl+O | save, save as, open |
| [ ] | smaller / bigger |
| Page Up / Page Down | previous / next page |
| Home | fit view |
| Middle mouse | pan (Ctrl+middle = zoom), wheel = zoom |
