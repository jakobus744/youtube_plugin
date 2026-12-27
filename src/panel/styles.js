// css custom properties vererben sich in shadow dom, daher greifen youtube tokens und themes
export const PANEL_CSS = `
:host { all: initial; }
* { box-sizing: border-box; scrollbar-width: thin; scrollbar-color: var(--tone2) transparent; }
.panel {
  --bg: var(--yt-sys-color-baseline--menu-background, #212121);
  --bg2: var(--yt-sys-color-baseline--raised-background, #2a2a2a);
  --fg: var(--yt-sys-color-baseline--text-primary, #f1f1f1);
  --fg2: var(--yt-sys-color-baseline--text-secondary, #aaa);
  --line: var(--yt-sys-color-baseline--outline, rgba(255,255,255,.12));
  --hover: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.08));
  --accent: var(--yt-sys-color-baseline--call-to-action, #3ea6ff);
  --tone: color-mix(in srgb, var(--fg) 8%, transparent); --tone2: color-mix(in srgb, var(--fg) 15%, transparent); --ok: #3fb950; --warn: #d29922; --fail: #f85149; --skip: #6e7681;
  position: fixed; z-index: 2250; top: 64px; right: 12px; bottom: 12px; width: min(440px, calc(100vw - 24px));
  min-width: min(300px, calc(100vw - 16px)); min-height: min(220px, calc(100vh - 16px)); max-width: calc(100vw - 16px); max-height: calc(100vh - 16px);
  display: flex; flex-direction: column; overflow: hidden; resize: both; border-radius: 16px;
  font: 400 14px/1.45 Roboto, "Segoe UI", Arial, sans-serif; color: var(--fg); background: var(--bg);
  box-shadow: 0 8px 40px rgba(0,0,0,.45); border: 1px solid var(--line);
}
.panel[hidden] { display: none; }
header { flex: none; display: flex; align-items: center; gap: 8px; padding: 12px 8px 8px 16px; cursor: move; user-select: none; touch-action: none; }
header button { cursor: pointer; }
header .logo { flex: 1; min-width: 0; font-weight: 700; font-size: 20px; line-height: 1.2; }
header .back { margin-left: -8px; }
.iconbtn { display: inline-flex; align-items: center; justify-content: center; padding: 0; width: 36px; height: 36px; border: 0; border-radius: 50%; background: none; color: var(--fg2); cursor: pointer; font-size: 16px; }
.iconbtn:hover { background: var(--hover); color: var(--fg); }
.nav { display: flex; align-items: center; gap: 16px; width: 100%; padding: 12px 0; border: 0; background: none; color: var(--fg); cursor: pointer; font: 500 15px/1.3 inherit; font-family: inherit; text-align: left; }
.nav .name { flex: 1; min-width: 0; }
.nav .extra { color: var(--fg2); font-weight: 400; font-size: 13px; }
.nav > svg:first-child { color: var(--accent); }
.nav > svg:last-child { color: var(--fg2); }
.nav:hover .name { text-decoration: underline; text-underline-offset: 3px; }
[hidden] { display: none !important; }
.keep { white-space: nowrap; }
.why { display: inline-flex; vertical-align: middle; margin: -8px 0 -8px -2px; padding: 8px; border: 0; background: none; color: var(--fg2); opacity: .7; cursor: pointer; }
.why[aria-expanded="true"] { color: var(--accent); opacity: 1; }
.pick:focus-visible, .nav:focus-visible, .why:focus-visible, .title:focus-visible, .btn:focus-visible, .select:focus-visible, .chip:focus-visible, .seg button:focus-visible, .switch:focus-visible, .iconbtn:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.parts { margin: 0 0 12px; }
.parts .seg { display: flex; }
.parts .seg button { flex: 1; padding: 9px 8px; font-size: 13px; }
.designs { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 16px 12px; margin: 4px 0 12px; }
.design { padding: 0; border: 0; background: none; color: var(--fg); cursor: pointer; font: 500 13px/1.3 inherit; font-family: inherit; text-align: left; }
.design .mini { display: flex; flex-direction: column; gap: 5px; padding: 8px 8px 10px; border-radius: 12px; box-shadow: 0 0 0 1px var(--line); }
.design i { display: block; height: 4px; border-radius: 2px; }
.design .pic { position: relative; height: 40px; margin-bottom: 3px; overflow: hidden; }
.design .bar { position: absolute; left: 0; bottom: 0; width: 45%; height: 3px; border-radius: 0; }
.design .pill { width: 30px; height: 9px; margin-top: 3px; border-radius: 5px; }
.design[aria-pressed="true"] .mini { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent); }
.design .name { display: flex; align-items: center; gap: 4px; margin-top: 8px; }
.design:focus-visible { outline: none; }
.design:focus-visible .mini { outline: 2px solid var(--fg); outline-offset: 5px; }
main { flex: 1 1 auto; min-height: 120px; overflow: hidden auto; overscroll-behavior: contain; padding: 12px 16px 24px; }
.flash { position: absolute; left: 16px; right: 16px; bottom: 16px; padding: 12px 16px; border-radius: 12px; background: var(--fg); color: var(--bg); font-size: 14px; }
h3 { margin: 28px 0 8px; font-size: 16px; line-height: 1.3; font-weight: 700; color: var(--fg); }
h3:first-child { margin-top: 4px; }
details { border-bottom: 1px solid var(--line); }
details > summary { list-style: none; cursor: pointer; padding: 14px 0; font-size: 15px; font-weight: 500; display: flex; align-items: center; gap: 8px; }
details > summary::-webkit-details-marker { display: none; }
details > summary::after { content: ''; flex: none; width: 8px; height: 8px; margin: -4px 4px 0 4px; border: solid var(--fg2); border-width: 0 2px 2px 0; transform: rotate(45deg); transition: transform .15s; }
details[open] > summary::after { transform: translateY(4px) rotate(225deg); }
details > summary .count { margin-left: auto; color: var(--fg2); font-weight: 400; font-size: 13px; }
details > summary:not(:has(.count))::after { margin-left: auto; }
details > .body { padding: 0 0 12px; }
.row { display: flex; align-items: center; gap: 16px; padding: 9px 0; }
.row .label { flex: 1; min-width: 0; }
.row .label small { display: block; color: var(--fg2); font-size: 12px; line-height: 1.4; margin-top: 2px; }
.row.stack { flex-direction: column; align-items: stretch; gap: 6px; }
.badge { display: inline-block; padding: 0 6px; border-radius: 6px; font-size: 11px; line-height: 18px; vertical-align: 1px; margin-left: 6px; background: var(--tone); color: var(--fg2); }
.badge.radical { background: rgba(248,81,73,.15); color: var(--fail); }
.badge.hits { min-width: 18px; text-align: center; }
.badge.hits.zero { opacity: .45; }
.seg { display: inline-flex; flex: none; padding: 2px; border-radius: 10px; background: var(--tone); }
.seg button { border: 0; border-radius: 8px; padding: 6px 9px; background: none; color: var(--fg2); cursor: pointer; font: 500 12px/1.2 inherit; font-family: inherit; }
.seg button:hover { color: var(--fg); }
.seg button[aria-pressed="true"] { background: var(--fg); color: var(--bg); }
input[type="text"], input[type="password"], input[type="number"], input[type="search"], textarea {
  font: inherit; color: var(--fg); background: var(--tone); border: 1px solid transparent; border-radius: 10px; padding: 7px 10px; min-width: 0; }
button.select { display: flex; align-items: center; justify-content: space-between; gap: 8px; max-width: 220px; min-width: 0; padding: 7px 8px 7px 12px; border: 0; border-radius: 10px; background: var(--tone); color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
button.select:hover, button.select:active { background: var(--tone2); }
button.select > span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
button.select > svg { color: var(--fg2); }
input:focus, textarea:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
textarea { width: 100%; min-height: 64px; resize: vertical; font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
input[type="number"] { width: 90px; }
input[type="search"] { width: 100%; }
input[type="color"] { width: 34px; height: 26px; padding: 0; border: 1px solid var(--line); border-radius: 6px; background: none; cursor: pointer; }
input[type="range"] { width: 130px; accent-color: var(--accent); }
.val { width: 58px; text-align: right; color: var(--fg2); font-variant-numeric: tabular-nums; font-size: 12px; }
.val.set { color: var(--fg); font-weight: 500; }
.switch { position: relative; flex: none; width: 40px; height: 24px; border-radius: 12px; border: 0; background: var(--tone2); cursor: pointer; transition: background .15s; }
.switch::after { content: ''; position: absolute; top: 4px; left: 4px; width: 16px; height: 16px; border-radius: 50%; background: var(--fg2); transition: transform .15s; }
.switch[aria-checked="true"] { background: var(--accent); }
.switch[aria-checked="true"]::after { transform: translateX(16px); background: var(--bg); }
.btn { border: 0; border-radius: 18px; padding: 9px 14px; background: var(--tone); color: var(--fg); cursor: pointer; font: 500 13px/1.2 inherit; font-family: inherit; }
.btn:hover { background: var(--tone2); }
.btn.primary { background: var(--fg); color: var(--bg); }
.btn.danger { color: var(--fail); }
.btn.tiny { padding: 6px 10px; font-size: 12px; }
.btns { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.reset { display: inline-flex; border: 0; background: none; color: var(--fg2); cursor: pointer; font-size: 13px; padding: 2px 4px; visibility: hidden; }
.reset.on { visibility: visible; }
.reset:hover { color: var(--fg); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { border: 0; border-radius: 8px; padding: 7px 11px; background: var(--tone); color: var(--fg); cursor: pointer; font: 500 12px/1.2 inherit; font-family: inherit; }
.chip[aria-pressed="true"] { background: var(--fg); color: var(--bg); }
.card > .head { display: flex; align-items: center; gap: 12px; }
.card > .head .title { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 12px 0; border: 0; background: none; color: var(--fg); cursor: pointer; text-align: left; font: 500 15px/1.3 inherit; font-family: inherit; }
.card > .head .title .dot { margin: 0; }
.card > .more { padding: 0 0 12px; }
.card .desc { margin: 0 52px 4px 0; color: var(--fg2); font-size: 13px; }
.status { display: flex; align-items: flex-start; gap: 10px; padding: 8px 0; }
.dot { flex: none; width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; background: var(--skip); }
.dot.ok { background: var(--ok); } .dot.warn { background: var(--warn); } .dot.fail { background: var(--fail); }
.status .txt { flex: 1; min-width: 0; }
.status .txt small { display: block; color: var(--fg2); font-size: 11px; word-break: break-word; }
.summary { display: flex; gap: 12px; margin: 4px 0 8px; font-size: 12px; }
.summary span b { font-size: 15px; margin-right: 3px; }
.muted { color: var(--fg2); font-size: 12px; }
.hint { color: var(--fg2); font-size: 11px; margin: 4px 0; }
.err { color: var(--fail); font-size: 11px; }
.orderlist { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; }
.orderlist .item { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border: 1px solid var(--line); border-radius: 8px; }
.orderlist .item span { flex: 1; }
.pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 10px 0; border: 0; background: none; color: var(--fg); cursor: pointer; text-align: left; font: 500 15px/1.3 inherit; font-family: inherit; }
.pick > .mark { flex: none; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; box-shadow: inset 0 0 0 2px var(--fg2); }
.pick[aria-pressed="true"] > .mark { background: var(--accent); color: var(--bg); box-shadow: none; }
.profiles .prow { display: flex; align-items: center; gap: 8px; }
.kbd { font-family: ui-monospace, Consolas, monospace; font-size: 11px; padding: 3px 8px; min-width: 90px; text-align: center; }
.kbd.rec { outline: 2px solid var(--accent); }
/* handy: ein blatt von unten, volle breite, zeilen in daumengroesse */
@media (max-width: 600px) {
  .panel { left: 0 !important; right: 0 !important; top: auto !important; bottom: 0 !important; width: auto !important; max-width: none; height: 88vh !important; max-height: 88vh; resize: none; border: 0; border-radius: 24px 24px 0 0; box-shadow: 0 0 0 100vmax rgba(0,0,0,.6); }
  header { cursor: default; padding: 16px 8px 8px 20px; }
  main { padding: 12px 20px 32px; }
  /* auswahl mit mehreren stufen passt nicht neben den text */
  .row:has(> .seg) { flex-wrap: wrap; gap: 8px; }
  .row:has(> .seg) > .label { flex-basis: 100%; }
  .row:has(> .seg) > .seg { flex: 1; }
  .row > .seg button { flex: 1; }
  .row:has(> .select) { flex-wrap: wrap; gap: 8px; }
  .row:has(> .select) > .label { flex-basis: 100%; }
  .row > .select { flex: 1; width: 100%; max-width: none; }
}
@media (pointer: coarse) {
  .panel { font-size: 15px; }
  .nav { padding: 14px 0; font-size: 16px; }
  .seg button { padding: 10px 9px; font-size: 13px; }
  .switch { width: 52px; height: 32px; border-radius: 16px; }
  .switch::after { top: 6px; left: 6px; width: 20px; height: 20px; }
  .switch[aria-checked="true"]::after { transform: translateX(20px); }
  .btn { padding: 12px 16px; border-radius: 22px; font-size: 14px; }
  .btn.tiny { padding: 9px 12px; font-size: 13px; }
  .chip { padding: 10px 12px; font-size: 13px; }
  .iconbtn { width: 44px; height: 44px; }
  .row .label small { font-size: 13px; }
  input[type="text"], input[type="password"], input[type="number"], input[type="search"] { padding: 10px 12px; font-size: 15px; }
  button.select { min-height: 48px; padding: 10px 12px 10px 14px; border-radius: 12px; }
  input[type="range"] { width: 120px; }
}
.log { font-family: ui-monospace, Consolas, monospace; font-size: 11px; white-space: pre-wrap; word-break: break-word; color: var(--fg2); max-height: 200px; overflow: auto; }
`
