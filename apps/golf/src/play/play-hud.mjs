/* The play mode's screen, laid out as a golf broadcast and drawn in the
   detailed course's own language (its glass, its small spaced capitals for
   labels, Outfit's tabular figures for every number, turf green, amber and water blue).

   - Top left, the scorebug: the hole, its par, length and index, its name from
     the course guide (it opens the guide), the stroke and the round so far.
     Under it the distance panel: the pin, how it plays, the green's back,
     middle and front (the rangefinder's ladder), a target and the hazards.
   - Top right, the buttons, the conditions card (a wind dial turned to the aim,
     the lie % with its bar and the slope, the weather and the ground) and the
     hole map.
   - Bottom left the club and the shot's setup; bottom right the swing; between
     them, after a shot, its numbers as one strip.
   - The flyover and the replays are letterboxed, with a lower third.

   The detailed course's own panels step aside while a game is on (body.pl-on).

   Lätt 3D's caddie (7 December): the green's slope legend over the quick pills
   while the grid is drawn, the hole's height profile in the course guide (and a
   compact one under the distances in Målvy, Översikt and Ovanifrån), the hazards
   ahead as rows to aim at, and the whole bag behind the club's name. */
import { createSlopeLegend } from '../ui/green-slope-legend.mjs';
import { createElevationProfile } from '../ui/elevation-profile.mjs';

const HIDDEN = ['#courseNav', '#menuToggle', '#card', '#railBackdrop', '#rail', '#leftStack', '#kikGreen', '#kikOut',
  '#note', '#holesContainer', '#mini', '#hint', '#mobileHudBar', '#uiToggle', '#cleanExit', '#tourCard', '#kikTag',
  '#gpsStatus', '#v2TerrainBadge', '#navDrawer', '.det-hud'];

