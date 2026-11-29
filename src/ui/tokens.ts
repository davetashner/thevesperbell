// UI design tokens and the kit's stylesheet (mw-e00.23). Every colour, size and duration the UI kit
// uses is a CSS custom property defined here, following the style bible's UI section (§9: parchment
// panels, ink text, hearth accent, ember warnings; §2.1 hex values). Components never hard-code a
// colour: a later art pass (mw-e37) or an accessibility setting (mw-e31) restyles the whole UI by
// overriding tokens on the UI root, e.g. `root.style.setProperty('--ui-color-accent', …)`.
//
// Two tokens are hooks for comfort settings (see comfort.ts): `--ui-text-scale` (0.8–2.0, every font
// size is multiplied by it) and `--ui-motion-scale` (0 under reduced motion, so every transition
// duration collapses to zero).

/** Style bible §2.1 core palette entries the UI uses. */
export const PALETTE = Object.freeze({
  ink: '#1E1B2E',
  dusk: '#3B3A5A',
  leaf: '#6B8F4E',
  sky: '#8FA8C8',
  parchment: '#EFE2C4',
  cream: '#FFF4DC',
  hearth: '#E8A24A',
  ember: '#C8553D',
  brass: '#C9A042',
  wayfinder: '#F2C94C',
});

/** The dialogue plate and text (mw-e22.10); the plate's alpha is at least 90%, 100% with the setting. */
export const DIALOGUE_PLATE = PALETTE.ink;
export const DIALOGUE_TEXT = PALETTE.cream;
export const DIALOGUE_MUTED = PALETTE.parchment;
/** High-contrast dialogue: white on solid black. */
export const DIALOGUE_HIGH_CONTRAST_PLATE = '#000000';
export const DIALOGUE_HIGH_CONTRAST_TEXT = '#FFFFFF';

/** Token name (without the leading `--`) → default value. */
export const UI_TOKENS: Readonly<Record<string, string>> = Object.freeze({
  // Colour (style bible §9: parchment panels, ink text, hearth hover, ember warnings).
  'ui-color-panel': PALETTE.parchment,
  'ui-color-panel-raised': PALETTE.cream,
  'ui-color-text': PALETTE.ink,
  'ui-color-text-muted': PALETTE.dusk,
  'ui-color-accent': PALETTE.hearth,
  'ui-color-warning': PALETTE.ember,
  'ui-color-border': PALETTE.brass,
  'ui-color-focus': PALETTE.ink,
  'ui-color-backdrop': 'rgb(30 27 46 / 72%)',
  'ui-color-hud-text': PALETTE.parchment,
  'ui-color-hud-shadow': PALETTE.ink,
  'ui-color-bar-track': 'rgb(30 27 46 / 70%)',
  'ui-color-health': PALETTE.ember,
  'ui-color-stamina': PALETTE.leaf,
  'ui-color-breath': PALETTE.sky,
  'ui-color-mana': PALETTE.sky,
  'ui-color-bar-trail': PALETTE.hearth,
  'ui-color-poise': PALETTE.brass,
  'ui-color-lock': PALETTE.wayfinder,
  'ui-color-flash': PALETTE.cream,
  'ui-color-damage': PALETTE.ember,
  'ui-color-discovery': PALETTE.wayfinder,
  // Type (style bible §9.1; the fonts are self-hosted by mw-e37, system fallbacks until then).
  'ui-font-body': "'Alegreya Sans', 'Atkinson Hyperlegible', system-ui, sans-serif",
  'ui-font-heading': "'Cinzel', Georgia, serif",
  // 16px, rising with the window to 18px at 1080p (1.6667vh) so body text reads from a couch or desk.
  'ui-font-size': 'max(16px, 1.6667vh)',
  'ui-text-scale': '1',
  // Opacity (0-1) of the ink plate behind HUD text; 0 keeps the plain shadowed text.
  'ui-text-backdrop-opacity': '0',
  // Space, shape, motion.
  'ui-space-1': '0.25rem',
  'ui-space-2': '0.5rem',
  'ui-space-3': '1rem',
  'ui-space-4': '1.5rem',
  'ui-radius': '4px',
  'ui-focus-width': '3px',
  'ui-focus-offset': '2px',
  'ui-motion-scale': '1',
  'ui-motion-duration': '160ms',
});

/** Font size `n` × the base size × the text scale. */
const size = (n: number): string =>
  `calc(${String(n)} * var(--ui-font-size) * var(--ui-text-scale))`;

const MOTION = 'calc(var(--ui-motion-duration) * var(--ui-motion-scale))';

