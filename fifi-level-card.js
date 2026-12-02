/*
 * fifi-level-card.js  â€”  spirit-level card for Fifi the camper (Home Assistant)
 *
 * - Side photo tilts with pitch (front/back), front photo tilts with roll (left/right)
 * - Bubble level: the bubble moves to the HIGH side, green when within tolerance
 * - Turns the ESPHome "Levelling Active" switch ON while the card is on screen
 *   and OFF a moment after you leave the view (Board B also auto-offs after 15 min)
 *
 * Install: copy to /config/www/fifi/ and add the resource
 *          /local/fifi/fifi-level-card.js?v=4   (type: JavaScript module)
 */
class FifiLevelCard extends HTMLElement {
  setConfig(config) {
    for (const k of ["pitch", "roll", "active"]) {
      if (!config[k]) throw new Error(`fifi-level-card: '${k}' is required`);
    }
    this._config = Object.assign(
      { exaggerate: 2, max_display_deg: 15, default_tolerance: 0.5, title: "Fifi Level", height: "calc(100vh - 16px)" },
      config
    );
    this._built = false;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    if (this._connected && !this._activated) this._activate();
    this._keepOn();
    this._update();
  }

  connectedCallback() {
    this._connected = true;
    if (this._hass) this._activate();
  }

  disconnectedCallback() {
    this._connected = false;
    this._deactivate();
  }

  getCardSize() {
    return 9;
  }

  // ---------------------------------------------------------------- sensor on/off
  _turn(service) {
    if (!this._hass) return;
    try {
      this._hass.callService("switch", service, { entity_id: this._config.active });
    } catch (e) {
      /* ignore */
    }
  }

  _activate() {
    this._activated = true;
    clearTimeout(this._offTimer);
    this._lastOn = Date.now();
    this._turn("turn_on");
  }

  _deactivate() {
    if (!this._activated) return;
    this._activated = false;
    clearTimeout(this._offTimer);
    // HA sometimes re-attaches a card straight away while re-rendering a view
    this._offTimer = setTimeout(() => {
      if (!this._connected) this._turn("turn_off");
    }, 2000);
  }

  // If the board switched itself off (15-min failsafe) while we're still on screen
  _keepOn() {
    if (!this._connected || !this._hass) return;
    const st = this._hass.states[this._config.active];
    if (st && st.state === "off" && Date.now() - (this._lastOn || 0) > 10000) {
      this._lastOn = Date.now();
      this._turn("turn_on");
    }
  }