const CSS = `
body.pl-on ${HIDDEN.join(',body.pl-on ')},body.pl-on .hole-marker{display:none!important}
body.pl-on canvas{touch-action:none}
.pl-hud{--ink:var(--bv-ink-1);--dim:var(--bv-ink-2);--faint:var(--bv-ink-3);--turf:var(--bv-turf);--turf-hi:var(--bv-turf-hi);--amber:var(--bv-warn);--water:var(--bv-water);--sand:var(--bv-sand);
  --edge:var(--bv-hairline);--ease:var(--bv-ease);--gap:max(14px,env(safe-area-inset-left));
  position:fixed;inset:0;z-index:40;pointer-events:none;font-family:var(--bv-font);color:var(--ink);-webkit-font-smoothing:antialiased}
.pl-hud>*{pointer-events:auto}
.pl-hud [hidden]{display:none!important}
.pl-glass{background:var(--bv-surface-glass);backdrop-filter:blur(20px) saturate(1.25);-webkit-backdrop-filter:blur(20px) saturate(1.25);
  border:1px solid var(--bv-hairline-strong);border-radius:var(--bv-radius-card);box-shadow:var(--bv-shadow-hud)}
.pl-k{font:650 var(--bv-type-caption)/1.1 var(--bv-font);letter-spacing:.12em;text-transform:uppercase;color:var(--faint)}
.pl-n{font-family:var(--bv-font);font-variant-numeric:tabular-nums;font-weight:600}
.pl-hud button{font-family:inherit}
.pl-hud :focus-visible{outline:2px solid var(--bv-focus);outline-offset:2px}

/* -- the columns -- */
.pl-left{position:absolute;left:var(--gap);top:max(14px,env(safe-area-inset-top));display:flex;flex-direction:column;align-items:flex-start;gap:10px;pointer-events:none}
.pl-left:has(.pl-guide:not([hidden])){z-index:30}
.pl-right{position:absolute;right:max(14px,env(safe-area-inset-right));top:max(14px,env(safe-area-inset-top));display:flex;flex-direction:column;align-items:flex-end;gap:10px;pointer-events:none}
.pl-left>*,.pl-right>*{pointer-events:auto}

/* -- the scorebug -- */
.pl-bugwrap{position:relative}
.pl-bug{display:flex;align-items:stretch;padding:0;overflow:hidden;color:inherit;text-align:left;cursor:pointer;min-height:68px;transition:border-color .2s}
.pl-bug:hover{border-color:rgba(160,230,185,.32)}
.pl-bug[aria-expanded=true]{border-color:var(--turf)}
.pl-bug-hole{display:grid;place-content:center;justify-items:center;min-width:62px;padding:0 10px;background:linear-gradient(160deg,#6fe08a,#3fae5d);color:#07170d}
.pl-bug-hole small{font:750 var(--bv-type-caption)/1 var(--bv-font);letter-spacing:.12em;text-transform:uppercase;opacity:.8}
.pl-bug-hole b{font:700 30px/1 var(--bv-font);font-variant-numeric:tabular-nums;margin-top:2px}
.pl-bug-main{display:grid;align-content:center;gap:3px;padding:9px 14px 9px 13px;min-width:0}
.pl-bug-name{font-size:16px;font-weight:650;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:230px}
.pl-bug-guide{display:flex;align-items:center;gap:5px;font-size:11.5px;color:var(--dim)}
.pl-bug-guide svg{width:13px;height:13px;flex:none}
.pl-dots{display:inline-flex;gap:3px;margin-left:4px}
.pl-dots i{width:6px;height:6px;border-radius:50%;background:var(--turf)}
.pl-bug-score{display:grid;place-content:center;justify-items:center;min-width:62px;padding:0 12px;border-left:1px solid var(--edge);background:rgba(0,0,0,.16)}
.pl-bug-score small{font:650 var(--bv-type-caption)/1 var(--bv-font);letter-spacing:.12em;text-transform:uppercase;color:var(--faint)}
.pl-bug-score b{font:700 24px/1.05 var(--bv-font);font-variant-numeric:tabular-nums}
.pl-bug-score em{font:600 11.5px/1 var(--bv-font);font-variant-numeric:tabular-nums;font-style:normal;color:var(--dim);margin-top:2px}
.pl-bug-score em.under{color:var(--turf-hi)}.pl-bug-score em.over{color:#ffb48a}

/* -- the course guide -- */
.pl-guide{position:absolute;left:0;top:calc(100% + 8px);width:min(400px,calc(100vw - 28px));padding:16px 18px 14px;z-index:3;animation:pl-rise .28s var(--ease)}
.pl-guide h3{margin:4px 0 2px;font-size:19px;font-weight:700}
.pl-guide .pl-guide-sub{margin:0 0 10px;font-size:12.5px;color:var(--dim)}
.pl-guide p{margin:0 0 10px;font-size:14.5px;line-height:1.55}
.pl-guide .pl-guide-from{font-size:11.5px;color:var(--faint);margin:0}
.pl-guide-close{position:absolute;right:8px;top:8px;width:40px;height:40px;border:0;border-radius:10px;background:rgba(255,255,255,.06);color:var(--dim);font-size:17px;cursor:pointer}

/* -- the distance panel -- */
.pl-dist{display:grid;grid-template-columns:auto auto;align-items:center;gap:6px 18px;padding:12px 16px 12px 16px;min-width:0}
.pl-dist-main{display:grid;gap:3px}
.pl-dist-big{font:700 38px/1 var(--bv-font);font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.pl-dist-big small{font:600 14px/1 Outfit,sans-serif;color:var(--dim);margin-left:3px;letter-spacing:0}
.pl-dist-plays{font-size:13px;color:var(--dim)}
.pl-dist-plays b{color:var(--ink);font-family:var(--bv-font);font-variant-numeric:tabular-nums;font-weight:600}
.pl-ladder{display:grid;gap:3px;padding-left:16px;border-left:1px solid var(--edge)}
.pl-ladder span{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.pl-ladder i{font:650 var(--bv-type-caption)/1 var(--bv-font);font-style:normal;letter-spacing:.1em;text-transform:uppercase;color:var(--faint)}
.pl-ladder b{font:600 var(--bv-type-body)/1.15 var(--bv-font);font-variant-numeric:tabular-nums;color:var(--dim)}
.pl-ladder .mid i{color:var(--bv-signal)}.pl-ladder .mid b{font-size:var(--bv-type-title3);color:var(--bv-signal)}
.pl-dist-rows{grid-column:1/-1;display:grid;gap:6px}
.pl-dist-rows:empty{display:none}
.pl-row-item{display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:10px;background:rgba(255,255,255,.05);font-size:13px}
.pl-row-item svg{width:15px;height:15px;flex:none}
.pl-row-item b{font-family:var(--bv-font);font-variant-numeric:tabular-nums;font-weight:600}
.pl-row-item.water{color:#bfe8f7}.pl-row-item.water svg{color:var(--water)}
.pl-row-item.sand{color:#f1e5c2}.pl-row-item.sand svg{color:var(--sand)}
.pl-row-item.target svg{color:var(--amber)}
.pl-row-item button{margin-left:auto;width:26px;height:26px;border:0;border-radius:8px;background:rgba(255,255,255,.08);color:var(--dim);cursor:pointer}

/* -- the buttons -- */
.pl-top{display:flex;align-items:center;gap:8px}
.pl-cam-group{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:var(--bv-radius-control-touch)}
.pl-cam-group .pl-btn{min-width:40px;min-height:40px;padding:0 11px;border:1px solid transparent;border-radius:var(--bv-radius-control);background:transparent;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none}
.pl-cam-group .pl-btn:hover{background:var(--bv-surface-2);border-color:transparent}
.pl-cam-group .pl-btn[aria-pressed=true]{background:var(--bv-surface-3);border-color:var(--bv-selected-border);color:var(--ink)}
.pl-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-width:46px;min-height:46px;padding:0 14px;border-radius:var(--bv-radius-control-touch);font:600 var(--bv-type-body) var(--bv-font);color:inherit;cursor:pointer;transition:border-color var(--bv-dur-state),background var(--bv-dur-state),transform var(--bv-dur-press)}
.pl-btn:hover{border-color:rgba(160,230,185,.34)}
.pl-btn:active{transform:scale(.97)}
.pl-btn[aria-pressed=true]{background:var(--bv-surface-3);border-color:var(--bv-selected-border);color:var(--ink)}
.pl-btn svg{width:19px;height:19px;flex:none}
.pl-btn.pl-live-btn svg{color:var(--turf-hi)}

/* -- the conditions card -- */
.pl-cond{width:224px;padding:10px 13px;display:grid;gap:6px}
.pl-wind{display:flex;align-items:center;gap:11px}
.pl-dial{width:52px;height:52px;flex:none;overflow:visible}
.pl-dial .ring{fill:rgba(0,0,0,.22);stroke:rgba(160,230,185,.22);stroke-width:1.2}
.pl-dial .tick{stroke:rgba(234,243,236,.35);stroke-width:1.4;stroke-linecap:round}
.pl-dial .aim{fill:var(--turf)}
.pl-dial .arrow{fill:var(--water);transform:rotate(var(--deg,0deg));transition:transform .5s var(--ease)}
.pl-dial .hub{fill:var(--bv-surface-opaque);stroke:var(--water);stroke-width:1.5}
.pl-wind.calm .arrow{opacity:.25}
.pl-wind-text{display:grid;gap:2px}
.pl-wind-text b{font:700 var(--bv-type-title2)/1 var(--bv-font);font-variant-numeric:tabular-nums}
.pl-wind-text b small{font:600 var(--bv-type-caption) var(--bv-font);color:var(--dim);margin-left:3px}
.pl-wind-text>span{font-size:var(--bv-type-footnote);color:var(--dim)}
.pl-cond-row{display:flex;align-items:baseline;gap:8px;padding-top:6px;border-top:1px solid var(--edge);font-size:var(--bv-type-footnote)}
.pl-cond-row .pl-k{min-width:44px}
.pl-cond-row b{font-weight:650}
.pl-cond-row em{margin-left:auto;font:600 var(--bv-type-footnote) var(--bv-font);font-variant-numeric:tabular-nums;font-style:normal}
.pl-cond-row em.warn{color:var(--amber)}
.pl-liebar{display:block;height:4px;margin:-2px 0 0 52px;border-radius:var(--bv-radius-pill);background:var(--bv-surface-2);overflow:hidden}
.pl-liebar i{display:block;height:100%;width:calc(var(--p,1) * 100%);border-radius:var(--bv-radius-pill);background:linear-gradient(90deg,var(--amber),var(--turf));transition:width .4s var(--ease)}
.pl-cond-sub{margin:-3px 0 0 52px;font-size:var(--bv-type-caption);color:var(--dim)}
.pl-cond-sub:empty{display:none}

/* -- the hole map -- */
.pl-map-slot{display:flex;justify-content:flex-end}
.pl-map{position:relative;width:224px;height:300px;padding:0;overflow:hidden;border-radius:16px}
.pl-map.small{width:104px;height:150px}
.pl-map canvas{position:absolute;inset:0;width:100%;height:100%}
.pl-map-over{cursor:crosshair}
.pl-map.small .pl-map-over{cursor:zoom-in}
.pl-map-size{position:absolute;right:6px;top:6px;width:28px;height:28px;border:0;border-radius:9px;background:rgba(9,18,14,.66);color:#eaf3ec;cursor:pointer}
.pl-map-size::before{content:'–';font:700 15px/28px Outfit,system-ui,sans-serif}
.pl-map.small .pl-map-size::before{content:'+'}
.pl-map::after{content:'Hålkarta';position:absolute;left:10px;top:9px;font:650 var(--bv-type-caption)/1 var(--bv-font);letter-spacing:.1em;text-transform:uppercase;color:rgba(234,243,236,.78);text-shadow:0 1px 3px rgba(0,0,0,.6);pointer-events:none}
.pl-map.is-drop{border-color:var(--amber);box-shadow:0 0 0 2px rgba(240,162,58,.38),var(--bv-shadow-hud)}
.pl-map.is-drop::after{content:'Släpp boll';color:var(--amber)}
.pl-map.small::after,.pl-map.small .pl-map-readout{display:none}
.pl-map-readout{position:absolute;left:8px;bottom:8px;padding:3px 8px;border-radius:8px;background:rgba(8,20,14,.84);border:1px solid rgba(255,255,255,.16);font:650 11px/1.2 var(--bv-font);font-variant-numeric:tabular-nums;color:#eaf3ec;pointer-events:none;z-index:2;white-space:nowrap}

/* -- the dock: club and setup -- */
.pl-dock{position:absolute;left:var(--gap);bottom:max(16px,env(safe-area-inset-bottom));display:flex;align-items:stretch;gap:8px}
.pl-clubs{display:flex;align-items:stretch;padding:4px}
.pl-clubs button{width:44px;border:0;background:transparent;color:var(--dim);font-size:22px;cursor:pointer;border-radius:12px;transition:background .15s,color .15s}
.pl-clubs button:hover{background:rgba(255,255,255,.06);color:var(--ink)}
.pl-club{display:grid;align-content:center;justify-items:center;gap:2px;min-width:132px;padding:6px 6px}
.pl-club b{font-size:19px;font-weight:700;line-height:1.1}
.pl-club span.pl-n{font-size:12.5px;color:var(--dim);font-weight:500}
.pl-setup-btn{display:grid;align-content:center;justify-items:start;gap:3px;min-width:124px;padding:8px 14px;text-align:left;color:inherit;cursor:pointer;transition:border-color var(--bv-dur-state),background var(--bv-dur-state)}
.pl-setup-top{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}
.pl-chev{font-style:normal;font-size:var(--bv-type-caption);color:var(--faint);transition:transform var(--bv-dur-state)}
.pl-setup-btn[aria-expanded=true]{border-color:var(--turf);background:var(--bv-surface-solid)}
.pl-setup-btn[aria-expanded=true] .pl-chev{transform:rotate(180deg);color:var(--turf-hi)}
.pl-setup-btn.is-custom{border-color:var(--bv-selected-border)}
.pl-setup-btn.is-custom b{color:var(--turf-hi)}
.pl-setup-btn b{font-size:var(--bv-type-body);white-space:nowrap}
.pl-setup-panel{position:absolute;left:0;bottom:calc(100% + 10px);width:min(480px,calc(100vw - 28px));padding:14px 16px;background:var(--bv-surface-solid);box-shadow:var(--bv-shadow-2);animation:pl-rise .25s var(--ease);z-index:25}
.pl-setup-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--edge)}
.pl-setup-reset{margin-left:auto;min-height:36px;padding:0 12px;border:1px solid var(--bv-hairline-strong);border-radius:var(--bv-radius-pill);background:var(--bv-surface-2);color:var(--turf-hi);font:650 var(--bv-type-caption)/1 var(--bv-font);cursor:pointer}
.pl-setup-close{position:relative;width:36px;height:36px;border:1px solid var(--edge);border-radius:var(--bv-radius-pill);background:var(--bv-surface-2);color:var(--dim);font:600 var(--bv-type-headline)/1 var(--bv-font);cursor:pointer}
.pl-setup-head .pl-setup-reset[hidden]+.pl-setup-close{margin-left:auto}
.pl-setup-panel .pl-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:6px 0}
.pl-setup-panel .pl-row>span{min-width:46px}
.pl-setup-panel .pl-seg{flex-wrap:wrap;justify-content:flex-end}
.pl-setup-panel .pl-seg button{min-width:52px;min-height:38px;padding:0 9px}
.pl-setup-panel .pl-row.off{opacity:.38;pointer-events:none}
.pl-keys{margin:10px 0 0;font-size:var(--bv-type-caption);color:var(--faint)}
@media(pointer:coarse){.pl-keys{display:none}}
.pl-hud:has(.pl-setup-panel:not([hidden])) .pl-quick-bar{opacity:0;pointer-events:none}

/* -- the swing -- */
.pl-swing{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom));display:grid;justify-items:center;gap:8px}
.pl-swing-stage{position:relative;display:grid;place-items:center}
.pl-swing[data-method=tap] .pl-swing-stage{display:none}
.pl-swing-fb{position:absolute;right:calc(100% + 12px);bottom:24px;padding:8px 10px;border-radius:14px;pointer-events:none;opacity:0;transform:translateX(8px);transition:opacity .22s,transform .24s var(--ease)}
.pl-swing-fb.show{opacity:1;transform:none}
.pl-swing-fb.good{border-color:rgba(111,224,138,.45)}
.pl-swing-fb.bad{border-color:rgba(240,162,58,.48)}
.pl-fb-grid{display:grid;grid-template-columns:repeat(4,minmax(46px,1fr));gap:6px;text-align:center}
.pl-fb-grid>div{display:grid;gap:2px;padding:0 4px;border-left:1px solid rgba(255,255,255,.08)}
.pl-fb-grid>div:first-child{border-left:0}
.pl-fb-grid small{font:650 9.5px/1 var(--bv-font);letter-spacing:.1em;text-transform:uppercase;color:var(--faint)}
.pl-fb-grid b{font:700 12.5px/1.15 var(--bv-font);font-variant-numeric:tabular-nums;color:var(--ink);white-space:nowrap}
.pl-swing-fb.good .pl-fb-grid b{color:var(--turf-hi)}
.pl-swing-fb.bad .pl-fb-grid b{color:#ffd093}

/* -- EA-style quick actions, caddie read, live flight telemetry, heartbeat & spin pad -- */
.pl-caddie{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:var(--bv-radius-control);background:rgba(95,208,122,.10);border:1px solid rgba(95,208,122,.22);border-left:3px solid var(--turf);font-size:var(--bv-type-footnote);line-height:1.3;color:var(--ink)}
.pl-caddie::before{content:'CADDIE';font:750 var(--bv-type-caption)/1 var(--bv-font);letter-spacing:.1em;color:var(--turf-hi);flex:none}
.pl-quick-bar{position:absolute;left:var(--gap);bottom:calc(max(16px,env(safe-area-inset-bottom)) + 78px);display:flex;flex-wrap:wrap;gap:6px;max-width:min(480px,calc(100vw - 150px));transition:opacity var(--bv-dur-state)}
.pl-qpill{display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 12px;border-radius:var(--bv-radius-pill);font:650 var(--bv-type-caption)/1 var(--bv-font);color:var(--ink);cursor:pointer;transition:border-color var(--bv-dur-state),background var(--bv-dur-state),transform var(--bv-dur-press)}
.pl-qpill:hover{border-color:rgba(160,230,185,.38)}
.pl-qpill:active{transform:scale(.97)}
.pl-qpill[aria-pressed=true]{border-color:var(--amber);color:#ffe4b8;background:rgba(240,162,58,.18)}
.pl-qpill.mulligan{border-color:rgba(240,162,58,.45);color:#ffdca3}
.pl-telemetry{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%) translateY(14px);display:flex;align-items:stretch;gap:0;padding:8px 6px;border-radius:16px;opacity:0;pointer-events:none;transition:opacity .25s,transform .3s var(--ease);z-index:41}
.pl-telemetry.show{opacity:1;transform:translateX(-50%) translateY(0)}
.pl-tel-cell{display:grid;justify-items:center;gap:2px;padding:2px 14px;border-left:1px solid rgba(255,255,255,.10)}
.pl-tel-cell:first-child{border-left:0}
.pl-tel-cell small{font:650 10px/1 var(--bv-font);letter-spacing:.12em;text-transform:uppercase;color:var(--faint)}
.pl-tel-cell b{font:700 18px/1.1 var(--bv-font);font-variant-numeric:tabular-nums;color:var(--ink)}
.pl-tel-cell.hi b{color:var(--turf-hi)}
.pl-apex{position:fixed;left:0;top:0;transform:translate(-50%,-125%);padding:4px 9px;border-radius:999px;background:rgba(8,20,14,.84);border:1px solid rgba(255,217,125,.55);color:#ffe7a3;font:700 11.5px/1 var(--bv-font);font-variant-numeric:tabular-nums;pointer-events:none;opacity:0;transition:opacity .22s;z-index:39}
.pl-apex.show{opacity:1}
.pl-target-tag{position:fixed;left:0;top:0;transform:translate(-50%,-140%);padding:5px 11px;border-radius:999px;background:rgba(8,20,14,.88);border:1px solid rgba(240,162,58,.58);color:#fff2d6;font:700 12.5px/1.15 var(--bv-font);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .16s;z-index:39;box-shadow:0 6px 20px rgba(0,0,0,.35)}
.pl-target-tag.show{opacity:1}
.pl-target-tag small{color:var(--dim);font-weight:600;margin-left:6px}
.pl-lab-strip{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);display:none;align-items:stretch;padding:6px 4px;border-radius:14px;z-index:40}
.pl-lab-strip.show{display:flex}
.pl-lab-strip .pl-tel-cell{padding:2px 12px}
.pl-lab-strip .pl-tel-cell b{font-size:15px}
.pl-heartbeat{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .35s;z-index:38;background:radial-gradient(ellipse at center,transparent 48%,rgba(120,16,24,.34) 100%)}
.pl-heartbeat.show{opacity:1;animation:pl-hb 0.9s ease-in-out infinite}
@keyframes pl-hb{0%,100%{opacity:.55}35%{opacity:1}}
.pl-spinpad{position:fixed;right:max(18px,env(safe-area-inset-right));bottom:calc(max(18px,env(safe-area-inset-bottom)) + 84px);display:none;grid-template-columns:repeat(3,38px);gap:4px;padding:8px;border-radius:16px;z-index:41}
.pl-spinpad.show{display:grid}
.pl-spinpad span{grid-column:1/-1;text-align:center;font:700 10px/1.1 var(--bv-font);letter-spacing:.1em;text-transform:uppercase;color:var(--turf-hi);margin-bottom:2px}
.pl-spinpad button{width:38px;height:38px;border:1px solid var(--bv-hairline-strong);border-radius:10px;background:var(--bv-surface-2);color:var(--ink);font:700 16px/1 var(--bv-font);cursor:pointer}
.pl-spinpad button:active,.pl-spinpad button.hit{background:rgba(95,208,122,.28);border-color:var(--turf)}
.pl-ntp-bar{position:fixed;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);display:none;align-items:center;gap:14px;padding:8px 16px;border-radius:var(--bv-radius-pill);font-size:var(--bv-type-footnote);z-index:41}
.pl-ntp-bar.show{display:inline-flex}
.pl-ntp-bar b{color:var(--turf-hi);font-variant-numeric:tabular-nums}
@media (max-width:960px){
  .pl-ntp-bar{top:calc(max(14px,env(safe-area-inset-top)) + 76px);max-width:calc(100vw - 24px);padding:6px 12px;gap:10px;font-size:var(--bv-type-caption)}
}
.pl-hole-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:8px;margin:4px 0 12px}
.pl-hole-card{display:grid;justify-items:center;gap:3px;padding:10px 6px;border-radius:12px;border:1px solid var(--bv-hairline-strong);background:var(--bv-surface-2);color:var(--ink);cursor:pointer;font-family:var(--bv-font);transition:border-color .16s,background .16s}
.pl-hole-card:hover{background:var(--bv-surface-3);border-color:var(--bv-selected-border)}
.pl-hole-card.current{border-color:var(--bv-selected-border);background:var(--bv-surface-3)}
.pl-hole-card b{font:750 18px/1 var(--bv-font);font-variant-numeric:tabular-nums}
.pl-hole-card small{font:600 11px/1 var(--bv-font);color:var(--dim)}
.pl-hole-card em{font:700 11px/1 var(--bv-font);font-style:normal;color:var(--turf-hi)}
.pl-guide-actions{display:flex;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--edge)}
.pl-guide-actions .pl-btn{min-height:42px;padding:0 12px;font-size:13px}
.pl-pal-row{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
.pl-pal-btn{display:inline-flex;align-items:center;gap:6px;min-height:42px;padding:0 10px;border:1px solid var(--bv-hairline-strong);border-radius:10px;background:var(--bv-surface-2);color:var(--dim);font:600 12px/1 var(--bv-font);cursor:pointer}
.pl-pal-btn i{width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)}
.pl-pal-btn[aria-pressed=true]{background:var(--bv-surface-3);border-color:var(--bv-selected-border);color:var(--ink)}
.pl-method{display:inline-flex;padding:2px;border-radius:var(--bv-radius-control-touch);background:var(--bv-surface-solid);border:1px solid var(--bv-hairline-strong)}
.pl-method button{min-width:44px;min-height:44px;padding:0 6px;border:1px solid transparent;border-radius:var(--bv-radius-control);background:transparent;color:var(--dim);font:650 var(--bv-type-footnote) var(--bv-font);cursor:pointer}
.pl-method button[aria-pressed=true]{background:var(--bv-surface-3);border-color:var(--bv-selected-border);color:var(--ink)}
.pl-pad{position:relative;width:88px;height:214px;border-radius:44px;background:linear-gradient(180deg,rgba(20,38,29,.84),rgba(8,17,12,.86));border:1px solid var(--edge);touch-action:none;cursor:grab;overflow:hidden;backdrop-filter:blur(18px);box-shadow:0 12px 34px rgba(0,0,0,.28);transition:border-color .14s,box-shadow .14s}
.pl-swing.active .pl-pad{cursor:grabbing;border-color:var(--turf)}
.pl-swing.on-target .pl-pad{border-color:var(--turf-hi);box-shadow:0 0 0 2px rgba(111,224,138,.36),0 12px 34px rgba(0,0,0,.28)}
.pl-center-rail{position:absolute;left:50%;top:12px;bottom:12px;width:2px;margin-left:-1px;border-radius:2px;background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(111,224,138,.34),rgba(255,255,255,.06));pointer-events:none}
.pl-pad-fill{position:absolute;left:0;right:0;top:0;height:calc(var(--p,0) * 82%);background:linear-gradient(var(--turf),#2f9a52);opacity:.85;transition:height .05s}
.pl-swing.over .pl-pad-fill{background:linear-gradient(var(--turf),var(--amber))}
.pl-mark{position:absolute;left:14px;right:14px;top:calc(var(--at) * 82%);height:1px;background:rgba(234,243,236,.24)}
.pl-mark::after{content:attr(data-pct);position:absolute;right:0;top:-11px;font:650 var(--bv-type-caption)/1 var(--bv-font);font-variant-numeric:tabular-nums;color:rgba(234,243,236,.42);pointer-events:none}
.pl-mark.full{height:2px;background:rgba(234,243,236,.7)}
.pl-mark.full::after{color:rgba(234,243,236,.72)}
.pl-knob{position:absolute;left:50%;top:calc(6px + var(--p,0) * 82%);width:60px;height:60px;margin-left:-30px;border-radius:var(--bv-radius-pill);background:radial-gradient(circle at 34% 28%,#fff,#e4ebe2);box-shadow:0 5px 14px rgba(0,0,0,.42),inset 0 -4px 7px rgba(0,0,0,.14),inset 0 2px 3px rgba(255,255,255,.9);transform:translateX(calc(var(--drift,0) * 22px));transition:box-shadow var(--bv-dur-press)}
.pl-swing.active .pl-knob{box-shadow:0 0 0 2px rgba(111,224,138,.65),0 6px 16px rgba(0,0,0,.45),inset 0 -4px 7px rgba(0,0,0,.14)}
.pl-swing.on-target .pl-knob{box-shadow:0 0 0 3px rgba(255,210,63,.85),0 6px 18px rgba(0,0,0,.45)}
.pl-target{position:absolute;left:6px;right:6px;top:calc(6px + 30px + var(--target,0) * 82% - 1px);height:3px;border-radius:2px;background:var(--amber);display:none;box-shadow:0 0 8px rgba(240,162,58,.7);transition:background .1s,box-shadow .1s}
.pl-swing.on-target .pl-target{background:#fff4cc;box-shadow:0 0 12px rgba(255,224,128,.95)}
.pl-swing.has-target .pl-target{display:block}
.pl-meter-target{position:absolute;top:0;bottom:0;left:calc(10% + var(--target,0) * 82%);width:3px;margin-left:-1.5px;background:var(--amber);display:none}
.pl-swing.has-target .pl-meter-target{display:block}
.pl-line{position:absolute;left:12px;right:12px;top:36px;height:2px;background:var(--amber);opacity:0}
.pl-swing.active .pl-line{opacity:.9}
.pl-meter,.pl-tap{display:none}
.pl-swing[data-method=tap] .pl-pad{display:none}
.pl-swing[data-method=tap] .pl-meter{display:block;position:relative;width:min(360px,62vw);height:28px;border-radius:14px;background:linear-gradient(180deg,rgba(20,38,29,.84),rgba(8,17,12,.86));border:1px solid var(--edge);overflow:hidden}
.pl-meter-fill{position:absolute;left:10%;top:0;bottom:0;width:calc(var(--p,0) * 82%);background:linear-gradient(90deg,#2f9a52,var(--turf))}
.pl-meter-zone{position:absolute;left:calc(10% - 16px);top:0;bottom:0;width:32px;background:linear-gradient(90deg,transparent,rgba(111,224,138,.36) 34%,rgba(240,162,58,.52) 50%,rgba(111,224,138,.36) 66%,transparent);pointer-events:none}
.pl-meter-sweet{position:absolute;left:calc(10% - 2.5px);top:0;bottom:0;width:5px;background:var(--amber);box-shadow:0 0 8px rgba(240,162,58,.7)}
.pl-meter-marker{position:absolute;top:-2px;bottom:-2px;left:calc(10% + var(--m,0) * 82%);width:4px;margin-left:-2px;background:#fff;border-radius:2px}
.pl-swing[data-method=tap] .pl-tap{display:block;min-width:150px;min-height:56px;border-radius:var(--bv-radius-card);border:0;background:var(--bv-action);color:var(--bv-on-action);font:800 var(--bv-type-title3) var(--bv-font);cursor:pointer;box-shadow:var(--bv-shadow-1);transition:transform var(--bv-dur-press)}
.pl-swing[data-method=tap] .pl-tap:active{transform:scale(.98)}
.pl-swing.off{opacity:.32;pointer-events:none}
.pl-swing-hint{max-width:100%;padding:3px 6px;border-radius:6px;background:rgba(8,22,14,.9);color:#e1eee4;font-size:12px;line-height:1.2;text-align:center}
.pl-power{position:absolute;right:calc(max(18px,env(safe-area-inset-right)) + 104px);bottom:calc(max(18px,env(safe-area-inset-bottom)) + 150px);padding:8px 12px;border-radius:12px;font:600 15px var(--bv-font);font-variant-numeric:tabular-nums;opacity:0;transform:translateX(6px);transition:opacity .2s,transform .2s var(--ease);pointer-events:none}
.pl-power.show{opacity:1;transform:none}
.pl-power.good{color:var(--turf-hi)}.pl-power.bad{color:var(--amber)}

/* A settled shot stays legible beside the hole information until the next swing.
   The full set of figures lives in the same modal as the game's other panels. */
.pl-stats{display:grid;gap:4px;max-width:100%;min-height:44px;padding:8px 12px;border-radius:12px;
  text-align:left;color:var(--ink);font-size:13px;line-height:1.25;cursor:pointer}
.pl-stats b{font-size:14px}
.pl-stats span{color:var(--ink);font-variant-numeric:tabular-nums}
.pl-stats em{color:var(--turf-hi);font-weight:650;font-style:normal}
.pl-stats-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:12px 16px;margin:16px 0}
.pl-stats-grid dt{color:var(--dim);font-size:13px}
.pl-stats-grid dd{margin:3px 0 0;font:650 20px/1.2 var(--bv-font);font-variant-numeric:tabular-nums}
.pl-stats-grid dd small{font:600 13px Outfit,sans-serif;margin-left:3px}
.pl-result-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.pl-result-heading button{min-height:44px}
.pl-shot-review summary{padding:12px 0;min-height:44px;cursor:pointer;color:var(--ink);font-weight:650}
.pl-hud:has(.pl-swing.off) :is(.pl-dock,.pl-swing,.pl-help,.pl-cond,.pl-dist,.pl-quick-bar,.pl-target-tag,.pl-lab-strip){visibility:hidden}

/* -- the banner -- */
.pl-banner{position:absolute;left:50%;top:13%;transform:translate(-50%,-10px) scale(.97);min-width:220px;padding:11px 22px;text-align:center;opacity:0;transition:opacity .35s,transform .45s var(--ease);pointer-events:none}
.pl-banner.show{opacity:1;transform:translate(-50%,0) scale(1)}
.pl-banner b{display:block;font-size:var(--bv-type-title2);font-weight:750;letter-spacing:-.01em}
.pl-banner span{display:block;margin-top:2px;font-size:var(--bv-type-footnote);color:var(--dim)}
.pl-banner::after{content:'';display:block;width:36px;height:3px;margin:8px auto 0;border-radius:var(--bv-radius-pill);background:rgba(234,243,236,.35)}
.pl-banner.good b{color:var(--turf-hi)}.pl-banner.good::after{background:var(--turf)}
.pl-banner.bad b{color:var(--amber)}.pl-banner.bad::after{background:var(--amber)}

/* -- cinema: the flyover and the replays -- */
.pl-bars{position:fixed;inset:0;z-index:39;pointer-events:none}
.pl-bars i{position:absolute;left:0;right:0;height:9vh;background:#020604;transition:transform .6s var(--ease)}
.pl-bars i:first-child{top:0;transform:translateY(-100%)}
.pl-bars i:last-child{bottom:0;transform:translateY(100%)}
body.pl-cinema .pl-bars i{transform:none}
body.pl-cinema .pl-left,body.pl-cinema .pl-right,body.pl-cinema .pl-dock,body.pl-cinema .pl-swing,body.pl-cinema .pl-help,body.pl-cinema .pl-power,body.pl-cinema .pl-stats,body.pl-cinema .pl-quick-bar,body.pl-cinema .pl-lab-strip,body.pl-cinema .pl-target-tag{opacity:0;pointer-events:none;transition:opacity .3s}
.pl-left,.pl-right,.pl-dock,.pl-swing{transition:opacity .3s}
.pl-third{position:absolute;left:calc(var(--gap) + 2vw);bottom:calc(9vh + 26px);max-width:min(620px,calc(100vw - 48px));display:grid;gap:4px;padding:16px 22px 18px 20px;border-left:4px solid var(--turf);border-radius:4px 16px 16px 4px;opacity:0;transform:translateX(-16px);transition:opacity .45s,transform .55s var(--ease);pointer-events:none}
.pl-third.show{opacity:1;transform:none}
.pl-third-kicker{font:650 11px/1.2 Outfit,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--turf-hi)}
.pl-third b{font-size:30px;font-weight:750;line-height:1.1;letter-spacing:-.01em}
.pl-third-sub{font-size:14px;color:var(--dim)}
.pl-third p{margin:8px 0 0;font-size:15px;line-height:1.55;color:#dfe9e2}
.pl-third p:empty,.pl-third-sub:empty,.pl-third-kicker:empty{display:none}
.pl-live{position:absolute;left:50%;top:calc(9vh + 14px);transform:translateX(-50%);display:none;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;background:rgba(2,6,4,.72);font:700 11.5px/1 Outfit,sans-serif;letter-spacing:.16em;text-transform:uppercase}
.pl-live i{width:8px;height:8px;border-radius:50%;background:#ff5a4a;box-shadow:0 0 10px #ff5a4a;animation:pl-pulse 1.4s ease-in-out infinite}
.pl-live.show{display:inline-flex}
/* the skip sits in the lower bar, on black, as on a phone: over the course it was 12 px of grey on bright grass */
.pl-skip{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:max(4px,env(safe-area-inset-bottom));display:none;
  min-height:44px;padding:7px 16px;border:1px solid var(--edge);border-radius:12px;background:#112018;color:var(--ink);font-size:14px;cursor:pointer}
body.pl-cinema .pl-skip{display:block}
@keyframes pl-pulse{50%{opacity:.35}}
@keyframes pl-rise{from{opacity:0;transform:translateY(6px)}}

/* -- while the golfer loads: the banner alone, not a HUD of dashes ("Hål 1 – Slag 1",
   "Till hål –", "– m/s", "Klubba –"), which on a phone's network stood for seconds -- */
.pl-hud.is-loading>*:not(.pl-banner){opacity:0;pointer-events:none}

/* -- the clean view -- */
body.pl-clean .pl-hud>*:not(.pl-banner):not(.pl-clean-hint){visibility:hidden}
.pl-clean-hint{position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);min-height:44px;padding:8px 18px;border-radius:999px;font-size:14px;color:var(--ink);cursor:pointer;display:none}
body.pl-clean .pl-clean-hint{display:block}

.pl-help{display:none}
.pl-help-pop{position:absolute;right:max(14px,env(safe-area-inset-right));top:calc(max(14px,env(safe-area-inset-top)) + 54px);width:min(320px,calc(100vw - 24px));padding:14px 16px;z-index:45}
.pl-help-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.pl-help-head strong{font:700 var(--bv-type-body)/1.2 var(--bv-font)}
.pl-help-close{position:relative;width:36px;height:36px;border:1px solid var(--bv-hairline);border-radius:var(--bv-radius-pill);background:var(--bv-surface-2);color:var(--ink);font:600 var(--bv-type-headline)/1 var(--bv-font);cursor:pointer}
.pl-help-list{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.pl-help-list li{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 0;border-top:1px solid var(--bv-hairline);font-size:var(--bv-type-footnote);color:var(--dim)}
.pl-help-list li:first-child{border-top:0}
.pl-help-list b{color:var(--ink);font-weight:600;white-space:nowrap}
.pl-help-list kbd{display:inline-block;padding:1px 5px;border-radius:var(--bv-radius-chip);background:var(--bv-surface-3);border:1px solid var(--bv-hairline-strong);font:700 var(--bv-type-caption)/1.3 var(--bv-font);color:var(--ink)}
.pl-quick-bar .pl-slope-legend{flex:1 0 100%;order:-1}
.pl-guide .pl-guide-profile{margin:8px 0 4px}
.pl-dist .pl-dist-profile{grid-column:1/-1}
.pl-row-item.pl-hazard{width:100%;border:0;color:inherit;font-family:inherit;text-align:left;cursor:pointer;transition:background var(--bv-dur-state)}
.pl-row-item.pl-hazard:hover{background:var(--bv-surface-2)}
.pl-row-item.pl-hazard small{margin-left:auto;color:var(--faint);font-size:var(--bv-type-caption);font-variant-numeric:tabular-nums;white-space:nowrap}
button.pl-club{border:0;background:transparent;color:inherit;font-family:inherit;cursor:pointer;border-radius:var(--bv-radius-control);transition:background var(--bv-dur-state)}
button.pl-club:hover,button.pl-club[aria-expanded=true]{background:var(--bv-surface-2)}
.pl-club-pop{position:absolute;left:0;bottom:calc(100% + 10px);width:min(380px,calc(100vw - 28px));padding:14px 16px;background:var(--bv-surface-solid);box-shadow:var(--bv-shadow-2);z-index:26}
.pl-club-pop-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.pl-club-pop-head strong{font:700 var(--bv-type-body)/1.2 var(--bv-font)}
.pl-club-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.pl-club-grid button{position:relative;display:grid;gap:2px;min-height:var(--bv-hit);padding:6px 10px;border:1px solid var(--bv-hairline);border-radius:var(--bv-radius-control);background:var(--bv-surface-2);color:var(--ink);font:600 var(--bv-type-footnote)/1.15 var(--bv-font);text-align:left;cursor:pointer}
.pl-club-grid button:hover{background:var(--bv-surface-3)}
.pl-club-grid button[aria-pressed=true]{border-color:var(--bv-selected-border);background:var(--bv-surface-3)}
.pl-club-grid b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pl-club-grid small{color:var(--dim);font-weight:500;font-variant-numeric:tabular-nums}
.pl-club-grid i,.pl-club-pop-note i{display:inline-block;width:7px;height:7px;border-radius:var(--bv-radius-pill);background:var(--bv-turf)}
.pl-club-grid i{position:absolute;top:7px;right:7px}
.pl-club-pop-note{display:flex;align-items:center;gap:6px;margin:10px 0 0;font-size:var(--bv-type-caption);color:var(--dim)}
.pl-shotlog{margin-top:12px}
.pl-shotlog summary{cursor:pointer;font:650 var(--bv-type-footnote)/1.3 var(--bv-font);color:var(--ink)}
.pl-shotlog h4{margin:10px 0 4px;font:700 var(--bv-type-caption)/1.2 var(--bv-font);letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}
.pl-shotlog ol{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.pl-shotlog li{display:grid;grid-template-columns:1.5em minmax(0,1fr) auto;gap:8px;padding:3px 0;border-top:1px solid var(--bv-hairline);font-size:var(--bv-type-caption);color:var(--dim);font-variant-numeric:tabular-nums}
.pl-shotlog li b{color:var(--ink);font-weight:600}
.pl-shotlog li em{font-style:normal;color:var(--bv-warn)}
.pl-map-toggle{display:none}
.pl-bug-dist{display:none}
.pl-dist-toggle{display:none}
.pl-cond-mini{display:none}
.pl-fade{position:fixed;inset:0;z-index:41;background:#0b1a13;opacity:0;pointer-events:none;transition:opacity .32s}
.pl-fade.on{opacity:1}

/* -- the sheets: the menu and a hole's card -- */
.pl-sheet{position:fixed;inset:0;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;z-index:42;display:none;place-items:center;background:radial-gradient(ellipse at center,rgba(5,12,9,.35),rgba(5,12,9,.62))}
.pl-sheet :focus-visible{outline:2px solid var(--bv-focus);outline-offset:2px}
.pl-sheet::backdrop{background:transparent}
.pl-sheet.open{display:grid;animation:pl-fadein .25s}
@keyframes pl-fadein{from{opacity:0}}
.pl-sheet-box{display:flex;flex-direction:column;width:min(600px,calc(100vw - 28px));max-height:calc(100dvh - 40px);overflow:hidden;padding:0;border-radius:22px;color:var(--ink);font-family:Outfit,system-ui,sans-serif;animation:pl-rise .3s var(--ease)}
.pl-sheet-box>.pl-hero,.pl-sheet-box>.pl-tabs,.pl-sheet-box>.pl-actions{flex:none}
.pl-sheet-box>section,.pl-sheet-box>.pl-pad-in{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:20px 22px}
.pl-sheet-box>section[hidden]{display:none}
.pl-sheet h2{margin:0 0 2px;font-size:26px;font-weight:750}
.pl-sheet .pl-sub{color:var(--dim);margin:0 0 14px;font-size:13.5px}
.pl-hero{position:relative;padding:22px 68px 18px 22px;border-bottom:1px solid var(--edge);background:radial-gradient(ellipse at 20% 0%,rgba(95,208,122,.18),transparent 65%)}
.pl-sheet-close{position:absolute;top:14px;right:14px;display:grid;place-items:center;width:var(--bv-hit);height:var(--bv-hit);border:1px solid var(--bv-hairline-strong);border-radius:var(--bv-radius-pill);background:var(--bv-surface-2);color:var(--ink);font:600 var(--bv-type-title2)/1 var(--bv-font);cursor:pointer;touch-action:manipulation}
.pl-sheet-close:hover{background:var(--bv-surface-3);border-color:var(--bv-selected-border)}
.pl-hero.bad{background:radial-gradient(ellipse at 20% 0%,rgba(240,162,58,.16),transparent 65%)}
.pl-hero h2{font-size:40px;letter-spacing:-.02em;margin:6px 0 4px}
.pl-hero.good h2{color:var(--turf-hi)}.pl-hero.bad h2{color:#ffc58f}
.pl-hero p{margin:0;color:var(--dim);font-size:14px}
.pl-hero p b{color:var(--ink)}
.pl-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:0 0 14px}
.pl-tile{padding:11px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.05)}
.pl-tile b{display:block;margin-top:5px;font:700 20px/1 var(--bv-font);font-variant-numeric:tabular-nums}
.pl-tile b small{font:600 11px Outfit,sans-serif;color:var(--dim)}
.pl-table{width:100%;border-collapse:collapse;font-family:var(--bv-font);font-variant-numeric:tabular-nums;font-size:13px;margin:4px 0 12px}
.pl-table th,.pl-table td{padding:7px 3px;text-align:center;border-bottom:1px solid rgba(255,255,255,.07)}
.pl-table th{color:var(--faint);font:650 var(--bv-type-caption) var(--bv-font);letter-spacing:.08em;text-transform:uppercase}
.pl-table tr:first-child th{color:var(--dim)}
.pl-table td.under{color:var(--turf-hi)}.pl-table td.under span{display:inline-grid;place-items:center;width:24px;height:24px;border:1.5px solid var(--turf);border-radius:50%}
.pl-table td.over{color:#ffc58f}.pl-table td.over span{display:inline-grid;place-items:center;width:24px;height:24px;border:1.5px solid rgba(240,162,58,.7);border-radius:4px}
.pl-table td.sum,.pl-table th.sum{background:rgba(255,255,255,.04);font-weight:700}
.pl-actions{display:flex;gap:10px;flex-wrap:wrap;padding:16px 22px 20px;border-top:1px solid var(--edge)}
.pl-actions .pl-btn{flex:1;min-height:50px}
.pl-save-error{flex-basis:100%;margin:0;color:#ffd7af;font-size:14px}
.pl-save-error:empty{display:none}
.pl-primary{background:var(--bv-action);color:var(--bv-on-action);border:0;font-weight:800}
.pl-ghost{background:var(--bv-surface-2);border:1px solid var(--bv-hairline-strong)}
.pl-tabs{display:flex;gap:4px;margin:14px 22px 0;padding:4px;border-radius:var(--bv-radius-control-touch);background:var(--bv-surface-track)}
.pl-tabs button{flex:1;min-height:40px;border:1px solid transparent;border-radius:var(--bv-radius-control);background:transparent;color:var(--dim);font:650 var(--bv-type-footnote) var(--bv-font);cursor:pointer}
.pl-tabs button[aria-selected=true]{background:var(--bv-surface-3);border-color:var(--bv-selected-border);color:var(--ink)}
.pl-menu .pl-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:10px 0;font-size:var(--bv-type-body)}
.pl-switch{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px}
.pl-switch .pl-btn:disabled{opacity:.4;cursor:default}
.pl-seg{display:flex;gap:4px;padding:3px;border-radius:var(--bv-radius-control-touch);background:var(--bv-surface-track)}
.pl-seg button{min-height:40px;min-width:62px;border:1px solid transparent;border-radius:var(--bv-radius-control);background:transparent;color:var(--dim);font:600 var(--bv-type-footnote) var(--bv-font);cursor:pointer}
.pl-seg button[aria-pressed=true]{background:var(--bv-surface-3);border-color:var(--bv-selected-border);color:var(--ink);font-weight:700}
.pl-lights{display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:8px;margin:4px 0 12px}
.pl-light{display:grid;justify-items:center;gap:6px;padding:8px 4px 7px;border:1px solid transparent;border-radius:var(--bv-radius-control-touch);background:var(--bv-surface-2);color:var(--ink);font:550 var(--bv-type-caption) var(--bv-font);cursor:pointer;transition:background .15s,border-color .15s}
.pl-light:hover{background:var(--bv-surface-3)}
.pl-light i{width:100%;max-width:62px;height:38px;border-radius:var(--bv-radius-control);box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}
.pl-light[aria-pressed=true]{border-color:var(--bv-selected-border);background:var(--bv-surface-3)}
.pl-note{margin:0 0 6px;padding:11px 13px;border-radius:12px;background:rgba(255,255,255,.04);font-size:13px;line-height:1.5;color:var(--dim)}
.pl-stepper{display:inline-flex;align-items:center;gap:4px;padding:3px;border-radius:12px;background:rgba(0,0,0,.28)}
.pl-stepper button{width:40px;height:40px;border:0;border-radius:9px;background:transparent;color:var(--ink);font:600 18px Outfit,system-ui,sans-serif;cursor:pointer}
.pl-stepper output{min-width:52px;text-align:center;font:600 15px var(--bv-font);font-variant-numeric:tabular-nums}

/* -- a phone -- */
@media (max-width:640px), (max-width:1000px) and (max-height:500px){
  .pl-hud{--gap:max(10px,env(safe-area-inset-left))}
  .pl-left{top:max(10px,env(safe-area-inset-top));gap:8px;max-width:calc(100vw - 122px)}
  .pl-right{top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right));gap:8px}
  .pl-bug{min-height:56px;border-radius:var(--bv-radius-control-touch)}
  .pl-bug-hole{min-width:42px;padding:0 6px}
  .pl-bug-hole b{font-size:var(--bv-type-title2)}
  .pl-bug-main{padding:7px 8px;gap:2px;overflow:hidden}
  .pl-bug-name{font-size:var(--bv-type-footnote);max-width:none}
  .pl-bug-main .pl-k{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .pl-bug-guide{display:none}
  .pl-bug-score{min-width:44px;padding:0 6px}
  .pl-bug-score b{font-size:var(--bv-type-title3)}
  .pl-dist{padding:9px 12px;gap:6px 12px;border-radius:var(--bv-radius-control-touch)}
  .pl-dist-big{font-size:28px}
  .pl-dist-plays{font-size:var(--bv-type-caption)}
  .pl-ladder{padding-left:12px}
  .pl-ladder b{font-size:var(--bv-type-footnote)}.pl-ladder .mid b{font-size:var(--bv-type-headline)}
  .pl-row-item{font-size:var(--bv-type-caption);padding:6px 8px}
  .pl-top{gap:6px}
  .pl-top .pl-btn{min-width:44px;min-height:44px;padding:0 10px}
  .pl-top .pl-btn span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  .pl-top [data-help-btn]{display:none}
  .pl-map-toggle{display:inline-flex}
  .pl-map-toggle[aria-pressed=true]{background:var(--bv-surface-3);border-color:var(--bv-selected-border)}
  /* Mobile portrait declutter: pin distance merges into scorebug, conditions collapse to a single pill,
     and the hole map opens on demand via the top-right toggle (right-edge HUD <30%). */
  .pl-bug-dist{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;margin-top:2px;font:700 var(--bv-type-footnote)/1.15 var(--bv-font);font-variant-numeric:tabular-nums;color:var(--bv-signal);white-space:nowrap}
  .pl-bug-dist small{font-weight:550;color:var(--dim);font-size:var(--bv-type-caption)}
  .pl-dist-toggle{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:40px;padding:0 12px;border-radius:var(--bv-radius-pill);font:650 var(--bv-type-caption)/1 var(--bv-font);color:var(--dim);cursor:pointer}
  .pl-hud:not(.pl-dist-open) .pl-dist{display:none}
  .pl-hud:not(.pl-map-open) .pl-map-slot{display:none}
  .pl-cond-mini{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 12px;border-radius:var(--bv-radius-pill);font:650 var(--bv-type-caption)/1 var(--bv-font);font-variant-numeric:tabular-nums;color:var(--ink);cursor:pointer;white-space:nowrap}
  .pl-cond-mini svg{width:12px;height:12px;color:var(--water);transition:transform var(--bv-dur-state)}
  .pl-cond-mini em{font-style:normal;color:var(--dim)}
  .pl-hud:not(.pl-cond-open) .pl-cond{display:none}
  .pl-cond{width:144px;padding:9px 10px;gap:6px;border-radius:var(--bv-radius-control-touch)}
  .pl-wind{gap:8px}
  .pl-dial{width:38px;height:38px}
  .pl-wind-text b{font-size:var(--bv-type-headline)}
  .pl-wind-text>span,.pl-cond-sub,.pl-cond-row .pl-k{display:none}
  .pl-idx{display:none}
  .pl-bugwrap{max-width:100%}
  .pl-hud:has([data-practice-exit]:not([hidden])) .pl-left{max-width:calc(100vw - 178px)}
  .pl-bug{max-width:100%}
  .pl-bug-main{min-width:0;flex:1}
  .pl-swing.off{opacity:0}
  .pl-cond-row{padding-top:6px;font-size:var(--bv-type-caption)}
  .pl-liebar{margin:-2px 0 0}
  .pl-map{width:120px;height:186px}
  .pl-map.small{width:120px;height:120px}
  .pl-map::after{display:none}
  .pl-guide{width:calc(100vw - 20px)}
  .pl-club{min-width:96px}
  .pl-club b{font-size:var(--bv-type-headline)}
  .pl-clubs button{width:40px}
  .pl-setup-btn{min-width:0;padding:6px 11px}
  .pl-setup-btn b{font-size:var(--bv-type-footnote)}
  .pl-setup-panel .pl-seg button{min-width:44px;padding:0 5px;font-size:var(--bv-type-caption);white-space:nowrap}
  /* on a phone each choice takes the panel's width under its label: all five shapes stay on one clean line */
  .pl-setup-panel .pl-row{flex-wrap:wrap;gap:6px}
  .pl-setup-panel .pl-seg{flex:1 1 100%;flex-wrap:nowrap}
  .pl-setup-panel .pl-seg button{flex:1 1 0;min-width:0;padding:0 3px}
  .pl-pad{width:80px;height:184px}
  .pl-mark::after{display:none}
  .pl-swing-fb{right:0;left:auto;bottom:calc(100% + 8px);transform:none;max-width:calc(100vw - 20px)}
  .pl-swing-fb.show{transform:none}
  .pl-ntp-bar{left:var(--gap);top:calc(max(10px,env(safe-area-inset-top)) + 64px);transform:none;max-width:calc(100vw - 2 * var(--gap))}
  .pl-hud:has(.pl-guide:not([hidden])) :is(.pl-cond-mini,.pl-cond,.pl-map-slot,.pl-cam-group,.pl-ntp-bar){opacity:0;pointer-events:none}
  .pl-lab-strip{top:auto;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 114px);max-width:calc(100vw - 24px)}
  .pl-lab-strip .pl-tel-cell{padding:2px 7px}
  .pl-lab-strip .pl-tel-cell b{font-size:var(--bv-type-footnote)}
  .pl-quick-bar{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 68px);max-width:calc(100vw - 118px)}
  .pl-qpill{min-height:40px;padding:0 12px;font-size:var(--bv-type-caption)}
  .pl-telemetry{padding:6px 4px;max-width:calc(100vw - 20px)}
  .pl-tel-cell{padding:2px 8px}
  .pl-tel-cell b{font-size:var(--bv-type-body)}
  .pl-help{display:none}
  .pl-actions .pl-primary{flex-basis:100%}
  .pl-swing[data-method=tap]{left:max(14px,env(safe-area-inset-left));right:max(14px,env(safe-area-inset-right));bottom:calc(max(16px,env(safe-area-inset-bottom)) + 74px)}
  .pl-swing[data-method=tap] .pl-meter,.pl-swing[data-method=tap] .pl-tap{width:100%}
  .pl-banner{top:25%;min-width:0;max-width:calc(100vw - 40px);padding:8px 18px}
  .pl-banner b{font-size:var(--bv-type-title3)}
  .pl-banner span{font-size:var(--bv-type-caption)}
  .pl-banner::after{margin-top:5px}
  .pl-third{left:12px;right:12px;bottom:calc(9vh + 14px);padding:12px 14px 14px;max-width:none}
  .pl-third b{font-size:var(--bv-type-title2)}
  .pl-third p{font-size:var(--bv-type-footnote)}
  .pl-power{right:calc(max(14px,env(safe-area-inset-right)) + 92px);bottom:calc(max(18px,env(safe-area-inset-bottom)) + 130px);font-size:var(--bv-type-footnote)}
  .pl-hero{padding:16px 64px 12px 16px}
  .pl-hero h2{font-size:var(--bv-type-title2)}
  .pl-lights{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
  .pl-light{font-size:var(--bv-type-caption);padding:6px 2px 5px}
  .pl-light i{height:26px}
  .pl-sheet-box>section,.pl-sheet-box>.pl-pad-in{padding:12px 16px}
  .pl-menu .pl-row{margin:7px 0}
  .pl-actions{padding:12px 16px max(14px,env(safe-area-inset-bottom));background:var(--bv-surface-solid)}
  .pl-tabs{margin:10px 16px 0}
}
.pl-map:not(.small){max-height:clamp(124px,calc(100dvh - 592px),296px)}
@media (max-height:780px) and (min-width:641px){
  .pl-right{gap:8px}
  .pl-pad{height:192px}
  .pl-map:not(.small){max-height:clamp(150px,calc(100dvh - 568px),296px)}
}
@media (max-height:720px) and (min-width:641px){
  .pl-dist-big{font-size:var(--bv-type-title1)}
}
.pl-setup-panel{max-height:calc(100dvh - 104px);overflow:auto;z-index:25}
@media (max-width:640px) and (orientation:portrait){
  /* Phone portrait: keep ONLY Map + Menu in top-right so the scorebug is 100% unobstructed;
     dock Camera / Målvy / Grid / Replay into a sleek thumb-reachable right-edge rail below the wind pill. */
  .pl-cam-group{position:fixed;right:max(10px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 104px);flex-direction:column;padding:3px;gap:2px}
  .pl-cam-group .pl-btn{min-width:42px;min-height:42px;padding:0}
  .pl-hud.pl-map-open .pl-cam-group,.pl-hud.pl-cond-open .pl-cam-group,.pl-hud:has(.pl-setup-panel:not([hidden])) .pl-cam-group,.pl-hud:has(.pl-guide:not([hidden])) .pl-cam-group{display:none}
  .pl-hud:has(.pl-setup-panel:not([hidden])) .pl-swing{opacity:0;pointer-events:none}
  .pl-lab-strip{left:var(--gap);transform:none;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 124px);max-width:calc(100vw - 132px);overflow-x:auto}
  .pl-hud:has(.pl-swing[data-method=tap]) .pl-quick-bar{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 190px);max-width:calc(100vw - 24px)}
  .pl-hud:has(.pl-swing[data-method=tap]) .pl-lab-strip{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 244px);max-width:calc(100vw - 24px)}
  .pl-swing[data-method=drag]{width:104px;right:max(8px,env(safe-area-inset-right))}
  .pl-swing[data-method=drag] .pl-pad{max-width:100%}
  .pl-swing-hint{text-align:center;white-space:nowrap;font-size:var(--bv-type-caption)}
  .pl-dock{max-width:calc(100% - 126px);gap:5px}
  .pl-club{min-width:0;max-width:100px}
  .pl-club b,.pl-setup-btn b{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pl-clubs,.pl-setup-btn{min-width:0}
  .pl-clubs button{width:44px;flex-shrink:0}
}
@media (max-width:360px) and (orientation:portrait){
  .pl-top .pl-btn{padding:0 8px}
  .pl-bug{min-height:50px}
  .pl-left{max-width:calc(100vw - 110px)}
  .pl-hud:has([data-practice-exit]:not([hidden])) .pl-left{max-width:calc(100vw - 166px)}
  .pl-swing[data-method=drag]{width:92px}
  .pl-swing-hint{white-space:normal}
  .pl-dock{max-width:calc(100% - 116px)}
}
@media (max-width:380px){
  .pl-top [data-practice-exit]{width:54px;min-width:54px;padding:0;font-size:0;gap:0}
  .pl-top [data-practice-exit]::before{content:attr(data-short);font-size:var(--bv-type-footnote)}
}
@media (max-width:640px) and (orientation:portrait){
  .pl-swing[data-method=tap]{grid-template-columns:94px minmax(0,1fr);align-items:center;gap:4px 8px}
  .pl-swing[data-method=tap] .pl-meter{grid-column:1/-1;grid-row:1}
  .pl-swing[data-method=tap] .pl-method{grid-column:1;grid-row:2}
  .pl-swing[data-method=tap] .pl-tap{grid-column:2;grid-row:2;min-width:0;min-height:48px}
  .pl-swing[data-method=tap] .pl-swing-hint{grid-column:1/-1}
}
@media (max-height:650px) and (orientation:portrait){
  .pl-swing[data-method=drag] .pl-pad{height:106px}
  .pl-knob{width:44px;height:44px;margin-left:-22px;top:calc(5px + var(--p,0) * 76%)}
  .pl-target{top:calc(5px + 22px + var(--target,0) * 76% - 1px)}
  .pl-line{top:27px}
  .pl-map.small{width:104px;height:104px}
}
@media (max-height:500px) and (orientation:landscape){
  .pl-right{top:max(5px,env(safe-area-inset-top));right:max(8px,env(safe-area-inset-right));display:grid;grid-template-columns:auto auto;gap:5px 7px;align-items:start}
  .pl-top{grid-column:1 / -1;justify-content:flex-end}
  .pl-top .pl-btn{padding:0 8px}
  .pl-cam-group{padding:2px}
  .pl-cam-group .pl-btn{min-width:40px;min-height:40px;padding:0 7px}
  .pl-cond{width:118px}
  .pl-map-slot{grid-column:1;grid-row:2;justify-self:start}
  .pl-cond-mini{grid-column:2;grid-row:2;justify-self:end}
  .pl-map,.pl-map.small,.pl-map:not(.small){width:100px;height:clamp(74px,24dvh,104px);max-height:none}
  .pl-map:not(.small){width:132px;height:clamp(92px,30dvh,132px)}
  .pl-swing{bottom:max(5px,env(safe-area-inset-bottom));right:max(8px,env(safe-area-inset-right))}
  .pl-swing[data-method=drag]{gap:3px;width:92px}
  .pl-method button{min-height:34px;min-width:40px}
  .pl-pad{width:68px;height:clamp(108px,38dvh,168px)}
  .pl-knob{width:40px;height:40px;margin-left:-20px;top:calc(5px + var(--p,0) * 76%)}
  .pl-target{top:calc(5px + 20px + var(--target,0) * 76% - 1px)}
  .pl-line{top:25px}
  .pl-swing-hint{display:none}
  .pl-banner{top:10%;padding:8px 16px}
  .pl-swing[data-method=tap]{gap:3px;left:auto;right:max(8px,env(safe-area-inset-right));bottom:max(5px,env(safe-area-inset-bottom));width:150px}
  .pl-swing[data-method=tap] .pl-tap{min-height:44px}
  .pl-dock{bottom:max(5px,env(safe-area-inset-bottom))}
  .pl-quick-bar{bottom:calc(max(5px,env(safe-area-inset-bottom)) + 64px)}
  .pl-left{top:max(5px,env(safe-area-inset-top));gap:4px}
  .pl-dist{max-height:calc(100dvh - 143px);overflow:auto}
  .pl-left:has([data-stats]:not([hidden])) .pl-dist{max-height:calc(100dvh - 215px)}
  .pl-stats{gap:2px;padding:5px 10px}
  .pl-help{display:none}
}
/* -- a touch screen: the small corner buttons keep their look and take a thumb --
   The hazard row's clear (26 px), the hole map's size (28 px) and the guide's
   close (34 px) reach 44 px through an invisible margin round each. */
@media (pointer:coarse){
  .pl-row-item button{position:relative}
  .pl-row-item button::after,.pl-map-size::after,.pl-guide-close::after,.pl-setup-close::after,.pl-help-close::after{content:'';position:absolute;inset:-9px}
  .pl-guide-close::after,.pl-setup-close::after,.pl-help-close::after{inset:-4px}
  .pl-setup-reset{min-height:40px}
}
@media (prefers-reduced-motion:reduce){
  .pl-banner,.pl-fade,.pl-dial .arrow,.pl-bars i,.pl-third,.pl-stats,.pl-power,.pl-liebar i{transition:none}
  .pl-live i{animation:none}
  .pl-guide,.pl-setup-panel,.pl-sheet.open,.pl-sheet-box{animation:none}
}
`;