/** The kit's stylesheet: tokens on `.vb-ui` and every component's rules. */
export function uiStyleSheet(): string {
  const tokens = Object.entries(UI_TOKENS)
    .map(([name, value]) => `  --${name}: ${value};`)
    .join('\n');
  return `
.vb-ui {
${tokens}
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: var(--ui-font-body);
  font-size: ${size(1)};
  line-height: 1.4;
  color: var(--ui-color-text);
}
.vb-ui[data-font='dyslexia'] {
  --ui-font-body: 'OpenDyslexic', 'Lexend', 'Atkinson Hyperlegible', 'Trebuchet MS', Verdana, sans-serif;
  --ui-font-heading: var(--ui-font-body);
  letter-spacing: 0.03em;
  word-spacing: 0.1em;
}
.vb-interact, .vb-target-name, .vb-target-note, .vb-boss-name, .vb-reticle-spell, .vb-reticle-note {
  --ui-backdrop: rgb(30 27 46 / calc(var(--ui-text-backdrop-opacity) * 100%));
  background: var(--ui-backdrop);
  box-shadow: 0 0 0 0.2em var(--ui-backdrop);
  border-radius: 0.2em;
}
.vb-ui[data-motion='reduce'] { --ui-motion-scale: 0; }
@media (prefers-reduced-motion: reduce) {
  .vb-ui:not([data-motion='full']) { --ui-motion-scale: 0; }
}
.vb-ui *, .vb-ui *::before, .vb-ui *::after { box-sizing: border-box; }
.vb-hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: var(--ui-color-hud-text);
  text-shadow: 0 1px 2px var(--ui-color-hud-shadow);
}
.vb-menus { position: absolute; inset: 0; pointer-events: none; }
.vb-screen {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
}
.vb-screen[data-modal] { background: var(--ui-color-backdrop); }
.vb-screen[inert] { pointer-events: none; }
.vb-panel {
  max-width: min(60rem, 100%);
  max-height: 100%;
  overflow: auto;
  /* Focus scrolling stops this far from the edge, so a control's ring is never cut by the panel. */
  scroll-padding: var(--ui-space-3);
  padding: var(--ui-space-4);
  background: var(--ui-color-panel);
  color: var(--ui-color-text);
  border: 2px solid var(--ui-color-border);
  border-radius: var(--ui-radius);
}
.vb-panel h1, .vb-panel h2, .vb-panel h3 {
  font-family: var(--ui-font-heading);
  margin: 0 0 var(--ui-space-2);
}
.vb-panel h1 { font-size: ${size(1.75)}; }
.vb-panel h2 { font-size: ${size(1.25)}; }
.vb-panel h3 { font-size: ${size(1.05)}; }
.vb-ui [hidden] { display: none !important; }
.vb-ui :focus { outline: none; }
.vb-ui :focus-visible,
.vb-ui[data-modality='nav'] :focus {
  outline: var(--ui-focus-width) solid var(--ui-color-focus);
  outline-offset: var(--ui-focus-offset);
  /* A two-tone ring: the ink outline sits between two bands of the light panel colour (the offset gap
     and a halo outside it), so it stands out on a dark backdrop as well as on parchment, and reads
     as a shape rather than a colour change. */
  box-shadow: 0 0 0 calc(var(--ui-focus-offset) + var(--ui-focus-width) + 2px) var(--ui-color-panel-raised);
}
.vb-button {
  font: inherit;
  color: var(--ui-color-text);
  background: var(--ui-color-panel-raised);
  border: 2px solid var(--ui-color-text);
  border-radius: var(--ui-radius);
  padding: var(--ui-space-1) var(--ui-space-3);
  cursor: pointer;
  transition: background-color ${MOTION};
}
.vb-button:hover, .vb-button:focus { background: var(--ui-color-accent); }
.vb-button[data-variant='warning'] { border-color: var(--ui-color-warning); }
.vb-button:disabled { opacity: 0.55; cursor: not-allowed; }
.vb-panel.vb-gallery { width: min(64rem, 100%); }
.vb-gallery-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18em, 1fr));
  gap: var(--ui-space-4);
  align-items: start;
}
.vb-row { display: flex; flex-wrap: wrap; gap: var(--ui-space-2); align-items: center; }
.vb-stack { display: flex; flex-direction: column; gap: var(--ui-space-3); }
.vb-list {
  position: relative;
  overflow-y: auto;
  scroll-padding: var(--ui-space-3);
  border: 1px solid var(--ui-color-text-muted);
  border-radius: var(--ui-radius);
  background: var(--ui-color-panel-raised);
}
.vb-list-spacer { position: relative; }
.vb-list-item {
  position: absolute;
  left: 0;
  padding: var(--ui-space-1) var(--ui-space-2);
  cursor: pointer;
  white-space: nowrap;
}
.vb-list-item[aria-selected='true'] { background: var(--ui-color-accent); }
.vb-tabs [role='tablist'] { display: flex; flex-wrap: wrap; gap: var(--ui-space-1); }
.vb-tab {
  font: inherit;
  color: var(--ui-color-text);
  background: transparent;
  border: 0;
  border-bottom: 3px solid transparent;
  padding: var(--ui-space-1) var(--ui-space-2);
  cursor: pointer;
}
.vb-tab[aria-selected='true'] { border-bottom-color: var(--ui-color-text); font-weight: 700; }
.vb-tabpanel { padding: var(--ui-space-2) 0; }
/* A panel that is also a .vb-stack/.vb-row would otherwise keep its display and show every tab at once. */
.vb-tabpanel[hidden] { display: none; }
.vb-toggle {
  font: inherit;
  color: var(--ui-color-text);
  background: transparent;
  border: 0;
}
.vb-toggle, .vb-slider, .vb-select {
  display: inline-flex;
  flex-wrap: wrap;
  max-width: 100%;
  align-items: center;
  gap: var(--ui-space-2);
  padding: var(--ui-space-1) var(--ui-space-2);
  border-radius: var(--ui-radius);
  cursor: pointer;
}
.vb-toggle-track {
  width: 2.5em;
  height: 1.3em;
  border-radius: 1em;
  background: var(--ui-color-text-muted);
  position: relative;
  transition: background-color ${MOTION};
}
.vb-toggle-track::after {
  content: '';
  position: absolute;
  top: 0.15em;
  left: 0.15em;
  width: 1em;
  height: 1em;
  border-radius: 50%;
  background: var(--ui-color-panel-raised);
  transition: transform ${MOTION};
}
.vb-toggle[aria-checked='true'] .vb-toggle-track { background: var(--ui-color-text); }
.vb-toggle[aria-checked='true'] .vb-toggle-track::after { transform: translateX(1.2em); }
.vb-slider-track {
  width: min(10em, 100%);
  height: 0.5em;
  border-radius: 0.25em;
  background: var(--ui-color-text-muted);
  position: relative;
}
.vb-slider-fill { position: absolute; inset: 0 auto 0 0; background: var(--ui-color-text); border-radius: inherit; }
.vb-select-value { min-width: min(6em, 100%); text-align: center; font-weight: 700; }
.vb-meter {
  position: relative;
  width: 14em;
  height: 0.75em;
  background: var(--ui-color-bar-track);
  border-radius: 0.4em;
  overflow: hidden;
}
.vb-meter-trail, .vb-meter-fill {
  position: absolute;
  inset: 0;
  transform-origin: left center;
}
.vb-meter-trail { background: var(--ui-color-bar-trail); }
.vb-meter-fill { background: var(--ui-color-health); }
.vb-meter[data-kind='stamina'] .vb-meter-fill { background: var(--ui-color-stamina); }
.vb-meter[data-kind='breath'] .vb-meter-fill { background: var(--ui-color-breath); }
.vb-meter[data-kind='mana'] .vb-meter-fill { background: var(--ui-color-mana); }
.vb-meter[data-kind='poise'] .vb-meter-fill { background: var(--ui-color-poise); }
/* Colour is never the only cue (mw-e31.8): each bar also wears its own ink pattern over the whole bar,
   so greyscale or colour-blind eyes tell them apart. Health is solid, stamina is diagonal stripes,
   mana is dots, breath is horizontal bars, poise is upright ticks. */
.vb-meter::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
}
.vb-meter[data-kind='stamina']::after {
  background-image: repeating-linear-gradient(45deg, rgb(30 27 46 / 60%) 0 2px, transparent 2px 6px);
}
.vb-meter[data-kind='mana']::after {
  background-image: radial-gradient(circle, rgb(30 27 46 / 65%) 1.2px, transparent 1.6px);
  background-size: 6px 6px;
}
.vb-meter[data-kind='breath']::after {
  background-image: repeating-linear-gradient(0deg, rgb(30 27 46 / 55%) 0 1px, transparent 1px 3px);
}
.vb-meter[data-kind='poise']::after {
  background-image: repeating-linear-gradient(90deg, rgb(30 27 46 / 60%) 0 2px, transparent 2px 5px);
}
.vb-water-hud {
  position: absolute;
  left: 50%;
  bottom: 22%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--ui-space-2);
  pointer-events: none;
}
.vb-water-hud[hidden] { display: none; }
.vb-water-hud .vb-meter {
  width: 14em;
  border-radius: 999px;
  box-shadow: 0 0 0 1px var(--ui-color-hud-shadow);
}
.vb-water-hud .vb-meter-trail, .vb-water-hud .vb-meter-fill { border-radius: inherit; }
.vb-water-notice {
  color: var(--ui-color-hud-text);
  background: var(--ui-color-backdrop);
  padding: var(--ui-space-1) var(--ui-space-3);
  border-radius: var(--ui-radius);
  font-family: var(--ui-font-body);
}
.vb-water-notice:empty { display: none; }
.vb-combat-hud { position: absolute; inset: 0; pointer-events: none; }
.vb-combat-bars { position: absolute; display: flex; flex-direction: column; }
.vb-combat-bars .vb-meter {
  border-radius: 999px;
  box-shadow: 0 0 0 1px var(--ui-color-hud-shadow);
  overflow: visible;
}
.vb-combat-bars .vb-meter-trail, .vb-combat-bars .vb-meter-fill { border-radius: inherit; }
.vb-meter[data-flash] {
  box-shadow: 0 0 0 2px var(--ui-color-flash), 0 0 6px 2px var(--ui-color-warning);
}
.vb-meter[data-flash] .vb-meter-fill { background: var(--ui-color-flash); }
.vb-meter[data-low] {
  box-shadow: 0 0 0 2px var(--ui-color-warning);
  animation: vb-low-pulse calc(1000ms * var(--ui-motion-scale)) ease-in-out infinite alternate;
}
.vb-ui[data-motion='reduce'] .vb-meter[data-low] { animation: none; }
@media (prefers-reduced-motion: reduce) {
  .vb-ui:not([data-motion='full']) .vb-meter[data-low] { animation: none; }
}
@keyframes vb-low-pulse {
  from { box-shadow: 0 0 0 2px var(--ui-color-warning); }
  to { box-shadow: 0 0 0 2px var(--ui-color-warning), 0 0 10px 4px var(--ui-color-warning); }
}
.vb-damage-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
}
.vb-damage-arc {
  position: absolute;
  inset: 0;
  border-radius: 50%;
}
.vb-damage-arc::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 6px solid transparent;
  border-top-color: var(--ui-color-damage);
  filter: drop-shadow(0 0 2px var(--ui-color-hud-shadow));
}
.vb-damage-arc[hidden] { display: none; }
.vb-target-bar {
  position: absolute;
  top: 1em;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25em;
  pointer-events: none;
}
.vb-target-bar[hidden] { display: none; }
.vb-target-name {
  color: var(--ui-color-hud-text);
  font-family: var(--ui-font-heading);
  font-size: 0.9em;
  text-shadow: 0 0 3px var(--ui-color-hud-shadow), 0 1px 2px var(--ui-color-hud-shadow);
}
.vb-target-bar .vb-meter {
  width: 18em;
  border-radius: 999px;
  box-shadow: 0 0 0 1px var(--ui-color-hud-shadow);
  overflow: visible;
}
.vb-target-bar .vb-meter-trail, .vb-target-bar .vb-meter-fill { border-radius: inherit; }
.vb-target-bar .vb-meter[data-kind='poise'] { width: 12em; height: 0.4em; }
.vb-target-bar .vb-meter[hidden] { display: none; }
.vb-target-note {
  min-height: 1.1em;
  color: var(--ui-color-hud-text);
  font-family: var(--ui-font-heading);
  font-size: 0.8em;
  letter-spacing: 0.04em;
  text-shadow: 0 0 3px var(--ui-color-hud-shadow), 0 1px 2px var(--ui-color-hud-shadow);
}
.vb-target-note:empty { display: none; }
.vb-boss-bar {
  position: absolute;
  left: 50%;
  bottom: 1.25em;
  transform: translateX(-50%);
  width: min(36em, calc(100% - 2em));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25em;
  pointer-events: none;
}
.vb-boss-bar[hidden] { display: none; }
.vb-boss-name {
  color: var(--ui-color-hud-text);
  font-family: var(--ui-font-heading);
  font-size: 1.1em;
  letter-spacing: 0.06em;
  text-shadow: 0 0 3px var(--ui-color-hud-shadow), 0 1px 2px var(--ui-color-hud-shadow);
}
.vb-boss-bar .vb-meter {
  width: 100%;
  height: 0.9em;
  border-radius: 999px;
  box-shadow: 0 0 0 2px var(--ui-color-hud-shadow);
  overflow: visible;
}
.vb-boss-bar .vb-meter-trail, .vb-boss-bar .vb-meter-fill { border-radius: inherit; }
.vb-hit-markers { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.vb-hit-marker {
  position: absolute;
  left: 0;
  top: 0;
  margin: -0.6em 0 0 -0.6em;
  width: 1.2em;
  height: 1.2em;
  line-height: 1.2em;
  text-align: center;
  font-weight: 900;
  color: var(--ui-color-hud-text);
  text-shadow: 0 0 2px var(--ui-color-hud-shadow), 0 0 2px var(--ui-color-hud-shadow);
}
.vb-hit-marker[data-variant='weakpoint'] { color: var(--ui-color-lock); font-size: 1.3em; }
.vb-hit-marker[data-variant='headshot'] { color: var(--ui-color-damage); font-size: 1.5em; }
.vb-hit-marker[data-variant='deflected'] { color: var(--ui-color-poise); }
.vb-hit-marker[hidden] { display: none; }
.vb-damage-numbers { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.vb-damage-number {
  position: absolute;
  left: 0;
  top: 0;
  margin: -0.6em 0 0 -1em;
  font-family: var(--ui-font-heading);
  font-size: 1.25em;
  font-weight: 700;
  color: var(--ui-color-hud-text);
  text-shadow: 0 0 3px var(--ui-color-hud-shadow), 0 1px 2px var(--ui-color-hud-shadow);
  white-space: nowrap;
}
.vb-damage-number[data-kind='taken'] { color: var(--ui-color-damage); }
/* Damage you take reads with a minus sign, so it differs from damage you deal without colour. */
.vb-damage-number[data-kind='taken']::before { content: '\\2212'; }
.vb-damage-number[hidden] { display: none; }
.vb-lock-marker {
  position: absolute;
  left: 0;
  top: 0;
  width: 1.75em;
  height: 1.75em;
  margin: -0.875em 0 0 -0.875em;
  border: 3px solid var(--ui-color-lock);
  border-radius: 50%;
  box-shadow: 0 0 0 1px var(--ui-color-hud-shadow), inset 0 0 0 1px var(--ui-color-hud-shadow);
  transition: opacity ${MOTION};
}
.vb-lock-marker::after {
  content: '';
  position: absolute;
  inset: 40%;
  border-radius: 50%;
  background: var(--ui-color-lock);
}
.vb-lock-marker[hidden] { display: none; }
/* Floating bark text (mw-e09.13): a line over the head of whoever said it. Each line is placed by
   its bottom centre; the plate keeps it readable over any scene. */
/* The layer itself has no size (lines are placed from its top-left corner), so it covers no other
   HUD widget; the game keeps each line's anchor inside the screen. */
.vb-barks { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; }
.vb-bark {
  position: absolute;
  left: 0;
  top: 0;
  width: max-content;
  max-width: 18em;
  margin: 0;
  padding: var(--ui-space-1) var(--ui-space-2);
  translate: -50% -100%;
  background: rgb(30 27 46 / max(70%, calc(var(--ui-text-backdrop-opacity) * 100%)));
  color: var(--ui-color-hud-text);
  text-shadow: none;
  border-radius: var(--ui-radius);
  font-family: var(--ui-font-body);
  font-style: italic;
  font-size: ${size(1)};
  text-align: center;
}
.vb-reticle {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  pointer-events: none;
  font-family: var(--ui-font-body);
  color: var(--ui-color-hud-text);
}
.vb-reticle[hidden] { display: none; }
.vb-reticle-cross {
  position: absolute;
  left: -0.7em;
  top: -0.7em;
  width: 1.4em;
  height: 1.4em;
  --reticle-color: var(--ui-color-hud-text);
  background:
    linear-gradient(var(--reticle-color), var(--reticle-color)) center / 2px 100% no-repeat,
    linear-gradient(var(--reticle-color), var(--reticle-color)) center / 100% 2px no-repeat;
  filter: drop-shadow(0 0 1px var(--ui-color-hud-shadow)) drop-shadow(0 0 1px var(--ui-color-hud-shadow));
  transition: opacity ${MOTION};
}
.vb-reticle[data-state='far'] .vb-reticle-cross { opacity: 0.55; }
.vb-reticle[data-state='invalid'] .vb-reticle-cross { --reticle-color: var(--ui-color-warning); }
.vb-reticle-spell, .vb-reticle-note {
  position: absolute;
  left: 0;
  transform: translateX(-50%);
  white-space: nowrap;
  font-size: ${size(0.8)};
  text-shadow: 0 0 2px var(--ui-color-hud-shadow), 0 0 2px var(--ui-color-hud-shadow);
}
.vb-reticle-spell { top: 1.1em; }
.vb-reticle-note { top: 2.2em; color: var(--ui-color-warning); }
.vb-reticle-note:empty { display: none; }
.vb-slot {
  position: relative;
  width: 3em;
  height: 3em;
  border-radius: 50%;
  border: 2px solid var(--ui-color-border);
  background: var(--ui-color-bar-track);
  color: var(--ui-color-hud-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.vb-slot-cooldown {
  position: absolute;
  inset: 0;
  background: var(--ui-color-backdrop);
  transform-origin: bottom center;
}
.vb-slot-count {
  position: absolute;
  right: 0.2em;
  bottom: 0;
  font-size: ${size(0.75)};
  font-variant-numeric: tabular-nums;
}
.vb-icon { width: 1em; height: 1em; flex: none; vertical-align: -0.125em; }
.vb-panel.vb-inventory { width: min(60em, 100%); max-width: 100%; }
.vb-inventory-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--ui-space-2); }
.vb-inventory-head h1 { margin: 0; }
.vb-inventory-gold, .vb-inventory-hint, .vb-inventory-status { margin: 0; }
.vb-inventory-gold { font-weight: 700; font-variant-numeric: tabular-nums; }
.vb-inventory-hint { color: var(--ui-color-text-muted); font-size: ${size(0.875)}; }
.vb-inventory-status:empty { display: none; }
.vb-inventory [role='tablist'] { flex-wrap: wrap; }
.vb-inventory-body {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ui-space-3);
  align-items: flex-start;
}
.vb-inventory-items { position: relative; flex: 3 1 20em; min-width: 0; }
.vb-inventory-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(10em, 100%), 1fr));
  gap: var(--ui-space-2);
  max-height: 24em;
  overflow-y: auto;
  /* Room inside the scroller for the focus ring (offset + width + halo), and for focus scrolling. */
  padding: var(--ui-space-2);
  scroll-padding: var(--ui-space-3);
}
.vb-inventory-grid[hidden], .vb-inventory-empty[hidden], .vb-item-details[hidden] { display: none; }
.vb-item-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--ui-space-1) var(--ui-space-2);
  padding: var(--ui-space-2);
  background: var(--ui-color-panel-raised);
  border: 2px solid var(--ui-color-text-muted);
  border-radius: var(--ui-radius);
  cursor: pointer;
}
.vb-item-card[aria-selected='true'] { border-color: var(--ui-color-text); background: var(--ui-color-accent); }
.vb-item-icon { width: 1.75em; height: 1.75em; grid-row: span 2; }
.vb-item-name { overflow-wrap: anywhere; line-height: 1.2; }
.vb-item-count { font-variant-numeric: tabular-nums; font-weight: 700; }
/* Badge and count glyphs are drawn from data-glyph, not DOM text: the card's aria-label already names
   them ("equipped", "3"), and axe's label-content-name-mismatch requires visible text to appear in it. */
.vb-item-count::before, .vb-item-badge[data-glyph]::before { content: attr(data-glyph); }
.vb-item-badges { grid-column: 2 / -1; display: flex; flex-wrap: wrap; gap: var(--ui-space-1); }
.vb-item-badges:empty { display: none; }
.vb-item-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.4em;
  padding: 0 0.2em;
  border: 1px solid currentColor;
  border-radius: var(--ui-radius);
  font-size: ${size(0.75)};
  font-weight: 700;
}
.vb-item-badge[data-part='stolen'] { color: var(--ui-color-warning); border-color: var(--ui-color-warning); }
.vb-item-card[aria-selected='true'] .vb-item-badge[data-part='stolen'] { color: var(--ui-color-text); border-color: var(--ui-color-text); }
.vb-inventory-empty { margin: 0; padding: var(--ui-space-3); font-style: italic; }
.vb-item-details {
  flex: 2 1 14em;
  min-width: 0;
  gap: var(--ui-space-2);
  padding: var(--ui-space-3);
  background: var(--ui-color-panel-raised);
  border: 1px solid var(--ui-color-border);
  border-radius: var(--ui-radius);
  overflow-wrap: anywhere;
}
.vb-item-details p, .vb-item-details ul, .vb-item-details h2, .vb-item-details h3 { margin: 0; }
.vb-item-details ul { padding-left: 1.2em; }
.vb-item-details-head { display: flex; align-items: center; gap: var(--ui-space-2); }
.vb-icon-large { width: 2.5em; height: 2.5em; }
.vb-item-meta { color: var(--ui-color-text-muted); }
.vb-item-stolen { font-weight: 700; }
.vb-item-stolen .vb-icon { color: var(--ui-color-warning); }
.vb-item-description { font-style: italic; }
.vb-item-note { font-size: ${size(0.875)}; }
.vb-panel.vb-item-menu { width: min(22em, 100%); }
.vb-item-menu h2 { overflow-wrap: anywhere; }
.vb-item-menu-actions .vb-button { width: 100%; text-align: left; }
.vb-quick-slots {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  pointer-events: none;
}
.vb-quick-slot {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 2px solid var(--ui-color-border);
  background: var(--ui-color-bar-track);
  color: var(--ui-color-hud-text);
}
.vb-quick-slot[data-state='empty'] { opacity: 0.6; }
.vb-quick-slot[data-state='depleted'] .vb-quick-slot-icon { opacity: 0.4; }
.vb-quick-slot-icon { width: 55%; height: 55%; }
.vb-quick-slot-key, .vb-quick-slot-count {
  position: absolute;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.vb-quick-slot-key { left: -0.15em; top: -0.15em; }
.vb-quick-slot-count { right: -0.15em; bottom: -0.15em; }
.vb-spell-hotbar {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  pointer-events: none;
}
.vb-spell-hotbar[hidden] { display: none; }
.vb-spell-slot {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 8px;
  border: 2px solid var(--ui-color-border);
  background: var(--ui-color-bar-track);
  color: var(--ui-color-hud-text);
  --sweep: 0%;
}
.vb-spell-slot[data-state='empty'] { opacity: 0.45; }
.vb-spell-slot[data-selected='true'] { border-color: var(--ui-color-accent); box-shadow: 0 0 0 2px var(--ui-color-accent); }
.vb-spell-slot[data-state='cooldown'] .vb-spell-slot-icon,
.vb-spell-slot[data-state='unaffordable'] .vb-spell-slot-icon { opacity: 0.4; }
.vb-spell-slot[data-state='cooldown']::after {
  content: '';
  position: absolute;
  inset: 0;
  background: conic-gradient(rgb(0 0 0 / 55%) var(--sweep), transparent 0);
}
.vb-spell-slot[data-channelling='true'] { border-color: var(--ui-color-mana); }
.vb-spell-slot-icon { font-weight: 700; font-size: 1.6em; }
.vb-spell-slot-key, .vb-spell-slot-cost, .vb-spell-slot-timer {
  position: absolute;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  text-shadow: 0 0 2px var(--ui-color-hud-shadow), 0 0 2px var(--ui-color-hud-shadow);
  z-index: 1;
}
.vb-spell-slot-key { left: 0.2em; top: 0.2em; }
.vb-spell-slot-cost { right: 0.2em; bottom: 0.2em; color: var(--ui-color-mana); }
.vb-spell-slot[data-state='unaffordable'] .vb-spell-slot-cost { color: var(--ui-color-warning); text-decoration: line-through; }
.vb-spell-slot-timer { font-size: 1.2em; }
.vb-spell-wheel {
  position: absolute;
  left: 50%;
  top: 50%;
  width: min(22rem, 70vmin);
  height: min(22rem, 70vmin);
  transform: translate(-50%, -50%);
  pointer-events: none;
  color: var(--ui-color-hud-text);
  font-family: var(--ui-font-body);
}
.vb-spell-wheel[hidden] { display: none; }
.vb-spell-wheel-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: rgb(0 0 0 / 35%);
  border: 2px solid var(--ui-color-border);
}
.vb-spell-wheel-slot {
  position: absolute;
  transform: translate(-50%, -50%);
  min-width: 4.5em;
  padding: 0.4em 0.6em;
  border-radius: 8px;
  border: 2px solid var(--ui-color-border);
  background: var(--ui-color-bar-track);
  text-align: center;
  font-size: ${size(0.85)};
}
.vb-spell-wheel-slot[data-state='empty'] { opacity: 0.45; }
.vb-spell-wheel-slot[data-state='unavailable'] { opacity: 0.6; }
.vb-spell-wheel-slot[data-selected='true'] { border-color: var(--ui-color-accent); }
.vb-spell-wheel-slot[data-highlight='true'] { background: var(--ui-color-accent); color: var(--ui-color-panel); }
.vb-spell-wheel-name {
  position: absolute;
  inset: 60% 0 auto 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: ${size(1.1)};
  text-shadow: 0 0 2px var(--ui-color-hud-shadow), 0 0 2px var(--ui-color-hud-shadow);
}
.vb-tooltip {
  position: absolute;
  z-index: 10;
  max-width: 20em;
  padding: var(--ui-space-1) var(--ui-space-2);
  background: var(--ui-color-text);
  color: var(--ui-color-panel);
  border-radius: var(--ui-radius);
  font-size: ${size(0.875)};
  pointer-events: none;
}
.vb-tooltip[hidden] { display: none; }
.vb-toasts {
  position: absolute;
  top: var(--ui-space-3);
  right: var(--ui-space-3);
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  pointer-events: none;
}
.vb-toast {
  max-width: 24em;
  padding: var(--ui-space-2) var(--ui-space-3);
  background: var(--ui-color-panel);
  color: var(--ui-color-text);
  border-left: 4px solid var(--ui-color-accent);
  border-radius: var(--ui-radius);
}
.vb-toast[data-tone='warning'] { border-left: 8px double var(--ui-color-warning); }
.vb-panel.vb-container { width: min(26em, 100%); }
.vb-container h1 { overflow-wrap: anywhere; }
.vb-container-rows[hidden], .vb-container-empty[hidden] { display: none; }
.vb-container-rows { gap: var(--ui-space-1); }
.vb-button.vb-container-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: var(--ui-space-2);
  width: 100%;
  text-align: left;
}
.vb-container-icon { width: 1.5em; height: 1.5em; }
.vb-container-name { overflow-wrap: anywhere; line-height: 1.2; }
.vb-container-count { font-variant-numeric: tabular-nums; font-weight: 700; }
.vb-container-empty { margin: 0; padding: var(--ui-space-2) 0; font-style: italic; }
.vb-container-status, .vb-container-hint { margin: 0; }
.vb-container-status:empty { display: none; }
.vb-container-hint { color: var(--ui-color-text-muted); font-size: ${size(0.875)}; }
.vb-container-actions { flex-wrap: wrap; }
.vb-panel.vb-contest { width: min(34em, 100%); }
.vb-contest h1 { overflow-wrap: anywhere; margin: 0; }
.vb-contest p { margin: 0; overflow-wrap: anywhere; }
.vb-contest-bet { flex-wrap: wrap; align-items: center; }
.vb-contest-stake { font-variant-numeric: tabular-nums; font-weight: 700; }
.vb-contest-status:empty { display: none; }
.vb-contest-hud {
  position: absolute;
  top: var(--ui-space-3);
  left: 50%;
  transform: translateX(-50%);
  max-width: 28em;
  padding: var(--ui-space-2) var(--ui-space-3);
  background: var(--ui-color-panel);
  color: var(--ui-color-text);
  border-left: 4px solid var(--ui-color-accent);
  border-radius: var(--ui-radius);
  pointer-events: none;
}
.vb-contest-hud[hidden] { display: none; }
.vb-contest-hud-title { margin: 0; font-size: ${size(1)}; }
.vb-contest-hud-rows { margin: 0; padding: 0; list-style: none; font-variant-numeric: tabular-nums; }
.vb-contest-hud-row[data-you='true'] { font-weight: 700; }
.vb-contest-hud-meter { width: 100%; }
.vb-contest-hud-meter[hidden] { display: none; }
.vb-contest-hud-hints, .vb-contest-hud-message { margin: 0; overflow-wrap: anywhere; }
.vb-contest-hud-message:empty { display: none; }
.vb-panel.vb-reader { width: min(30em, 100%); }
.vb-reader h1 { overflow-wrap: anywhere; margin: 0; }
.vb-reader-byline, .vb-reader-page, .vb-reader-hint { margin: 0; color: var(--ui-color-text-muted); }
.vb-reader-byline { font-style: italic; }
.vb-reader-byline[hidden], .vb-reader-page[hidden], .vb-reader-actions[hidden] { display: none; }
.vb-reader-body { max-height: 50vh; overflow-y: auto; line-height: 1.5; }
.vb-reader-body p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.vb-reader-hint { font-size: ${size(0.875)}; }
.vb-reader-actions { flex-wrap: wrap; }
.vb-panel.vb-book { width: min(52em, 100%); }
.vb-book-spread { display: grid; grid-template-columns: 1fr 1fr; gap: 0; border: 1px solid var(--ui-color-border, currentColor); border-radius: var(--ui-radius); background: var(--ui-color-panel-raised, transparent); transform-origin: center; }
.vb-book-page { min-height: 12em; max-height: 50vh; overflow-y: auto; padding: 0.75em 1em; line-height: 1.5; }
.vb-book-page + .vb-book-page { border-left: 1px solid var(--ui-color-border, currentColor); }
.vb-book-page p { margin: 0 0 0.75em; white-space: pre-wrap; overflow-wrap: anywhere; }
.vb-book-torn { display: flex; align-items: center; justify-content: center; border-style: dashed; text-align: center; font-style: italic; color: var(--ui-color-text-muted); }
.vb-book-warning { margin: 0; padding: 0.5em 0.75em; border-left: 4px solid var(--ui-color-warning, currentColor); overflow-wrap: anywhere; }
.vb-book-warning[hidden], .vb-book-study[hidden], .vb-book-reason[hidden] { display: none; }
.vb-book-reason, .vb-book-status { margin: 0; overflow-wrap: anywhere; }
.vb-book-status:empty { display: none; }
.vb-book-spread[data-turn='next'] { animation: vb-book-turn-next calc(350ms * var(--ui-motion-scale)) ease-out; }
.vb-book-spread[data-turn='prev'] { animation: vb-book-turn-prev calc(350ms * var(--ui-motion-scale)) ease-out; }
@keyframes vb-book-turn-next { from { transform: perspective(60em) rotateY(-12deg); opacity: 0.5; } to { transform: none; opacity: 1; } }
@keyframes vb-book-turn-prev { from { transform: perspective(60em) rotateY(12deg); opacity: 0.5; } to { transform: none; opacity: 1; } }
@media (max-width: 40em) { .vb-book-spread { grid-template-columns: 1fr; } .vb-book-page + .vb-book-page { border-left: 0; border-top: 1px solid var(--ui-color-border, currentColor); } }
.vb-panel.vb-journal { width: min(40em, 100%); }
.vb-journal h1, .vb-journal h2 { overflow-wrap: anywhere; margin: 0; }
.vb-journal-panel { max-height: 55vh; overflow-y: auto; }
.vb-journal-entry { line-height: 1.5; }
.vb-journal-entry p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.vb-journal-status, .vb-journal-empty, .vb-journal-hint { margin: 0; color: var(--ui-color-text-muted); }
.vb-journal-hint { font-size: ${size(0.875)}; }
.vb-journal-objectives { margin: 0; padding: 0; list-style: none; }
.vb-journal-objectives li { overflow-wrap: anywhere; }
.vb-journal-check { font-family: monospace; }
.vb-journal-new { font-size: ${size(0.75)}; color: var(--ui-color-accent); font-weight: 400; }
.vb-tab[data-unread='true']::after { content: ' \\2022'; color: var(--ui-color-accent); }
.vb-journal-hud { position: absolute; top: var(--ui-space-3); left: var(--ui-space-3); display: flex; flex-direction: column; align-items: flex-start; gap: var(--ui-space-2); max-width: max(min(20em, 40%), min(14em, calc(100% - 2 * var(--ui-space-3)))); pointer-events: none; }
.vb-journal-hud h2, .vb-journal-hud p, .vb-journal-hud ul { margin: 0; }
.vb-quest-tracker, .vb-journal-toast, .vb-journal-unread { padding: var(--ui-space-1) var(--ui-space-3); background: var(--ui-color-panel); color: var(--ui-color-text); text-shadow: none; border-left: 4px solid var(--ui-color-accent); border-radius: var(--ui-radius); overflow-wrap: anywhere; }
.vb-quest-tracker[hidden], .vb-journal-unread[hidden] { display: none; }
.vb-quest-tracker h2 { font-size: ${size(1)}; }
.vb-quest-tracker ul { padding-left: 1.25em; font-size: ${size(0.875)}; }
.vb-journal-unread { font-size: ${size(0.875)}; }
.vb-journal-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.vb-screen[data-screen="epilogue"] { background: ${DIALOGUE_HIGH_CONTRAST_PLATE}; }
.vb-screen[data-screen="class-beat"] { background: rgb(0 0 0 / 0.72); }
.vb-panel.vb-epilogue { width: min(36em, 100%); text-align: center; }
.vb-epilogue h1 { overflow-wrap: anywhere; margin: 0; }
.vb-epilogue h1[hidden], .vb-epilogue-counter[hidden] { display: none; }
.vb-epilogue-counter, .vb-epilogue-hint { margin: 0; color: var(--ui-color-text-muted); }
.vb-epilogue-body { line-height: 1.6; font-size: ${size(1.25)}; }
.vb-epilogue-body p { margin: 0; overflow-wrap: anywhere; }
.vb-epilogue-hint { font-size: ${size(0.875)}; }
.vb-epilogue-actions { flex-wrap: wrap; justify-content: center; }
.vb-panel.vb-shop { width: min(40em, 100%); container-type: inline-size; }
.vb-shop h1 { overflow-wrap: anywhere; margin: 0; }
.vb-shop-header { display: flex; align-items: center; gap: var(--ui-space-3); }
.vb-shop-portrait {
  flex: none;
  display: grid;
  place-items: center;
  width: 4.5em;
  height: 5.5em;
  border: 3px double var(--ui-color-border);
  border-radius: var(--ui-radius);
  background: var(--ui-color-panel-raised) center / cover no-repeat;
  font-family: var(--ui-font-heading);
  font-size: ${size(1.75)};
  color: var(--ui-color-text-muted);
}
.vb-shop-who { min-width: 0; }
.vb-shop-greeting { margin: 0; font-style: italic; overflow-wrap: anywhere; }
.vb-shop-crowns { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
.vb-shop-panel[hidden] { display: none; }
.vb-shop-rows { gap: var(--ui-space-1); max-height: 40vh; overflow-y: auto; padding: var(--ui-space-2); scroll-padding: var(--ui-space-3); }
.vb-shop-item {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 7em;
  align-items: center;
  gap: var(--ui-space-2);
}
.vb-button.vb-shop-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 6em;
  align-items: center;
  gap: var(--ui-space-2);
  width: 100%;
  text-align: left;
}
.vb-shop-icon { width: 1.5em; height: 1.5em; }
.vb-shop-text { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--ui-space-2); min-width: 0; }
.vb-shop-item-name { overflow-wrap: anywhere; line-height: 1.2; font-weight: 700; }
.vb-shop-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25em;
  padding: 0 0.4em;
  border: 1px solid var(--ui-color-border);
  border-radius: var(--ui-radius);
  font-size: ${size(0.8125)};
}
.vb-shop-badge-icon { width: 1em; height: 1em; }
.vb-shop-comparison, .vb-shop-reason { flex-basis: 100%; font-size: ${size(0.875)}; overflow-wrap: anywhere; }
.vb-shop-comparison { color: var(--ui-color-text-muted); }
.vb-shop-reason { color: var(--ui-color-warning); font-weight: 700; }
.vb-shop-price { text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; overflow-wrap: anywhere; }
.vb-shop-stepper { display: inline-flex; align-items: center; justify-content: flex-end; gap: var(--ui-space-1); min-height: 1.5em; }
.vb-shop-qty { min-width: 2em; text-align: center; font-variant-numeric: tabular-nums; }
.vb-shop-step { min-width: 1.75em; padding-left: 0.25em; padding-right: 0.25em; }
.vb-shop-tooltip { white-space: pre-line; max-width: 22em; }
.vb-shop-empty { margin: 0; padding: var(--ui-space-2) 0; font-style: italic; }
.vb-shop-status, .vb-shop-hint { margin: 0; }
.vb-shop-status:empty { display: none; }
.vb-shop-hint { color: var(--ui-color-text-muted); font-size: ${size(0.875)}; }
/* Narrow shop (a phone, or large text): each row stacks its price and stepper under the name. */
@container (max-width: 30em) {
  .vb-shop-header { flex-wrap: wrap; }
  .vb-shop-who { flex: 1 1 100%; }
  .vb-shop-portrait { width: 2.25em; height: 2.75em; }
  .vb-shop-item { grid-template-columns: minmax(0, 1fr); }
  .vb-button.vb-shop-row { grid-template-columns: auto minmax(0, 1fr); }
  .vb-shop-price { grid-column: 2; text-align: left; }
  .vb-shop-stepper { justify-content: flex-start; }
}
.vb-pickups {
  position: absolute;
  right: var(--ui-space-3);
  bottom: var(--ui-space-4);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--ui-space-2);
  max-width: max(min(22em, 45%), min(14em, calc(100% - 2 * var(--ui-space-3))));
  pointer-events: none;
}
.vb-pickup {
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
  padding: var(--ui-space-1) var(--ui-space-3);
  background: var(--ui-color-panel);
  color: var(--ui-color-text);
  text-shadow: none;
  border-left: 4px solid var(--ui-color-accent);
  border-radius: var(--ui-radius);
}
.vb-pickup-icon { flex: none; width: 1.5em; height: 1.5em; }
.vb-pickup-text { display: flex; flex-direction: column; min-width: 0; }
.vb-pickup-name { font-weight: 700; overflow-wrap: anywhere; }
.vb-pickup[data-kind='discovery'] {
  padding: var(--ui-space-2) var(--ui-space-3);
  background: var(--ui-color-panel-raised);
  border: 2px solid var(--ui-color-discovery);
  border-left-width: 6px;
}
.vb-pickup[data-kind='discovery'] .vb-pickup-icon { width: 2.25em; height: 2.25em; }
.vb-pickup-heading {
  font-family: var(--ui-font-heading);
  font-size: ${size(0.75)};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ui-color-text-muted);
}
.vb-pickup-flavour { font-style: italic; overflow-wrap: anywhere; }
.vb-captions {
  position: absolute;
  /* Below the locked target's health bar (top centre), and no lower than the interact prompt (62%).
     Lines that do not fit in that band wrap into a second column, which the clip hides whole; they
     are still in the live region, and are the lowest priority (lines are in priority order). */
  top: 5.5em;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  flex-wrap: wrap;
  align-content: flex-start;
  align-items: center;
  gap: var(--ui-space-1);
  width: max-content;
  max-width: calc(100% - 2 * var(--ui-space-3));
  max-height: calc(58% - 5.5em);
  overflow: hidden;
  pointer-events: none;
}
.vb-captions[hidden] { display: none; }
.vb-caption {
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
  padding: var(--ui-space-1) var(--ui-space-3);
  /* The plate is at least 90% so captions always read; the text background setting can raise it. */
  background: rgb(30 27 46 / max(90%, calc(var(--ui-text-backdrop-opacity) * 100%)));
  color: var(--ui-color-hud-text);
  text-shadow: none;
  border-radius: var(--ui-radius);
  font-size: ${size(1.125)};
}
.vb-captions[data-size='small'] .vb-caption { font-size: ${size(0.875)}; }
.vb-captions[data-size='large'] .vb-caption { font-size: ${size(1.5)}; }
.vb-caption-arrow { flex: none; display: inline-block; line-height: 1; font-size: 1.3em; color: var(--ui-color-accent); }
.vb-caption-text { min-width: 0; overflow-wrap: anywhere; }
.vb-glyph-prompt { display: inline-flex; align-items: center; gap: var(--ui-space-1); }
.vb-glyph-prompt kbd {
  font: inherit;
  font-weight: 700;
  min-width: 1.6em;
  padding: 0 0.35em;
  text-align: center;
  border: 2px solid currentColor;
  border-radius: var(--ui-radius);
}
.vb-interact {
  position: absolute;
  left: 50%;
  top: 62%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--ui-space-1);
  font-size: ${size(1.125)};
}
.vb-interact[hidden], .vb-interact [hidden] { display: none; }
.vb-interact[data-available='false'] .vb-glyph-prompt { opacity: 0.6; }
.vb-interact-reason { font-size: ${size(0.875)}; font-style: italic; }
.vb-interact-bar {
  width: 8em;
  height: 0.3em;
  border-radius: var(--ui-radius);
  background: var(--ui-color-bar-track);
  overflow: hidden;
}
.vb-interact-fill {
  display: block;
  height: 100%;
  background: var(--ui-color-hud-text);
  transform-origin: left center;
  transform: scaleX(0);
}
.vb-dialogue {
  /* The plate is at least 90% so the line always reads; the text background setting can raise it. */
  --vb-dialogue-plate: rgb(30 27 46 / max(90%, calc(var(--ui-text-backdrop-opacity) * 100%)));
  --vb-dialogue-text: ${DIALOGUE_TEXT};
  --vb-dialogue-muted: ${DIALOGUE_MUTED};
  --vb-dialogue-accent: ${PALETTE.hearth};
  position: absolute;
  left: 50%;
  bottom: 4%;
  transform: translateX(-50%);
  width: min(44rem, calc(100% - 2 * var(--ui-space-3)));
  max-height: 80%;
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  padding: var(--ui-space-3);
  font-size: ${size(1.125)};
  color: var(--vb-dialogue-text);
  background: var(--vb-dialogue-plate);
  border: 2px solid var(--ui-color-border);
  border-radius: var(--ui-radius);
  text-shadow: none;
  pointer-events: auto;
}
.vb-ui[data-contrast='high'] .vb-dialogue {
  --vb-dialogue-plate: ${DIALOGUE_HIGH_CONTRAST_PLATE};
  --vb-dialogue-text: ${DIALOGUE_HIGH_CONTRAST_TEXT};
  --vb-dialogue-muted: ${DIALOGUE_HIGH_CONTRAST_TEXT};
  --vb-dialogue-accent: ${DIALOGUE_HIGH_CONTRAST_TEXT};
  border: 4px solid ${DIALOGUE_HIGH_CONTRAST_TEXT};
}
.vb-dialogue[hidden], .vb-dialogue [hidden] { display: none; }
.vb-dialogue p, .vb-dialogue ol, .vb-dialogue h2 { margin: 0; }
.vb-dialogue-main { display: flex; gap: var(--ui-space-3); min-height: 0; overflow-y: auto; }
.vb-dialogue-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--ui-space-2); }
.vb-dialogue-portrait {
  flex: none;
  position: relative;
  width: 4.5em;
  height: 4.5em;
  overflow: hidden;
  border: 2px solid var(--vb-dialogue-muted);
  border-radius: var(--ui-radius);
  background: rgb(255 255 255 / 8%);
}
.vb-dialogue-portrait::before, .vb-dialogue-portrait::after {
  content: '';
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  background: var(--vb-dialogue-muted);
}
.vb-dialogue-portrait[data-art]:not([data-art='']) {
  width: 6.5em;
  height: 6.5em;
  background-color: transparent;
  background-size: cover;
  background-position: center;
}
.vb-dialogue-portrait[data-art]:not([data-art=''])::before,
.vb-dialogue-portrait[data-art]:not([data-art=''])::after { display: none; }
@media (max-width: 30em) {
  .vb-dialogue-portrait[data-art]:not([data-art='']) { width: 4.5em; height: 4.5em; }
}
.vb-dialogue-portrait::before { top: 18%; width: 34%; height: 34%; border-radius: 50%; }
.vb-dialogue-portrait::after { top: 58%; width: 72%; height: 70%; border-radius: 50% 50% 0 0; }
.vb-dialogue-speaker {
  font-family: var(--ui-font-heading);
  font-weight: bold;
  color: var(--vb-dialogue-accent);
  overflow-wrap: anywhere;
}
.vb-dialogue-text { overflow-wrap: anywhere; cursor: pointer; }
.vb-dialogue-pending { color: transparent; }
.vb-dialogue-outcome {
  padding: var(--ui-space-1) var(--ui-space-2);
  border-left: 4px solid var(--vb-dialogue-accent);
  font-size: ${size(0.875)};
}
.vb-dialogue-outcome-title { font-weight: bold; }
.vb-dialogue-choices { list-style: none; padding: 0; display: flex; flex-direction: column; gap: var(--ui-space-1); }
.vb-dialogue-choice {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25em 0.5em;
  padding: var(--ui-space-1) var(--ui-space-2);
  border: 2px solid transparent;
  border-radius: var(--ui-radius);
  cursor: pointer;
  overflow-wrap: anywhere;
}
.vb-dialogue-choice[data-focused='true'] { border-color: var(--vb-dialogue-accent); background: rgb(255 255 255 / 12%); }
.vb-dialogue-choice[data-locked='true'] { opacity: 0.75; cursor: not-allowed; }
.vb-dialogue-choice[data-locked='true'] .vb-dialogue-choice-text { text-decoration: line-through; text-decoration-thickness: 1px; }
.vb-dialogue-number { font-weight: bold; }
.vb-dialogue-tag { display: inline-flex; gap: 0.25em; font-weight: bold; color: var(--vb-dialogue-accent); }
.vb-dialogue-odds { font-size: ${size(0.875)}; font-style: italic; border: 1px solid currentColor; border-radius: var(--ui-radius); padding: 0 0.4em; }
.vb-dialogue-reason { flex-basis: 100%; font-size: ${size(0.875)}; font-style: italic; }
.vb-dialogue-history {
  max-height: 14em;
  overflow-y: auto;
  padding: var(--ui-space-2);
  border: 2px solid var(--vb-dialogue-muted);
  border-radius: var(--ui-radius);
}
.vb-dialogue-history-title { font-size: ${size(1)}; font-family: var(--ui-font-heading); }
.vb-dialogue-history-list { list-style: none; padding: 0; display: flex; flex-direction: column; gap: var(--ui-space-1); }
.vb-dialogue-history-entry[data-kind='choice'] { padding-left: 1.5em; font-style: italic; color: var(--vb-dialogue-accent); }
.vb-dialogue-history-entry[data-kind='check'] { padding-left: 1.5em; font-size: ${size(0.875)}; }
.vb-dialogue-history-entry[data-kind='divider'] { text-align: center; font-size: ${size(0.875)}; border-top: 1px solid var(--vb-dialogue-muted); padding-top: var(--ui-space-1); }
.vb-dialogue-foot { display: flex; justify-content: space-between; align-items: center; gap: var(--ui-space-2); flex-wrap: wrap; }
.vb-dialogue-hint { font-size: ${size(0.875)}; font-style: italic; color: var(--vb-dialogue-muted); }
.vb-dialogue-history-button {
  font: inherit;
  font-size: ${size(0.875)};
  color: inherit;
  background: transparent;
  border: 2px solid var(--vb-dialogue-muted);
  border-radius: var(--ui-radius);
  padding: 0 var(--ui-space-2);
  cursor: pointer;
}
.vb-dialogue-announce {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.vb-panel.vb-class-select { width: min(64rem, 100%); max-width: 100%; }
.vb-class-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13em, 1fr));
  gap: var(--ui-space-3);
}
.vb-class-card {
  gap: var(--ui-space-1);
  padding: var(--ui-space-3);
  background: var(--ui-color-panel-raised);
  border: 2px solid var(--ui-color-text-muted);
  border-radius: var(--ui-radius);
  cursor: pointer;
}
.vb-class-card p, .vb-class-card ul { margin: 0; }
.vb-class-card ul { padding-left: 1.2em; }
.vb-class-card[aria-checked='true'] { border-color: var(--ui-color-text); background: var(--ui-color-accent); }
.vb-class-card[data-locked] { border-style: dashed; background: var(--ui-color-panel); cursor: not-allowed; }
.vb-class-lock {
  align-self: flex-start;
  padding: 0 var(--ui-space-1);
  border: 1px solid currentColor;
  border-radius: var(--ui-radius);
  font-size: 0.85em;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.vb-kit {
  position: absolute;
  right: var(--ui-space-3);
  top: var(--ui-space-3);
  max-width: 18em;
  font-size: ${size(0.875)};
}
.vb-kit[hidden] { display: none; }
.vb-kit p, .vb-kit ul { margin: 0; }
.vb-kit ul { padding-left: 1.2em; }
.vb-kit-title { font-weight: 700; }
.vb-panel.vb-title { min-width: min(22rem, 100%); text-align: center; }
.vb-title-menu {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--ui-space-2);
}
.vb-title-menu .vb-button { font-size: ${size(1.25)}; }
.vb-title-last { margin: 0; color: var(--ui-color-text-muted); font-size: ${size(0.875)}; }
.vb-title-build { margin: 0; color: var(--ui-color-text-muted); font-size: ${size(0.75)}; }
.vb-button[aria-disabled='true'] { opacity: 0.55; cursor: not-allowed; }
.vb-panel.vb-slots { width: min(48rem, 100%); }
.vb-slot-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
}
.vb-save-row { display: flex; gap: var(--ui-space-2); align-items: stretch; }
.vb-slot-choose {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--ui-space-3);
  text-align: left;
  padding: var(--ui-space-2);
}
.vb-slot-thumb {
  flex: none;
  width: 8em;
  height: 4.5em;
  object-fit: cover;
  border: 1px solid var(--ui-color-text-muted);
  border-radius: var(--ui-radius);
  background: var(--ui-color-backdrop);
}
.vb-slot-text { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.vb-slot-title { font-weight: 700; }
.vb-slot-detail, .vb-slot-reason { font-size: ${size(0.875)}; }
.vb-slot-reason { font-style: italic; }
.vb-slot-verb { flex: none; font-weight: 700; }
.vb-slot-empty { padding: var(--ui-space-3); font-style: italic; }
.vb-slot-warning, .vb-slot-error {
  margin: 0;
  padding: var(--ui-space-2) var(--ui-space-3);
  border-left: 4px solid var(--ui-color-warning);
  background: var(--ui-color-panel-raised);
}
.vb-slot-error[hidden] { display: none; }
.vb-slot-hint { margin: 0; color: var(--ui-color-text-muted); font-size: ${size(0.875)}; }
`;
}

export const UI_STYLE_ID = 'vb-ui-styles';

/** Adds the kit's stylesheet to `doc` once (later calls are no-ops). */
export function installUiStyles(doc: Document): void {
  if (doc.getElementById(UI_STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = UI_STYLE_ID;
  style.textContent = uiStyleSheet();
  doc.head.append(style);
}

/** WCAG relative luminance of an `#rrggbb` colour. */
export function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new RangeError(`not an #rrggbb colour: ${hex}`);
  const [r, g, b] = match.slice(1).map((part) => {
    const c = parseInt(part, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two `#rrggbb` colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