  // ---------------------------------------------------------------- UI
  _build() {
    const c = this._config;
    const root = this.attachShadow ? (this.shadowRoot || this.attachShadow({ mode: "open" })) : this;
    root.innerHTML = `
      <style>
        :host { display:block; }
        ha-card { padding:12px; box-sizing:border-box; height:${c.height}; overflow:hidden; }
        .wrap { display:grid; grid-template-columns: minmax(0,1.6fr) minmax(0,1fr); gap:16px; height:100%; }
        @media (max-width: 480px) { .wrap { grid-template-columns: 1fr; } }
        .views { display:grid; grid-template-rows: minmax(0,1fr) minmax(0,1fr); gap:8px; min-height:0; height:100%; }
        .view { display:flex; flex-direction:column; min-height:0; overflow:hidden; border-radius:12px;
                background: var(--secondary-background-color, rgba(127,127,127,.08)); padding:8px 12px; }
        .row { display:flex; justify-content:space-between; align-items:baseline; }
        .lbl { font-size:16px; color: var(--secondary-text-color); }
        .val { font-size:32px; font-weight:600; font-variant-numeric: tabular-nums; }
        .stage { position:relative; flex:1 1 0; min-height:0; display:flex; align-items:center; justify-content:center; overflow:hidden; }
        .stage img { max-width:92%; max-height:100%; height:100%; object-fit:contain; transition: transform .35s ease-out; }
        .stage .ground { position:absolute; left:4%; right:4%; bottom:6%; border-top:2px dashed var(--divider-color, #888); }
        .side { display:flex; flex-direction:column; align-items:center; justify-content:space-between; gap:8px; min-height:0; }
        .title { font-size:20px; font-weight:600; align-self:flex-start; }
        @media (max-height: 520px) { .title, .sub { display:none; } }
        svg { width:100%; max-width:300px; max-height:44vh; height:auto; flex:0 1 auto; }
        .status { font-size:20px; font-weight:600; text-align:center; min-height:1.4em; }
        .sub { font-size:13px; color: var(--secondary-text-color); text-align:center; }
        .btns { display:flex; gap:10px; flex-wrap:wrap; justify-content:center; }
        button { font:inherit; font-size:18px; padding:12px 18px; border-radius:12px; min-height:48px; border:none; cursor:pointer;
                 background: var(--primary-color); color: var(--text-primary-color, #fff); }
        button.ghost { background:transparent; color: var(--primary-color); border:1px solid var(--primary-color); }
        .ok { color: var(--success-color, #43a047); }
        .near { color: var(--warning-color, #ffa000); }
        .off { color: var(--error-color, #e53935); }
      </style>
      <ha-card>
        <div class="wrap">
          <div class="views">
            <div class="view">
              <div class="row"><span class="lbl">Front / back (pitch)</span><span class="val" id="pv">â€“</span></div>
              <div class="stage"><div class="ground"></div><img id="sideimg" alt="Side view"></div>
            </div>
            <div class="view">
              <div class="row"><span class="lbl">Left / right (roll)</span><span class="val" id="rv">â€“</span></div>
              <div class="stage"><div class="ground"></div><img id="frontimg" alt="Front view"></div>
            </div>
          </div>
          <div class="side">
            <div class="title">${c.title}</div>
            <svg viewBox="-110 -110 220 220" aria-label="Bubble level">
              <circle r="100" fill="var(--secondary-background-color, rgba(127,127,127,.1))" stroke="var(--divider-color,#888)" stroke-width="2"/>
              <circle r="50" fill="none" stroke="var(--divider-color,#888)" stroke-width="1"/>
              <circle id="tol" r="10" fill="none" stroke="var(--success-color,#43a047)" stroke-width="2"/>
              <line x1="-100" y1="0" x2="100" y2="0" stroke="var(--divider-color,#888)" stroke-width="1"/>
              <line x1="0" y1="-100" x2="0" y2="100" stroke="var(--divider-color,#888)" stroke-width="1"/>
              <text x="0" y="-84" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">FRONT</text>
              <text x="0" y="94" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">REAR</text>
              <text x="-90" y="4" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">L</text>
              <text x="90" y="4" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">R</text>
              <circle id="bubble" r="14" cx="0" cy="0" fill="var(--success-color,#43a047)" fill-opacity=".85"
                      style="transition: cx .35s ease-out, cy .35s ease-out"/>
            </svg>
            <div class="status" id="st">Starting sensorâ€¦</div>
            <div class="sub" id="sub">The bubble moves to the high side</div>
            <div class="btns">
              ${c.calibrate ? '<button id="cal" class="ghost">Calibrate level here</button>' : ""}
              <button id="back">Back</button>
            </div>
          </div>
        </div>
      </ha-card>`;
    this._el = (id) => root.getElementById(id);
    if (c.side_image) this._el("sideimg").src = c.side_image;
    if (c.front_image) this._el("frontimg").src = c.front_image;

    this._el("back").addEventListener("click", () => {
      if (c.back_path) {
        history.pushState(null, "", c.back_path);
        window.dispatchEvent(new CustomEvent("location-changed"));
      } else {
        history.back();
      }
    });
    const cal = this._el("cal");
    if (cal) {
      cal.addEventListener("click", () => {
        if (confirm("Is Fifi parked exactly level? This sets the current position as zero.")) {
          this._hass.callService("button", "press", { entity_id: c.calibrate });
        }
      });
    }
    this._built = true;
  }

  _num(entity) {
    const s = entity && this._hass.states[entity];
    if (!s) return NaN;
    const v = parseFloat(s.state);
    return Number.isFinite(v) ? v : NaN;
  }