const esc = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON = {
  replay: svg('M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5'),
  camera: svg('M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7'),
  menu: svg('M4 7h16M4 12h16M4 17h16'),
  book: svg('M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5'),
  map: svg('M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15'),
  target: svg('M12 3v4M12 17v4M3 12h4M17 12h4M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6'),
  grid: svg('M4 4h16v16H4zM4 9.33h16M4 14.67h16M9.33 4v16M14.67 4v16'),
  water: svg('M3 15c2 0 2-1.5 4.5-1.5S9.5 15 12 15s2.5-1.5 4.5-1.5S19 15 21 15M3 19.5c2 0 2-1.5 4.5-1.5S9.5 19.5 12 19.5s2.5-1.5 4.5-1.5S19 19.5 21 19.5M12 3l3.5 5.5a4 4 0 1 1-7 0z'),
  sand: svg('M3 17c3-4 6-5 9-5s6 1 9 5M3 21h18M8 9l1-2M12 8V5M16 9l-1-2'),
};
/** A number and its unit, the unit set smaller: '203 m' -> 203<small>m</small>. */
const figure = value => {
  const m = /^([−\-+]?[\d\s.,:]+)\s*(.*)$/.exec(String(value));
  return m ? `${esc(m[1].trim())}${m[2] ? `<small>${esc(m[2])}</small>` : ''}` : esc(value);
};
const metres = d => (d < 10 ? d.toFixed(1).replace('.', ',') : String(Math.round(d)));

/* The wind dial: the aim is up (the turf mark), the arrow is where the wind blows. */
const DIAL = `<svg class="pl-dial" viewBox="-32 -32 64 64" aria-hidden="true">
  <circle class="ring" r="28"/>
  ${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6, r0 = i % 3 ? 24.5 : 22.5; return `<line class="tick" x1="${(Math.sin(a) * r0).toFixed(2)}" y1="${(-Math.cos(a) * r0).toFixed(2)}" x2="${(Math.sin(a) * 27).toFixed(2)}" y2="${(-Math.cos(a) * 27).toFixed(2)}"/>`; }).join('')}
  <path class="aim" d="M0 -31 L3.5 -25 L-3.5 -25 Z"/>
  <path class="arrow" d="M0 -19 L7 -5 L2.2 -7 L2.2 16 L-2.2 16 L-2.2 -7 L-7 -5 Z"/>
  <circle class="hub" r="3.2"/>
</svg>`;

export function createPlayHud({
  onMenu, onResult, onCloseResult, onClub, onView, onSetup, onSetupReset, onSetupToggle, onReplay, onSkip, onGuide, onClearTarget, onCleanExit, onPracticeExit,
  onHolePicker, onTargetZoom, onGridToggle, onPracticeSwing, onMulligan, onPinToggle, onDropToggle, onSpinNudge,
  onHazard, onClubGrid, onClubPick,
}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const bars = document.createElement('div'); bars.className = 'pl-bars'; bars.innerHTML = '<i></i><i></i>'; document.body.append(bars);
  const root = document.createElement('div'); root.className = 'pl-hud';
  root.innerHTML = `
    <div class="pl-left" data-left>
      <div class="pl-bugwrap">
        <button class="pl-bug pl-glass" type="button" data-guide aria-expanded="false" aria-controls="pl-guide" title="Banguide (B)">
          <span class="pl-bug-hole"><small>Hål</small><b data-hole>1</b></span>
          <span class="pl-bug-main"><span class="pl-k" data-line1></span><b class="pl-bug-name" data-name>–</b>
            <span class="pl-bug-dist" data-bug-dist>–</span>
            <span class="pl-bug-guide">${ICON.book}<span>Banguide</span><span class="pl-dots" data-dots></span></span></span>
          <span class="pl-bug-score"><small>Slag</small><b data-stroke>1</b><em data-topar></em></span>
        </button>
        <aside class="pl-guide pl-glass" id="pl-guide" data-guide-panel hidden aria-label="Banguide">
          <button class="pl-guide-close" type="button" data-guide-close aria-label="Stäng banguiden">×</button>
          <span class="pl-k">Banguide</span><h3 data-guide-title></h3><p class="pl-guide-sub" data-guide-sub></p><p data-guide-note></p><p class="pl-guide-from" data-guide-facts></p>
          <div class="pl-guide-actions"><button type="button" class="pl-btn pl-ghost" data-open-holes>Byt hål ›</button></div>
        </aside>
      </div>
      <button type="button" class="pl-dist-toggle pl-glass" data-dist-toggle aria-expanded="false">Bak · Mitt · Fram ▾</button>
      <section class="pl-dist pl-glass" data-dist aria-label="Avstånd" aria-live="polite">
        <div class="pl-dist-main"><span class="pl-k" data-to-label>Till hål</span><b class="pl-dist-big" data-to>–</b><span class="pl-dist-plays" data-plays></span></div>
        <div class="pl-ladder" data-green hidden title="Greenens bakkant, mitt och framkant">
          <span><i>Bak</i><b data-g="back">–</b></span><span class="mid"><i>Mitt</i><b data-g="centre">–</b></span><span><i>Fram</i><b data-g="front">–</b></span>
        </div>
        <div class="pl-dist-rows" data-rows></div>
        <div class="pl-caddie" data-caddie hidden></div>
      </section>
      <button type="button" class="pl-stats pl-glass" data-stats aria-haspopup="dialog" hidden>
        <b data-result-outcome></b><span data-result-length></span><em>Slagdata ›</em>
      </button>
    </div>
    <div class="pl-right" data-right>
      <div class="pl-top">
        <button class="pl-btn pl-glass" data-practice-exit type="button" hidden>Till rundan</button>
        <div class="pl-cam-group pl-glass" role="group" aria-label="Kamera och vyer">
          <button class="pl-btn pl-live-btn" data-replay type="button" hidden title="Repris (R)" aria-label="Repris">${ICON.replay}<span>Repris</span></button>
          <button class="pl-btn" data-grid-btn type="button" hidden aria-pressed="true" title="Greengrid på/av (Y)" aria-label="Greengrid">${ICON.grid}<span data-grid-label>Grid</span></button>
          <button class="pl-btn" data-zoom-btn type="button" aria-pressed="false" title="Målvy / Låg putt (F)" aria-label="Målvy">${ICON.target}<span data-zoom-label>Målvy</span></button>
          <button class="pl-btn" data-view type="button" title="Kamera: bakom bollen, målvy, översikt, ovanifrån, greenen, fri (C)" aria-label="Kamera: Bakom">${ICON.camera}<span data-view-label>Bakom</span></button>
        </div>
        <button class="pl-btn pl-glass pl-map-toggle" data-map-toggle type="button" aria-pressed="false" aria-label="Visa hålkarta" title="Hålkarta (M)">${ICON.map}<span>Karta</span></button>
        <button class="pl-btn pl-glass" data-help-btn type="button" aria-haspopup="dialog" aria-expanded="false" aria-label="Kortkommandon (?)" title="Kortkommandon (?)">?</button>
        <button class="pl-btn pl-glass" data-menu type="button" aria-label="Meny" title="Meny (Esc)">${ICON.menu}</button>
      </div>
      <button type="button" class="pl-cond-mini pl-glass" data-cond-toggle aria-expanded="false" aria-label="Vind och läge">
        <svg viewBox="0 0 24 24" aria-hidden="true" data-cond-mini-arrow><path d="M12 3l6 9h-4v9h-4v-9H6z" fill="currentColor"/></svg>
        <span data-cond-mini-wind>0</span>
        <em data-cond-mini-lie></em>
      </button>
      <section class="pl-cond pl-glass" data-condcard aria-label="Förhållanden">
        <div class="pl-wind" data-wind>${DIAL}<div class="pl-wind-text"><b><span data-wind-ms>–</span><small>m/s</small></b><span data-wind-word></span></div></div>
        <div class="pl-cond-row"><span class="pl-k">Läge</span><b data-lie>Tee</b><em data-lie-pct></em></div>
        <i class="pl-liebar" data-liebar><i></i></i>
        <div class="pl-cond-sub" data-slope></div>
        <div class="pl-cond-row" data-stimp-row><span class="pl-k">Green</span><b data-stimp>Stimp 10,0</b></div>
        <div class="pl-cond-row" data-cond-row><span class="pl-k">Väder</span><b data-cond>–</b></div>
      </section>
      <div class="pl-map-slot" data-map-slot></div>
    </div>
    <div class="pl-dock">
      <div class="pl-clubs pl-glass" role="group" aria-label="Klubba">
        <button type="button" data-club="-1" aria-label="Längre klubba" title="Längre klubba (↑)">‹</button>
        <button type="button" class="pl-club" data-club-grid aria-haspopup="dialog" aria-expanded="false" aria-controls="pl-club-pop" title="Alla klubbor"><span class="pl-k">Klubba</span><b data-club-name>–</b><span class="pl-n" data-club-carry></span></button>
        <button type="button" data-club="1" aria-label="Kortare klubba" title="Kortare klubba (↓)">›</button>
      </div>
      <button class="pl-glass pl-setup-btn" data-setup type="button" aria-expanded="false" aria-controls="pl-setup-panel" title="Slagets typ, form, höjd och spinn (T)"><span class="pl-setup-top"><span class="pl-k">Slag</span><i class="pl-chev" aria-hidden="true">▾</i></span><b data-setup-text>Full</b></button>
      <div class="pl-setup-panel pl-glass" id="pl-setup-panel" data-setup-panel hidden role="group" aria-label="Slaget">
        <div class="pl-setup-head"><span class="pl-k">Slaginställning</span><button type="button" class="pl-setup-reset" data-setup-reset hidden>Återställ</button><button type="button" class="pl-setup-close" data-setup-close aria-label="Stäng slaginställning">×</button></div>
        <div class="pl-row" data-row="type"><span class="pl-k">Typ</span><div class="pl-seg" data-pick="type"></div></div>
        <div class="pl-row" data-row="shape"><span class="pl-k">Form</span><div class="pl-seg" data-pick="shape"></div></div>
        <div class="pl-row" data-row="height"><span class="pl-k">Höjd</span><div class="pl-seg" data-pick="height"></div></div>
        <div class="pl-row" data-row="spin"><span class="pl-k">Spinn</span><div class="pl-seg" data-pick="spin"></div></div>
        <p class="pl-keys">Tangenter: T typ · Q E form · W S höjd · Z X spinn</p>
      </div>
      <div class="pl-club-pop pl-glass" id="pl-club-pop" data-club-pop hidden role="dialog" aria-label="Alla klubbor">
        <div class="pl-club-pop-head"><strong>Alla klubbor</strong><button type="button" class="pl-help-close" data-club-pop-close aria-label="Stäng">×</button></div>
        <div class="pl-club-grid" data-club-grid-list></div>
        <p class="pl-club-pop-note"><i aria-hidden="true"></i>Caddiens förslag härifrån</p>
      </div>
    </div>
    <div class="pl-help-pop pl-glass" data-help-pop hidden role="dialog" aria-label="Tangentbordsgenvägar">
      <div class="pl-help-head"><strong>Kortkommandon</strong><button type="button" class="pl-help-close" data-help-close aria-label="Stäng">×</button></div>
      <ul class="pl-help-list">
        <li><span>Svinga / snabba upp</span><b><kbd>Mellanslag</kbd></b></li>
        <li><span>Sikta / finjustera</span><b><kbd>←</kbd> <kbd>→</kbd> · <kbd>Shift</kbd></b></li>
        <li><span>Klubba · (på green / Målvy: längd)</span><b><kbd>↑</kbd> <kbd>↓</kbd></b></li>
        <li><span>Slagtyp / Form</span><b><kbd>T</kbd> · <kbd>Q</kbd> <kbd>E</kbd></b></li>
        <li><span>Höjd / Spinn</span><b><kbd>W</kbd> <kbd>S</kbd> · <kbd>Z</kbd> <kbd>X</kbd></b></li>
        <li><span>Kamera / Flyktkamera / Greenvy / Målvy</span><b><kbd>C</kbd> · <kbd>G</kbd> · <kbd>F</kbd></b></li>
        <li><span>Greengrid på/av</span><b><kbd>Y</kbd></b></li>
        <li><span>Övningssving / Flagga i-ur / Mulligan</span><b><kbd>V</kbd> · <kbd>I</kbd> · <kbd>U</kbd></b></li>
        <li><span>Banguide / Hålkarta / Byt hål</span><b><kbd>B</kbd> · <kbd>M</kbd> · <kbd>K</kbd></b></li>
        <li><span>Repris / Byt ljus</span><b><kbd>R</kbd> · <kbd>L</kbd></b></li>
        <li><span>Ren vy / Meny</span><b><kbd>H</kbd> · <kbd>Esc</kbd></b></li>
      </ul>
    </div>
    <div class="pl-quick-bar" data-quick-bar>
      <button type="button" class="pl-qpill pl-glass" data-practice-swing title="Övningssving utan att slå bollen (V)">Övningssving</button>
      <button type="button" class="pl-qpill pl-glass" data-pin-btn hidden title="Flagga i eller ur vid puttning (I)">Flagga: I</button>
      <button type="button" class="pl-qpill pl-glass" data-drop-btn hidden aria-pressed="false" title="Släpp boll var som helst på kartan">Släpp boll</button>
      <button type="button" class="pl-qpill pl-glass mulligan" data-mulligan-btn hidden title="Ta om senaste slaget (U)">Mulligan</button>
    </div>
    <div class="pl-lab-strip pl-glass" data-practice-lab aria-live="polite">
      <div class="pl-tel-cell"><small>Försök</small><b data-lab-count>0</b></div>
      <div class="pl-tel-cell"><small>Snitt carry</small><b data-lab-carry>–</b></div>
      <div class="pl-tel-cell"><small>Spridning</small><b data-lab-spread>–</b></div>
      <div class="pl-tel-cell hi"><small>Närmast mål</small><b data-lab-best>–</b></div>
    </div>
    <div class="pl-target-tag" data-target-tag aria-hidden="true"></div>
    <div class="pl-telemetry pl-glass" data-telemetry aria-hidden="true">
      <div class="pl-tel-cell"><small>Distans</small><b data-tel-dist>0 m</b></div>
      <div class="pl-tel-cell"><small>Höjd</small><b data-tel-apex>0 m</b></div>
      <div class="pl-tel-cell"><small>Bollfart</small><b data-tel-speed>0 km/h</b></div>
      <div class="pl-tel-cell"><small>Spinn</small><b data-tel-spin>0 rpm</b></div>
      <div class="pl-tel-cell hi"><small>Till hål</small><b data-tel-pin>–</b></div>
    </div>
    <div class="pl-spinpad pl-glass" data-spinpad aria-label="Spinn i luften">
      <span>Spinn i luften</span>
      <i></i><button type="button" data-spin="up" aria-label="Mer bakspinn">↑</button><i></i>
      <button type="button" data-spin="left" aria-label="Skruva vänster">←</button><button type="button" data-spin="down" aria-label="Mer rull">↓</button><button type="button" data-spin="right" aria-label="Skruva höger">→</button>
    </div>
    <div class="pl-ntp-bar pl-glass" data-ntp-bar aria-live="polite"></div>
    <div class="pl-apex" data-apex aria-hidden="true"></div>
    <div class="pl-heartbeat" data-heartbeat aria-hidden="true"></div>
    <div class="pl-power pl-glass" data-power></div>
    <div class="pl-banner pl-glass" data-banner role="status"><b></b><span></span></div>
    <div class="pl-third pl-glass" data-third aria-live="polite"><span class="pl-third-kicker" data-third-kicker></span><b data-third-title></b><span class="pl-third-sub" data-third-sub></span><p data-third-body></p></div>
    <span class="pl-live" data-live><i></i><span data-live-text>Repris</span></span>
    <button type="button" class="pl-skip" data-skip hidden>Hoppa över flygturen</button>
    <button class="pl-clean-hint pl-glass" type="button" data-clean-exit>Visa reglage</button>
    <div class="pl-help" data-help></div>`;
  document.body.append(root);
  const fade = document.createElement('div'); fade.className = 'pl-fade'; document.body.append(fade);
  const sheet = document.createElement('dialog'); sheet.className = 'pl-sheet';
  sheet.innerHTML = `<div class="pl-sheet-box pl-glass" ></div>`;
  document.body.append(sheet);
  const q = s => root.querySelector(s);
  const listeners = new AbortController();
  /* Lätt 3D's caddie: the slope legend above the quick pills, the hole's profile in the
     guide and, compact, under the distances */
  const legend = createSlopeLegend(document, { className: 'pl-slope-legend' });
  q('[data-quick-bar]').prepend(legend.el);
  const guideProfile = createElevationProfile(document, { className: 'pl-guide-profile' });
  q('[data-guide-note]').before(guideProfile.el);
  const distProfile = createElevationProfile(document, { compact: true, className: 'pl-dist-profile' });
  q('[data-rows]').after(distProfile.el);
  q('[data-menu]').onclick = onMenu;
  q('[data-clean-exit]').onclick = onCleanExit;
  q('[data-practice-exit]').onclick = onPracticeExit;
  q('[data-view]').onclick = () => onView?.();
  q('[data-replay]').onclick = () => onReplay?.();
  q('[data-open-holes]')?.addEventListener('click', () => { toggleGuide(false); onHolePicker?.(); });
  q('[data-zoom-btn]')?.addEventListener('click', () => onTargetZoom?.());
  q('[data-grid-btn]')?.addEventListener('click', () => onGridToggle?.());
  q('[data-practice-swing]')?.addEventListener('click', () => onPracticeSwing?.());
  q('[data-pin-btn]')?.addEventListener('click', () => onPinToggle?.());
  q('[data-drop-btn]')?.addEventListener('click', () => onDropToggle?.());
  q('[data-mulligan-btn]')?.addEventListener('click', () => onMulligan?.());
  q('[data-spinpad]')?.addEventListener('click', e => {
    const b = e.target.closest('button[data-spin]');
    if (!b) return;
    b.classList.add('hit');
    setTimeout(() => b.classList.remove('hit'), 180);
    onSpinNudge?.(b.dataset.spin);
  });
  const skipButton = q('[data-skip]');
  skipButton.onclick = onSkip;
  let cinemaLauncher = null;
  for (const b of root.querySelectorAll('[data-club]')) b.onclick = () => onClub(Number(b.dataset.club));
  const guideButton = q('[data-guide]'), guidePanel = q('[data-guide-panel]');
  const helpButton = q('[data-help-btn]'), helpPop = q('[data-help-pop]');
  const distToggle = q('[data-dist-toggle]'), condToggle = q('[data-cond-toggle]'), mapToggle = q('[data-map-toggle]');
  const toggleHelp = force => {
    const open = force ?? helpPop.hidden;
    helpPop.hidden = !open;
    helpButton?.setAttribute('aria-expanded', String(open));
    if (!open && helpPop.contains(document.activeElement)) helpButton?.focus();
  };
  helpButton?.addEventListener('click', () => toggleHelp());
  q('[data-help-close]')?.addEventListener('click', () => toggleHelp(false));
  let isPutting = false;
  const syncDistToggle = () => {
    if (!distToggle) return;
    const open = root.classList.contains('pl-dist-open');
    distToggle.setAttribute('aria-expanded', String(open));
    distToggle.textContent = isPutting
      ? (open ? 'Dölj puttinfo ▴' : 'Caddie · Putt ▾')
      : (open ? 'Dölj avstånd ▴' : 'Bak · Mitt · Fram ▾');
  };
  distToggle?.addEventListener('click', () => {
    root.classList.toggle('pl-dist-open');
    syncDistToggle();
  });
  condToggle?.addEventListener('click', () => {
    const open = root.classList.toggle('pl-cond-open');
    condToggle.setAttribute('aria-expanded', String(open));
  });
  mapToggle?.addEventListener('click', () => {
    const open = root.classList.toggle('pl-map-open');
    mapToggle.setAttribute('aria-pressed', String(open));
  });
  const toggleGuide = force => {
    const open = force ?? guidePanel.hidden;
    guidePanel.hidden = !open; guideButton.setAttribute('aria-expanded', String(open));
    if (open) onGuide?.();
    else if (guidePanel.contains(document.activeElement)) guideButton.focus();
  };
  guideButton.onclick = () => toggleGuide();
  q('[data-guide-close]').onclick = () => toggleGuide(false);
  q('[data-rows]').addEventListener('click', e => {
    if (e.target.closest('[data-clear-target]')) { onClearTarget?.(); return; }
    const hazard = e.target.closest('[data-hazard]');
    if (hazard) onHazard?.(Number(hazard.dataset.hazard));
  });
  const setupButton = q('[data-setup]'), setupPanel = q('[data-setup-panel]');
  const toggleSetup = force => {
    const open = force ?? setupPanel.hidden;
    if (open) closeClubGrid();
    setupPanel.hidden = !open; setupButton.setAttribute('aria-expanded', String(open));
    if (!open && setupPanel.contains(document.activeElement)) setupButton.focus();
    onSetupToggle?.(open);
  };
  setupButton.onclick = () => toggleSetup();
  q('[data-setup-close]')?.addEventListener('click', () => toggleSetup(false));
  q('[data-setup-reset]')?.addEventListener('click', () => onSetupReset?.());
  setupPanel.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    onSetup?.(b.closest('[data-pick]').dataset.pick, b.dataset.v);
  });
  /* the whole bag behind the club's name: it closes on Esc, a tap outside it, a
     swing or the shot's setup */
  const clubButton = q('[data-club-grid]'), clubPop = q('[data-club-pop]');
  function closeClubGrid({ focus = false } = {}) {
    if (!clubPop || clubPop.hidden) return;
    const inside = clubPop.contains(document.activeElement);
    clubPop.hidden = true;
    clubButton.setAttribute('aria-expanded', 'false');
    if (focus || inside) clubButton.focus({ preventScroll: true });
  }
  clubButton.addEventListener('click', () => { if (!clubPop.hidden) closeClubGrid(); else onClubGrid?.(); });
  q('[data-club-pop-close]').addEventListener('click', () => closeClubGrid({ focus: true }));
  clubPop.addEventListener('click', e => {
    const b = e.target.closest('button[data-pick-club]');
    if (!b) return;
    onClubPick?.(Number(b.dataset.pickClub));
    closeClubGrid({ focus: true });
  });
  document.addEventListener('pointerdown', e => {
    if (!clubPop.hidden && !clubPop.contains(e.target) && !clubButton.contains(e.target)) closeClubGrid();
  }, { capture: true, signal: listeners.signal });
  const help = text => { q('[data-help]').innerHTML = esc(text).replace(/(^|· )([^·]+?) ((?:[←→↑↓A-ZÅÄÖ](?: |$))+)/g, (all, lead, word, keys) => `${lead}${word} ${keys.trim().split(' ').map(k => `<kbd>${k}</kbd>`).join(' ')} `); };
  let bannerTimer = 0, flashTimer = 0, lastResult = null, opener = null, attempts = null;
  const resultButton = q('[data-stats]');
  function resultDetails() {
    const { outcome, title, note, rows } = lastResult;
    return `<p><b>${esc(outcome)}</b>${title ? ' · ' + esc(title) : ''}</p><p class="pl-sub">${esc(note)}</p>
      <dl class="pl-stats-grid">${rows.map(([key, value]) => `<div><dt>${esc(key)}</dt><dd>${figure(value)}</dd></div>`).join('')}</dl>`;
  }
  sheet.addEventListener('cancel', event => event.preventDefault());
  const hud = {
    root, sheet,
    /** Where the hole map lives. */
    get mapSlot() { return q('[data-map-slot]'); },
    get left() { return q('[data-map-slot]'); },
    /** The scorebug: the hole, its name, the stroke and the round so far. */
    hole({ n, par, length, strokes, name, index = null, received = 0, toPar = null, points = null }) {
      q('[data-hole]').textContent = n;
      q('[data-line1]').innerHTML = `Par ${esc(par)} · ${esc(length)} m${index != null ? `<span class="pl-idx"> · index ${esc(index)}</span>` : ''}`;
      q('[data-name]').textContent = name || `Hål ${n}`;
      q('[data-dots]').innerHTML = received > 0 ? '<i></i>'.repeat(Math.min(4, received)) : '';
      q('[data-dots]').title = received > 0 ? `${received} extraslag med ditt handicap` : '';
      q('[data-stroke]').textContent = attempts == null ? strokes + 1 : attempts + 1;
      const tp = q('[data-topar]');
      tp.textContent = points != null ? `${points} p` : toPar == null ? '' : toPar === 0 ? 'E' : toPar > 0 ? `+${toPar}` : `−${-toPar}`;
      tp.className = points == null && toPar ? (toPar < 0 ? 'under' : 'over') : '';
      guideButton.setAttribute('aria-label', `Hål ${n}, par ${par}, ${length} meter${name ? `, ${name}` : ''}. ${attempts == null ? `Slag ${strokes + 1}` : `Träningsförsök ${attempts + 1}`}. Banguide`);
    },
    /** The hole's page of the course guide. */
    guide({ title, sub, note, facts }) {
      q('[data-guide-title]').textContent = title; q('[data-guide-sub]').textContent = sub;
      q('[data-guide-note]').textContent = note || 'Klubben har ingen text om det här hålet.';
      q('[data-guide-facts]').textContent = facts || '';
    },
    toggleGuide,
    get guideOpen() { return !guidePanel.hidden; },
    toggleHelp,
    get helpOpen() { return !helpPop.hidden; },
    view(label) {
      q('[data-view-label]').textContent = label;
      q('[data-view]').setAttribute('aria-label', `Kamera: ${label}`);
    },
    /** The distance panel and the conditions card. */
    shot({ toPin, lie, liePct = null, lieTitle = '', slope = '', plays = '', playsTitle = '', windMs = 0, windDeg = 0, windLabel = '', windWord = '',
      green = null, target = null, hazards = [], cond = null, toLabel = 'Till hål', caddie = '', stimpLabel = '' }) {
      q('[data-to-label]').textContent = toLabel;
      q('[data-to]').innerHTML = `${metres(toPin)}<small>m</small>`;
      const bugDist = q('[data-bug-dist]');
      if (bugDist) {
        const plainPlays = plays ? plays.replace(/<[^>]+>/g, '').replace(/\bsom\s+/i, '').replace(/\s*m$/i, '').trim() : '';
        bugDist.innerHTML = `${metres(toPin)} m${plainPlays ? ` <small>· ${esc(plainPlays)}</small>` : ''}`;
      }
      const playsEl = q('[data-plays]');
      playsEl.hidden = !plays; playsEl.innerHTML = plays; playsEl.title = playsTitle;
      const greenEl = q('[data-green]');
      greenEl.hidden = !green;
      if (green) for (const key of ['back', 'centre', 'front']) greenEl.querySelector(`[data-g="${key}"]`).textContent = Number.isFinite(green[key]) ? Math.round(green[key]) : '–';
      const rows = [];
      if (target) rows.push(`<div class="pl-row-item target">${ICON.target}<span>Mål <b>${metres(target.dist)} m</b>${target.plays != null ? ` · spelas <b>${Math.round(target.plays)}</b>` : ''}</span><button type="button" data-clear-target aria-label="Ta bort målet" title="Ta bort målet (Backsteg)">×</button></div>`);
      /* the hazards ahead on the way the hole is played (ui/course-hazards.mjs), as
         Lätt 3D lists them: a tap aims there */
      hazards.slice(0, 3).forEach((z, i) => {
        const water = z.kind === 'water';
        rows.push(`<button type="button" class="pl-row-item pl-hazard ${water ? 'water' : 'sand'}" data-hazard="${i}" title="Sikta hit"
          aria-label="${esc(`Sikta på ${z.title}, ${z.front}${z.far ? `, ${z.far}` : ''}`)}">${water ? ICON.water : ICON.sand}<span>${esc(z.title)} <b>${esc(z.front)}</b></span>${z.far ? `<small>${esc(z.far)}</small>` : ''}</button>`);
      });
      q('[data-rows]').innerHTML = rows.join('');
      const wind = q('[data-wind]');
      wind.querySelector('.pl-dial').style.setProperty('--deg', `${windDeg}deg`);
      wind.classList.toggle('calm', !(windMs > .2));
      q('[data-wind-ms]').textContent = windMs > .2 ? windMs.toFixed(1).replace('.', ',') : '0';
      q('[data-wind-word]').textContent = windWord || (windMs > .2 ? '' : 'Stilla');
      wind.title = [windLabel, cond ? `${cond.label}${cond.note ? ` · ${cond.note}` : ''}` : ''].filter(Boolean).join(' · ');
      const miniArrow = q('[data-cond-mini-arrow]');
      if (miniArrow) miniArrow.style.transform = `rotate(${Math.round(windDeg)}deg)`;
      const miniWind = q('[data-cond-mini-wind]');
      if (miniWind) miniWind.textContent = windMs > .2 ? `${windMs.toFixed(1).replace('.', ',')}` : '0';
      const miniLie = q('[data-cond-mini-lie]');
      if (miniLie) miniLie.textContent = liePct != null ? `· ${liePct}%` : `· ${lie}`;
      q('[data-lie]').textContent = lie;
      const pct = q('[data-lie-pct]');
      pct.textContent = liePct != null ? `${liePct} %` : '';
      pct.classList.toggle('warn', liePct != null && liePct < 85);
      q('[data-liebar]').hidden = liePct == null;
      q('[data-liebar]').style.setProperty('--p', liePct != null ? Math.max(0, Math.min(1, (liePct - 40) / 60)).toFixed(3) : 1);
      q('[data-slope]').textContent = slope || '';
      q('[data-lie]').closest('.pl-cond-row').title = lieTitle;
      const stimpRow = q('[data-stimp-row]');
      if (stimpRow) {
        stimpRow.hidden = !stimpLabel;
        if (stimpLabel) q('[data-stimp]').textContent = stimpLabel;
      }
      q('[data-cond-row]').hidden = !cond;
      if (cond) { q('[data-cond]').textContent = cond.label; q('[data-cond-row]').title = cond.note; }
      const cadEl = q('[data-caddie]');
      if (cadEl) { cadEl.textContent = caddie || ''; cadEl.hidden = !caddie; }
    },
    /** Contextual quick action pills and top-right view/grid toggles. */
    quick({ putting = false, zoomActive = false, gridAvailable = false, gridOn = true, gridAway = false, pinIn = true, dropAvailable = false, dropActive = false, mulliganAvailable = false } = {}) {
      if (isPutting !== putting) { isPutting = putting; syncDistToggle(); }
      const zoomBtn = q('[data-zoom-btn]');
      if (zoomBtn) {
        const label = putting ? 'Låg putt' : 'Målvy';
        const span = zoomBtn.querySelector('[data-zoom-label]');
        if (span) span.textContent = label;
        else zoomBtn.textContent = label;
        zoomBtn.setAttribute('aria-pressed', String(zoomActive));
        zoomBtn.setAttribute('aria-label', zoomActive ? `${label} aktiv` : label);
      }
      const gridBtn = q('[data-grid-btn]');
      if (gridBtn) {
        gridBtn.hidden = !gridAvailable;
        gridBtn.setAttribute('aria-pressed', String(gridOn && !gridAway));
        /* far from the green the button takes the player to it with the grid drawn */
        gridBtn.title = gridAway ? 'Visa greenen med greengrid (Y)' : 'Greengrid på/av (Y)';
        const span = gridBtn.querySelector('[data-grid-label]');
        if (span) span.textContent = gridOn || gridAway ? 'Grid' : 'Grid av';
      }
      const pinBtn = q('[data-pin-btn]');
      if (pinBtn) {
        pinBtn.hidden = !putting;
        pinBtn.textContent = pinIn ? 'Flagga: I' : 'Flagga: Ur';
        pinBtn.setAttribute('aria-pressed', String(!pinIn));
      }
      const dropBtn = q('[data-drop-btn]');
      if (dropBtn) {
        dropBtn.hidden = !dropAvailable;
        dropBtn.setAttribute('aria-pressed', String(dropActive));
      }
      const mulBtn = q('[data-mulligan-btn]');
      if (mulBtn) mulBtn.hidden = !mulliganAvailable;
    },
    /** The green's slope legend while the grid is drawn: its summary ({ meanSlope, maxSlope }
        in per cent), or null to hide it. */
    slopeLegend(summary) {
      if (summary) legend.show(summary.count ? summary : null);
      else legend.hide();
    },
    /** The hole's height profile (ui/elevation-profile.mjs view models; null hides). */
    guideProfile(model) { guideProfile.update(model); },
    distProfile(model) { distProfile.update(model); },
    /** The whole bag: { clubs: [{ index, name, reach, selected, suggested }] }. */
    clubGrid({ clubs = [] } = {}) {
      if (!setupPanel.hidden) toggleSetup(false);
      q('[data-club-grid-list]').innerHTML = clubs.map(c => `<button type="button" data-pick-club="${c.index}" aria-pressed="${Boolean(c.selected)}"
        aria-label="${esc(`${c.name}${c.reach != null ? `, ${Math.round(c.reach)} meter` : ''}${c.suggested ? ', caddiens förslag' : ''}`)}"><b>${esc(c.name)}</b><small>${c.reach != null ? `${Math.round(c.reach)} m` : 'Putt'}</small>${c.suggested ? '<i aria-hidden="true"></i>' : ''}</button>`).join('');
      clubPop.hidden = false;
      clubButton.setAttribute('aria-expanded', 'true');
      (clubPop.querySelector('[aria-pressed=true]') || clubPop.querySelector('button[data-pick-club]'))?.focus({ preventScroll: true });
    },
    closeClubGrid,
    get clubGridOpen() { return !clubPop.hidden; },
    /** Floating projected target yardage/elevation badge for Målvy and putt aim distance. */
    targetTag(data) {
      const el = q('[data-target-tag]');
      if (!el) return;
      if (!data) { el.classList.remove('show'); return; }
      el.innerHTML = `${esc(data.text)}${data.sub ? `<small>${esc(data.sub)}</small>` : ''}`;
      el.style.left = `${data.x.toFixed(1)}px`;
      el.style.top = `${data.y.toFixed(1)}px`;
      el.classList.add('show');
    },
    /** TrackMan Practice Lab dispersion summary strip; pass null to hide. */
    practiceLab(data) {
      const el = q('[data-practice-lab]');
      if (!el) return;
      if (!data || !data.count) { el.classList.remove('show'); return; }
      q('[data-lab-count]').textContent = String(data.count);
      q('[data-lab-carry]').textContent = `${metres(data.avgCarry)} m`;
      q('[data-lab-spread]').textContent = data.spreadR != null ? `±${metres(data.spreadR)} m` : '–';
      q('[data-lab-best]').textContent = data.bestMiss != null ? `${metres(data.bestMiss)} m` : '–';
      el.classList.add('show');
    },
    /** Live in-flight TrackMan telemetry card; pass null to hide. */
    telemetry(data) {
      const el = q('[data-telemetry]');
      if (!el) return;
      if (!data) { el.classList.remove('show'); return; }
      q('[data-tel-dist]').textContent = `${metres(data.dist)} m`;
      q('[data-tel-apex]').textContent = `${Math.round(Math.max(0, data.height))} m`;
      q('[data-tel-speed]').textContent = `${Math.round(data.speedKmh)} km/h`;
      q('[data-tel-spin]').textContent = data.spinRpm > 0 ? `${Math.round(data.spinRpm / 50) * 50} rpm` : '–';
      q('[data-tel-pin]').textContent = `${metres(data.toPin)} m`;
      el.classList.add('show');
    },
    /** Floating 2D apex callout tag projected from 3D peak position. */
    apexTag(data) {
      const el = q('[data-apex]');
      if (!el) return;
      if (!data) { el.classList.remove('show'); return; }
      el.textContent = `Apex ${Math.round(data.height)} m`;
      el.style.left = `${data.x.toFixed(1)}px`;
      el.style.top = `${data.y.toFixed(1)}px`;
      el.classList.add('show');
    },
    /** Dramatic Heartbeat Moment vignette overlay. */
    heartbeat(on) { q('[data-heartbeat]')?.classList.toggle('show', Boolean(on)); },
    /** Arcade in-flight spin control pad (Lätt difficulty only). */
    spinPad(on) { q('[data-spinpad]')?.classList.toggle('show', Boolean(on)); },
    /** Nearest-to-Pin challenge status pill. */
    ntp(text) {
      const el = q('[data-ntp-bar]');
      if (!el) return;
      el.innerHTML = text || '';
      el.classList.toggle('show', Boolean(text));
    },
    /** The club and how far it goes from here as set up (play-mode reachOf). Where that is not the
        bag's own full carry, the number says why on hover. */
    club({ name, carry, putt, range, stock = null, full = true, type = null }) {
      q('[data-club-name]').textContent = name;
      const el = q('[data-club-carry]');
      // another shot type than a full swing names itself: "Chip · 30 m" is a chip's run, not the club's
      el.textContent = putt ? `mätare ${range} m` : `${type ? `${type} · ` : ''}${Math.round(carry)} m`;
      const differs = !putt && Number.isFinite(stock) && (!full || Math.abs(carry - stock) >= 1.5);
      const words = !differs ? '' : full
        ? `Bär ${Math.round(carry)} m härifrån, som slaget är inställt. Fullt slag från fairway: ${Math.round(stock)} m.`
        : `Går ${Math.round(carry)} m i allt härifrån, som slaget är inställt. Fullt slag från fairway bär ${Math.round(stock)} m.`;
      el.title = words;
    },
    power(text) { clearTimeout(flashTimer); const el = q('[data-power]'); el.className = 'pl-power pl-glass'; el.textContent = text || ''; el.classList.toggle('show', Boolean(text)); },
    /** A word by the swing for a moment (the tempo's verdict). */
    flash(text, tone = '', ms = 1600) {
      const el = q('[data-power]');
      el.textContent = text; el.className = `pl-power pl-glass show ${tone}`;
      clearTimeout(flashTimer); flashTimer = setTimeout(() => el.classList.remove('show'), ms);
    },
    /** The shot's setup on its button and in its panel. */
    setup({ types, labels, current, shapeable, putt }) {
      setupButton.hidden = putt;
      if (putt) toggleSetup(false);
      const words = [labels.type[current.type]];
      if (current.shape) words.push(labels.shape[current.shape]);
      if (current.height) words.push(labels.height[current.height]);
      if (current.spin) words.push(labels.spin[current.spin]);
      q('[data-setup-text]').textContent = words.join(' · ');
      const customized = current.type !== 'full' || Boolean(current.shape) || Boolean(current.height) || Boolean(current.spin);
      setupButton.classList.toggle('is-custom', customized);
      const resetBtn = q('[data-setup-reset]');
      if (resetBtn) resetBtn.hidden = !customized;
      const seg = (key, options, value) => {
        q(`[data-pick="${key}"]`).innerHTML = options.map(([v, label]) =>
          `<button type="button" data-v="${v}" aria-pressed="${String(v) === String(value)}">${esc(label)}</button>`).join('');
      };
      seg('type', types.map(t => [t, labels.type[t]]), current.type);
      seg('shape', [-2, -1, 0, 1, 2].map(v => [v, labels.shape[v]]), current.shape);
      seg('height', [-1, 0, 1].map(v => [v, labels.height[v]]), current.height);
      seg('spin', [-1, 0, 1].map(v => [v, labels.spin[v]]), current.spin);
      q('[data-row="shape"]').classList.toggle('off', !shapeable);
      q('[data-row="type"]').classList.toggle('off', types.length < 2);
    },
    toggleSetup,
    get setupOpen() { return !setupPanel.hidden; },
    /** The result belongs to the last settled shot, including a practice attempt. */
    stats(data) {
      lastResult = data;
      resultButton.hidden = !data;
      if (!data) return;
      q('[data-result-outcome]').textContent = data.outcome;
      q('[data-result-length]').textContent = data.summary;
    },
    finishResults() { resultButton.hidden = true; },
    scorecardResult() {
      return lastResult ? `<details class="pl-shot-review"><summary>Slagdata för senaste slaget</summary>${resultDetails()}</details>` : '';
    },
    practice(count, exitLabel = null) {
      attempts = count;
      q('[data-practice-exit]').hidden = count == null;
      q('[data-practice-exit]').disabled = false;
      if (exitLabel) {
        const button = q('[data-practice-exit]');
        button.textContent = exitLabel;
        button.setAttribute('aria-label', exitLabel);
        button.dataset.short = exitLabel === 'Till rundan' ? 'Tillbaka' : 'Avsluta';
      }
      q('.pl-bug-score small').textContent = count == null ? 'Slag' : 'Försök';
      if (count != null) {
        q('[data-stroke]').textContent = count + 1;
        q('[data-replay]').hidden = true;
      }
    },
    replay(available) { q('[data-replay]').hidden = !available || attempts != null; },
    help,
    banner(title, sub = '', tone = '', ms = 2600) {
      const el = q('[data-banner]');
      el.querySelector('b').textContent = title; el.querySelector('span').textContent = sub;
      el.className = `pl-banner pl-glass show ${tone}`;
      clearTimeout(bannerTimer);
      if (ms > 0) bannerTimer = setTimeout(() => el.classList.remove('show'), ms);
    },
    hideBanner() { q('[data-banner]').classList.remove('show'); },
    /** Letterboxed moments (the flyover, a replay): null ends them. live puts a broadcast bug up ('Repris'). */
    cinema(mode, { live = null, skip = true } = {}) {
      const restoreFocus = !mode && document.activeElement === skipButton;
      if (mode) cinemaLauncher = root.contains(document.activeElement) ? document.activeElement : null;
      document.body.classList.toggle('pl-cinema', Boolean(mode));
      const bug = q('[data-live]');
      bug.classList.toggle('show', Boolean(live));
      if (live) q('[data-live-text]').textContent = live;
      for (const panel of root.querySelectorAll('.pl-left,.pl-right,.pl-dock,.pl-swing')) panel.inert = Boolean(mode);
      skipButton.hidden = !mode || !skip;
      skipButton.textContent = mode === 'replay' ? 'Avsluta reprisen' : 'Hoppa över flygturen';
      if (!skipButton.hidden) skipButton.focus({ preventScroll: true });
      if (!mode) {
        this.third(null);
        if (restoreFocus) (cinemaLauncher?.checkVisibility?.({ visibilityProperty: true }) ? cinemaLauncher : q('[data-menu]')).focus({ preventScroll: true });
      }
    },
    /** The lower third: { kicker, title, sub, body } or null. */
    third(data) {
      const el = q('[data-third]');
      if (!data) { el.classList.remove('show'); return; }
      q('[data-third-kicker]').textContent = data.kicker || '';
      q('[data-third-title]').textContent = data.title || '';
      q('[data-third-sub]').textContent = data.sub || '';
      q('[data-third-body]').textContent = data.body || '';
      el.classList.add('show');
    },
    /** A broadcast bug on its own (Återupplev's), or null. */
    live(text) { const bug = q('[data-live]'); bug.classList.toggle('show', Boolean(text)); if (text) q('[data-live-text]').textContent = text; },
    fade(on) { fade.classList.toggle('on', on); },
    openResult,
    openSheet(html) {
      const box = sheet.querySelector('.pl-sheet-box');
      box.innerHTML = html;
      const heading = box.querySelector('h2');
      if (heading) { heading.id = 'pl-dialog-title'; sheet.setAttribute('aria-labelledby', heading.id); }
      if (!sheet.open) {
        opener = root.contains(document.activeElement) ? document.activeElement : q('[data-menu]');
        sheet.classList.add('open'); sheet.showModal();
      }
      box.scrollTop = 0;
      return box;
    },
    trapTab(event) {
      if (event.key !== 'Tab') return;
      const controls = [...sheet.querySelectorAll('button:enabled,a[href],input:enabled,select:enabled,summary')].filter(b => b.getClientRects().length && b.tabIndex >= 0);
      if (!controls.length) return;
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement !== edge && controls.includes(document.activeElement)) return;
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0]).focus();
    },
    closeSheet() {
      if (!sheet.open) return;
      sheet.close(); sheet.classList.remove('open');
      (opener?.getClientRects().length ? opener : q('[data-menu]')).focus({ preventScroll: true });
    },
    get sheetOpen() { return sheet.classList.contains('open'); },
    clean(on) {
      document.body.classList.toggle('pl-clean', on);
      q(on ? '[data-clean-exit]' : '[data-menu]').focus({ preventScroll: true });
    },
    dispose() { listeners.abort(); root.remove(); fade.remove(); sheet.remove(); bars.remove(); style.remove(); document.body.classList.remove('pl-clean', 'pl-cinema'); },
  };
  function openResult() {
    if (!lastResult) return false;
    const box = hud.openSheet(`<section>
      <div class="pl-result-heading"><h2>Slagdata</h2><button type="button" data-close-result class="pl-btn pl-ghost">Stäng</button></div>
      ${resultDetails()}
    </section>`);
    const close = box.querySelector('[data-close-result]');
    close.onclick = onCloseResult ?? (() => hud.closeSheet());
    close.focus({ preventScroll: true });
    return true;
  }
  resultButton.onclick = () => {
    if (!lastResult) return;
    resultButton.focus({ preventScroll: true });
    (onResult ?? openResult)();
  };
  return hud;
}