  _update() {
    if (!this._built || !this._hass) return;
    const c = this._config;
    const p = this._num(c.pitch);
    const r = this._num(c.roll);
    const tolNum = this._num(c.tolerance);
    const tol = Number.isFinite(tolNum) ? tolNum : c.default_tolerance;
    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    const fmt = (v) => (Number.isFinite(v) ? `${v > 0 ? "+" : ""}${v.toFixed(1)}Â°` : "â€“");

    this._el("pv").textContent = fmt(p);
    this._el("rv").textContent = fmt(r);

    // Photos: side view faces LEFT, so front-high = clockwise (+).
    // Front view: van's left is on the picture's right, so left-high = anticlockwise (âˆ’).
    const ex = c.exaggerate, mx = c.max_display_deg;
    if (Number.isFinite(p)) this._el("sideimg").style.transform = `rotate(${clamp(p * ex, mx)}deg)`;
    if (Number.isFinite(r)) this._el("frontimg").style.transform = `rotate(${clamp(-r * ex, mx)}deg)`;

    // Bubble: 10 px per degree, moves to the HIGH side
    const scale = 10;
    let bx = Number.isFinite(r) ? -r * scale : 0;
    let by = Number.isFinite(p) ? -p * scale : 0;
    const d = Math.hypot(bx, by), maxR = 84;
    if (d > maxR) { bx *= maxR / d; by *= maxR / d; }
    const bubble = this._el("bubble");
    bubble.setAttribute("cx", bx.toFixed(1));
    bubble.setAttribute("cy", by.toFixed(1));
    this._el("tol").setAttribute("r", Math.max(4, Math.min(90, tol * scale)).toFixed(1));

    const worst = Math.max(Math.abs(p), Math.abs(r));
    let cls = "off", color = "var(--error-color,#e53935)";
    if (worst <= tol) { cls = "ok"; color = "var(--success-color,#43a047)"; }
    else if (worst <= 2) { cls = "near"; color = "var(--warning-color,#ffa000)"; }
    bubble.setAttribute("fill", color);

    const st = this._el("st");
    const statusState = c.status && this._hass.states[c.status] ? this._hass.states[c.status].state : "";
    if (!Number.isFinite(p) || !Number.isFinite(r)) {
      st.textContent = "Starting sensorâ€¦";
      st.className = "status";
    } else {
      st.textContent = worst <= tol ? "Level" : (statusState && statusState !== "unknown" ? statusState : "Not level");
      st.className = "status " + cls;
    }
  }
}

if (!customElements.get("fifi-level-card")) customElements.define("fifi-level-card", FifiLevelCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "fifi-level-card",
  name: "Fifi Level Card",
  description: "Spirit level for Fifi the camper (MPU6050 via ESPHome)",
});

/* ===========================================================================
 * fifi-tiles-card  â€”  full-screen big-tile page for the Fifi panel
 *   - fills the whole screen (sizes follow the screen height)
 *   - nav bar of big buttons on top, then a grid of large tiles
 *   Tile options:
 *     entity            main entity (switch = tap toggles; sensor = shows value)
 *     name, icon        label and mdi icon
 *     color             accent colour (CSS colour or HA colour name)
 *     kind              toggle | sensor | press | battery   (auto from entity domain)
 *     secondary_entity  small line under the value
 *     decimals          rounding for numeric values
 *     warn_above / warn_below   value turns red past these limits
 *     confirm           text for a confirmation question (kind: press)
 *     span              how many columns the tile uses
 *     battery: soc, current, capacity_ah
 * ========================================================================= */
class FifiTilesCard extends HTMLElement {
  setConfig(config) {
    if (!config.tiles) throw new Error("fifi-tiles-card: 'tiles' is required");
    this._config = Object.assign({ columns: 3, height: "calc(100vh - 16px)", nav: [] }, config);
    this._built = false;
  }
  getCardSize() { return 10; }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    this._update();
  }

  _colour(c) {
    const named = { amber: "#ffc107", blue: "#2196f3", red: "#f44336", green: "#4caf50", orange: "#ff9800",
      "deep-orange": "#ff5722", cyan: "#00bcd4", grey: "#9e9e9e", brown: "#8d6e63", purple: "#9c27b0", teal: "#009688" };
    return named[c] || c || "var(--primary-color)";
  }

  _build() {
    const c = this._config;
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    const navH = c.nav.length ? 15 : 0;
    root.innerHTML = `
      <style>
        :host { display:block; }
        ha-card { height:${c.height}; box-sizing:border-box; padding:1.6vh; display:flex; flex-direction:column; gap:1.6vh; overflow:hidden; }
        .nav { display:grid; grid-template-columns: repeat(${c.nav.length || 1}, 1fr); gap:1.6vh; height:${navH}vh; flex:0 0 auto; }
        .nb { display:flex; align-items:center; justify-content:center; gap:1.5vh; border-radius:2vh; cursor:pointer;
              background: var(--secondary-background-color, rgba(127,127,127,.12)); font-size:4.4vh; font-weight:600;
              color: var(--primary-text-color); user-select:none; }
        .nb ha-icon { --mdc-icon-size: 6vh; color: var(--secondary-text-color); }
        .nb.active { background: var(--primary-color); color: var(--text-primary-color, #fff); }
        .nb.active ha-icon { color: var(--text-primary-color, #fff); }
        .grid { flex:1 1 auto; display:grid; grid-template-columns: repeat(${c.columns}, 1fr); grid-auto-rows: 1fr; gap:1.6vh; min-height:0; }
        .t { position:relative; display:flex; align-items:center; gap:2.2vh; padding:0 2.6vh; border-radius:2.4vh; cursor:pointer;
             background: var(--secondary-background-color, rgba(127,127,127,.12)); min-width:0; overflow:hidden; user-select:none;
             transition: background .2s; }
        .t:active { filter: brightness(1.3); }
        .ic { flex:0 0 auto; width:13vh; height:13vh; border-radius:50%; display:flex; align-items:center; justify-content:center;
              background: rgba(127,127,127,.18); }
        .ic ha-icon { --mdc-icon-size: 8vh; color: var(--secondary-text-color); }
        .tx { min-width:0; display:flex; flex-direction:column; gap:.6vh; }
        .nm { font-size:5.2vh; font-weight:600; color: var(--primary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .vl { font-size:6.4vh; font-weight:700; color: var(--primary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .sc { font-size:3.8vh; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .vl.warn { color: var(--error-color, #f44336); }
        .vert .t { flex-direction:column; justify-content:center; text-align:center; gap:1.4vh; padding:1.4vh; }
        .vert .tx { align-items:center; gap:.2vh; max-width:100%; }
      </style>
      <ha-card class="${c.vertical ? "vert" : ""}">
        ${c.nav.length ? `<div class="nav">${c.nav.map((n, i) =>
          `<div class="nb ${n.name === c.active ? "active" : ""}" data-i="${i}"><ha-icon icon="${n.icon || "mdi:circle"}"></ha-icon><span>${n.name}</span></div>`).join("")}</div>` : ""}
        <div class="grid">${c.tiles.map((t, i) =>
          `<div class="t" data-i="${i}" style="${t.span ? `grid-column: span ${t.span};` : ""}">
             <div class="ic"><ha-icon icon="${t.icon || "mdi:circle"}"></ha-icon></div>
             <div class="tx"><div class="nm">${t.name || ""}</div><div class="vl"></div><div class="sc"></div></div>
           </div>`).join("")}</div>
      </ha-card>`;
    root.querySelectorAll(".nb").forEach((el) => el.addEventListener("click", () => {
      const n = c.nav[+el.dataset.i];
      if (!n.path || n.name === c.active) return;
      history.pushState(null, "", n.path);
      window.dispatchEvent(new CustomEvent("location-changed"));
    }));
    root.querySelectorAll(".t").forEach((el) => el.addEventListener("click", () => this._tap(c.tiles[+el.dataset.i])));
    this._root = root;
    this._built = true;
  }

  _kind(t) {
    if (t.kind) return t.kind;
    const d = (t.entity || "").split(".")[0];
    if (["switch", "light", "fan", "input_boolean"].includes(d)) return "toggle";
    if (d === "button") return "press";
    return "sensor";
  }

  _tap(t) {
    const k = this._kind(t), h = this._hass;
    if (k === "toggle") {
      h.callService("homeassistant", "toggle", { entity_id: t.entity });
    } else if (k === "press") {
      if (!t.confirm || confirm(t.confirm)) h.callService("button", "press", { entity_id: t.entity });
    } else {
      const id = t.entity || t.soc;
      if (id) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
    }
  }

  _fmt(id, dec) {
    const s = id && this._hass.states[id];
    if (!s) return { txt: "â€“", num: NaN };
    const v = parseFloat(s.state);
    const u = s.attributes.unit_of_measurement || "";
    if (!Number.isFinite(v)) return { txt: s.state === "unavailable" ? "n/a" : s.state, num: NaN };
    const txt = (dec !== undefined ? v.toFixed(dec) : String(Math.round(v * 10) / 10)) + (u ? (u === "%" ? " %" : " " + u) : "");
    return { txt, num: v };
  }

  _ago(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return "";
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
  }

  _update() {
    if (!this._built || !this._hass) return;
    const tiles = this._root.querySelectorAll(".t");
    this._config.tiles.forEach((t, i) => {
      const el = tiles[i], k = this._kind(t), col = this._colour(t.color);
      const vl = el.querySelector(".vl"), sc = el.querySelector(".sc"), ic = el.querySelector(".ic"), icon = el.querySelector(".ic ha-icon");
      let on = false, value = "", sub = "", warn = false;

      if (k === "toggle") {
        const s = this._hass.states[t.entity];
        on = !!s && s.state === "on";
        value = !s ? "â€“" : s.state === "on" ? "On" : s.state === "off" ? "Off" : "n/a";
      } else if (k === "press") {
        const s = this._hass.states[t.entity];
        value = t.value || "Tap";
        sub = s && !["unknown", "unavailable"].includes(s.state) ? `Pressed ${this._ago(s.state)}` : "";
      } else if (k === "battery") {
        const soc = this._fmt(t.soc, 0), cur = this._fmt(t.current, 1);
        value = soc.txt;
        const cap = t.capacity_ah || 300, i2 = cur.num, sv = soc.num;
        if (Number.isFinite(i2) && Number.isFinite(sv)) {
          let hrs = NaN, lbl = "";
          if (i2 < -0.3) { hrs = (sv / 100) * cap / -i2; lbl = "Empty in"; }
          else if (i2 > 0.3) { hrs = ((100 - sv) / 100) * cap / i2; lbl = "Full in"; }
          sub = Number.isFinite(hrs) ? `${lbl} ${Math.floor(hrs)}h ${Math.round((hrs % 1) * 60)}m` : "Idle";
        }
        on = Number.isFinite(sv);
        warn = Number.isFinite(sv) && sv < (t.warn_below ?? 25);
      } else {
        const f = this._fmt(t.entity, t.decimals);
        value = f.txt;
        on = Number.isFinite(f.num) && (t.active_above === undefined || f.num > t.active_above);
        if (t.always_coloured) on = true;
        warn = (t.warn_above !== undefined && f.num > t.warn_above) || (t.warn_below !== undefined && f.num < t.warn_below);
      }
      if (t.secondary_entity) {
        const f2 = this._fmt(t.secondary_entity, t.secondary_decimals);
        sub = (t.secondary_prefix || "") + f2.txt;
      }
      vl.textContent = value;
      vl.classList.toggle("warn", !!warn);
      sc.textContent = sub;
      sc.style.display = sub ? "" : "none";
      const lit = k === "toggle" ? on : (k === "press" || on);
      ic.style.background = lit ? `color-mix(in srgb, ${col} 25%, transparent)` : "rgba(127,127,127,.18)";
      icon.style.color = lit ? col : "var(--secondary-text-color)";
      el.style.background = k === "toggle" && on ? `color-mix(in srgb, ${col} 18%, var(--secondary-background-color, #333))` : "";
    });
  }
}
if (!customElements.get("fifi-tiles-card")) customElements.define("fifi-tiles-card", FifiTilesCard);
window.customCards.push({ type: "fifi-tiles-card", name: "Fifi Tiles Card", description: "Full-screen big tiles for the Fifi panel" });