/** The card so far: holes in playing order, nine to a row with their sums, scores marked against par, points when there is a handicap. */
export function scorecardHtml(round, holes, points = null) {
  const played = round.order.filter(n => round.holes[n]?.holed || round.holes[n]?.picked);
  if (!played.length) return '<p class="pl-sub">Inga hål spelade ännu.</p>';
  const cells = played.map(n => {
    const card = round.holes[n], par = holes[n - 1].par, diff = card.strokes - par;
    return { n, par, strokes: card.picked ? null : card.strokes, cls: card.picked ? '' : diff < 0 ? 'under' : diff > 0 ? 'over' : '', points: points?.(n) ?? null };
  });
  const rows = [];
  for (let i = 0; i < cells.length; i += 9) {
    const part = cells.slice(i, i + 9);
    const sum = key => part.reduce((s, c) => s + (c[key] ?? 0), 0);
    const showPoints = part.some(c => c.points != null);
    rows.push(`<table class="pl-table"><tr><th>Hål</th>${part.map(c => `<th>${c.n}</th>`).join('')}<th class="sum">Σ</th></tr>
      <tr><th>Par</th>${part.map(c => `<td>${c.par}</td>`).join('')}<td class="sum">${sum('par')}</td></tr>
      <tr><th>Slag</th>${part.map(c => `<td class="${c.cls}"><span>${c.strokes ?? '–'}</span></td>`).join('')}<td class="sum">${sum('strokes')}</td></tr>${showPoints
        ? `<tr><th>Poäng</th>${part.map(c => `<td>${c.points ?? ''}</td>`).join('')}<td class="sum">${sum('points')}</td></tr>` : ''}</table>`);
  }
  return rows.join('');
}
