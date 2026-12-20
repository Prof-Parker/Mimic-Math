/* Mock infusion pumps. Each pump exposes mount(host, ctx) -> { result(), touched() }.
 * ctx.primary: { name, short, rate, vtbi } when a primary infusion is already running (piggyback questions).
 * result(): { mode: 'primary'|'secondary'|null, rate, vtbi, started, primaryRate }
 *
 * B. Braun Infusomat Space: modelled on the Instructions for Use for software 686G (keys, arrow-key digit entry,
 * start-up questions, Main Menu, Special Functions > Piggyback, PRIM/PIGY headline).
 * BD Alaris 8015 PC unit + LVP module: modelled on the general Alaris workflow (Channel Select, Basic Infusion,
 * soft keys, Secondary). Instructors should check it against their own units. */
(function (g) {
  'use strict';
  const MM = (g.MM = g.MM || {});
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const show = (v) => (v == null || v === 0 ? '---' : MM.fmt(v));
  const hrsText = (h) => { if (!isFinite(h) || h <= 0) return '--:--'; const m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  /* =====================================================================
   * B. Braun Infusomat Space
   * ===================================================================== */
  function mountBraun(host, ctx) {
    const s = {
      on: !!ctx.primary, screen: ctx.primary ? 'run' : 'off', ctxName: 'PRIM', menuIdx: 0, msg: null, edit: null,
      prim: ctx.primary ? { rate: ctx.primary.rate, vtbi: ctx.primary.vtbi, time: null } : { rate: null, vtbi: null, time: null },
      pigy: null, running: !!ctx.primary, runCtx: 'PRIM', touched: false, primProgrammed: false, last: { rate: 50, vtbi: 250 }, pgyAuto: true,
      fill: ctx.primary ? 1 : 0, timer: null // fill: fraction of the line primed with fluid
    };
    /* Priming runs until the student stops it with OK, as on the pump; the line fills in about 4 s. */
    function startPriming() {
      s.screen = 'priming'; s.touched = true;
      s.timer = setInterval(() => {
        if (!host.isConnected || s.screen !== 'priming') { clearInterval(s.timer); s.timer = null; return; }
        s.fill = Math.min(1, s.fill + 0.025);
        render();
      }, 100);
    }
    function stopPriming() { clearInterval(s.timer); s.timer = null; s.screen = 'prime'; }
    const lineBar = () => '<div class="bb-line" role="img" aria-label="Line ' + Math.round(s.fill * 100) + '% primed"><i style="width:' + Math.round(s.fill * 100) + '%"></i></div>';
    const LINE = 'Infusomat Space Line';
    const cur = () => (s.ctxName === 'PIGY' ? s.pigy : s.prim);
    const menuItems = () => (s.pigy ? [s.ctxName === 'PIGY' ? 'Change to PRIM' : 'Change to PGY', 'Rate', 'VTBI', 'Time', 'Special Functions', 'Options', 'Status']
      : ['Rate', 'VTBI', 'Time', 'Special Functions', 'Options', 'Status']);
    const SPECIAL = ['Dose Rate Calculation', 'Drug Library', 'Piggyback'];

    function flash(text, next) { s.msg = { text, next: next || s.screen }; s.screen = 'msg'; }
    function recalc(t, changed) {
      /* two of rate / VTBI / time give the third */
      if (changed === 'time' && t.vtbi && t.time) t.rate = MM.round(t.vtbi / t.time, t.vtbi / t.time >= 100 ? 1 : 2);
      else if (t.rate && t.vtbi) t.time = t.vtbi / t.rate;
    }
    function openEdit(field) {
      const t = cur();
      if (field === 'time') {
        const m = t.time ? Math.round(t.time * 60) : 0;
        s.edit = { field, digits: [Math.floor(m / 600) % 10, Math.floor(m / 60) % 10, Math.floor((m % 60) / 10), m % 10], cursor: 1, back: s.screen };
      } else {
        const v = Math.round((t[field] || 0) * 100);
        const d = String(v).padStart(6, '0').slice(-6).split('').map(Number);
        s.edit = { field, digits: d, cursor: 3, back: s.screen };
      }
      s.screen = 'edit';
    }
    const editValue = () => {
      const d = s.edit.digits;
      if (s.edit.field === 'time') return ((d[0] * 10 + d[1]) * 60 + d[2] * 10 + d[3]) / 60;
      return +(d.slice(0, 4).join('') + '.' + d.slice(4).join(''));
    };
    function confirmEdit() {
      const f = s.edit.field, v = editValue(), t = cur();
      if (f === 'rate' && v > 1200) return flash('Rate above 1200 mL/h is not possible', 'edit');
      if (f !== 'time' && v > 9999) return flash('VTBI above 9999 mL is not possible', 'edit');
      t[f] = v || null;
      recalc(t, f);
      s.touched = true;
      if (s.ctxName === 'PRIM' && (f === 'rate' || f === 'vtbi' || f === 'time')) s.primProgrammed = true;
      s.screen = s.edit.back === 'firstVtbi' ? 'menu' : 'menu';
      s.edit = null;
    }

    function key(k) {
      if (k === 'onoff') {
        if (!s.on) { s.on = true; s.screen = 'selftest'; render(); setTimeout(() => { if (s.screen === 'selftest') { s.screen = 'line'; render(); } }, 900); return; }
        return flash('Press and hold On/Off for 3 seconds to turn off. (Not needed in this practice.)');
      }
      if (!s.on) return;
      if (s.screen === 'msg') { if (k === 'ok' || k === 'c') { s.screen = s.msg.next; s.msg = null; } return; }
      if (k === 'door') return flash('Do not open the door while the line is in use.');
      if (k === 'bolus') return flash('Bolus is not used in this practice.');
      if (k === 'connect') return flash('No SpaceStation connection in this practice.');
      if (k === 'startstop') {
        if (s.running) { s.running = false; s.screen = 'menu'; s.menuIdx = 0; return; }
        if (['menu', 'run'].indexOf(s.screen) < 0) return flash('Finish programming before starting.');
        const t = cur();
        if (!t.rate) return flash('Please enter a rate', 'menu');
        if (s.ctxName === 'PIGY' && !t.vtbi) return flash('Please enter VTBI for the piggyback', 'menu');
        if (s.fill < 1) { s.running = false; return flash('Air in line! Infusion stopped. Disconnect the patient and prime the line completely before starting.', 'prime'); }
        s.running = true; s.runCtx = s.ctxName; s.screen = 'run'; s.touched = true;
        if (s.ctxName === 'PRIM') s.primProgrammed = s.primProgrammed || !ctx.primary;
        return;
      }
      switch (s.screen) {
        case 'selftest': return;
        case 'line': if (k === 'right' || k === 'ok') s.screen = 'prime'; return;
        case 'prime':
          if (k === 'up') return startPriming();
          if (k === 'down') s.screen = s.primProgrammed || s.prim.rate ? 'menu' : 'last'; return;
        case 'priming': if (k === 'ok') stopPriming(); return;
        case 'last':
          if (k === 'up') { s.prim = { rate: s.last.rate, vtbi: s.last.vtbi, time: s.last.vtbi / s.last.rate }; s.screen = 'menu'; s.menuIdx = 0; }
          if (k === 'down') { s.screen = 'firstVtbi'; openEdit('vtbi'); s.edit.back = 'firstVtbi'; }
          return;
        case 'edit': {
          const e = s.edit;
          if (k === 'left') e.cursor = Math.max(0, e.cursor - 1);
          else if (k === 'right') e.cursor = Math.min(e.digits.length - 1, e.cursor + 1);
          else if (k === 'up' || k === 'down') {
            const max = e.field === 'time' && e.cursor === 2 ? 5 : 9;
            e.digits[e.cursor] = (e.digits[e.cursor] + (k === 'up' ? 1 : max)) % (max + 1);
          } else if (k === 'c') { if (editValue() > 0) e.digits = e.digits.map(() => 0); else if (e.back !== 'firstVtbi') { s.screen = 'menu'; s.edit = null; } }
          else if (k === 'ok') confirmEdit();
          return;
        }
        case 'run':
          if (k === 'c') { s.screen = 'menu'; s.menuIdx = 0; }
          return;
        case 'menu': {
          const items = menuItems();
          if (k === 'up') s.menuIdx = (s.menuIdx + items.length - 1) % items.length;
          else if (k === 'down') s.menuIdx = (s.menuIdx + 1) % items.length;
          else if (k === 'c' && s.running) s.screen = 'run';
          else if (k === 'right' || k === 'ok') {
            const it = items[s.menuIdx];
            if (it === 'Rate') openEdit('rate');
            else if (it === 'VTBI') openEdit('vtbi');
            else if (it === 'Time') openEdit('time');
            else if (it === 'Special Functions') { s.screen = 'special'; s.specIdx = 0; }
            else if (it === 'Change to PRIM' || it === 'Change to PGY') {
              if (s.running) return flash('Stop the pump before changing between PRIM and PIGY.', 'menu');
              s.ctxName = s.ctxName === 'PIGY' ? 'PRIM' : 'PIGY';
            } else flash(it + ' is not used in this practice.', 'menu');
          }
          return;
        }
        case 'special':
          if (k === 'up') s.specIdx = (s.specIdx + SPECIAL.length - 1) % SPECIAL.length;
          else if (k === 'down') s.specIdx = (s.specIdx + 1) % SPECIAL.length;
          else if (k === 'c') s.screen = 'menu';
          else if (k === 'right' || k === 'ok') {
            const it = SPECIAL[s.specIdx];
            if (it !== 'Piggyback') return flash(it + ' is not used in this practice: program the rate in mL/h.', 'special');
            if (s.running) return flash('Stop the infusion before starting piggyback.', 'special');
            if (!s.prim.rate || !s.prim.vtbi) return flash('Rate and VTBI of the primary infusion must be set first.', 'special');
            s.screen = 'pgyAuto';
          }
          return;
        case 'pgyAuto':
          if (k === 'up' || k === 'down') { s.pgyAuto = k === 'up'; s.pigy = s.pigy || { rate: null, vtbi: null, time: null }; s.ctxName = 'PIGY'; s.screen = 'menu'; s.menuIdx = 1; s.touched = true; }
          else if (k === 'c') s.screen = 'special';
          return;
      }
    }

    function headline() {
      const t = s.ctxName;
      return '<div class="bb-head"><span>' + (s.pigy || s.runCtx === 'PIGY' ? t : 'mL/h') + '</span><span>' + (s.running ? '▸▸▸' : '') + '</span><span class="bb-batt">▮▮▮</span></div>';
    }
    function screenHTML() {
      if (!s.on) return '<div class="bb-off"></div>';
      const t = cur();
      switch (s.screen) {
        case 'selftest': return '<div class="bb-center">Self-test active<br><small>Software 686G</small></div>';
        case 'line': return headline() + '<div class="bb-body"><div>Line:</div><div class="bb-sel">' + LINE + '</div></div><div class="bb-help">Confirm line with ▶</div>';
        case 'prime': return headline() + '<div class="bb-body"><div class="bb-q">Prime line?</div>' + lineBar() + '<div class="bb-muted">' + (s.fill >= 1 ? 'Fluid has reached the end of the line.' : s.fill > 0 ? 'Air still in the line.' : 'Line is empty.') + '</div></div><div class="bb-help">▲ Prime &nbsp; ▼ Continue</div>';
        case 'priming': return headline() + '<div class="bb-body"><div class="bb-q">Priming…</div>' + lineBar() + '<div class="bb-muted">' + (s.fill >= 1 ? 'Fluid is dripping from the end of the line.' : 'Watch the fluid move down the line.') + '</div></div><div class="bb-help">Stop priming with OK</div>';
        case 'last': return headline() + '<div class="bb-body"><div class="bb-muted">Last therapy: ' + s.last.rate + ' mL/h</div><div class="bb-q">Use last therapy?</div></div><div class="bb-help">▲ Yes &nbsp; ▼ No</div>';
        case 'msg': return headline() + '<div class="bb-center bb-msg">' + esc(s.msg.text) + '</div><div class="bb-help">Confirm with OK</div>';
        case 'edit': {
          const e = s.edit;
          const label = { rate: 'Rate', vtbi: 'VTBI', time: 'Time' }[e.field], unit = { rate: 'mL/h', vtbi: 'mL', time: 'h:min' }[e.field];
          const digits = e.digits.map((d, i) => (i === e.cursor ? '<b class="bb-cur">' + d + '</b>' : d) + (e.field === 'time' ? (i === 1 ? ':' : '') : (i === 3 ? '.' : '')));
          return headline() + '<div class="bb-body"><div>' + label + (e.back === 'firstVtbi' ? ' (enter VTBI)' : '') + '</div><div class="bb-edit">' + digits.join('') + ' <small>' + unit + '</small></div></div>' +
            '<div class="bb-help">◀▶ digit · ▲▼ value · OK confirm · C clear</div>';
        }
        case 'menu': {
          const items = menuItems();
          const val = (it) => (it === 'Rate' ? show(t.rate) + ' mL/h' : it === 'VTBI' ? show(t.vtbi) + ' mL' : it === 'Time' ? hrsText(t.time) + ' h' : '');
          const start = Math.max(0, Math.min(s.menuIdx - 1, items.length - 4));
          return headline() + '<div class="bb-menu">' + items.slice(start, start + 4).map((it, i) => '<div class="' + (start + i === s.menuIdx ? 'bb-hl' : '') + '"><span>' + it + '</span><span>' + val(it) + '</span></div>').join('') + '</div>' +
            '<div class="bb-help">' + (s.running ? 'Infusing · C run display' : 'Select ▲▼ · open ▶ · start ' + '<span class="bb-k">▶|◼</span>') + '</div>';
        }
        case 'special': return headline() + '<div class="bb-menu">' + SPECIAL.map((it, i) => '<div class="' + (i === s.specIdx ? 'bb-hl' : '') + '"><span>' + it + '</span></div>').join('') + '</div><div class="bb-help">Select ▲▼ · open ▶ · back C</div>';
        case 'pgyAuto': return headline() + '<div class="bb-body"><div class="bb-q">Automatic change PIGY → PRIM?</div></div><div class="bb-help">▲ Automatic &nbsp; ▼ Manual</div>';
        case 'run': {
          const r = s.runCtx === 'PIGY' ? s.pigy : s.prim;
          return '<div class="bb-head"><span>' + s.runCtx + '</span><span class="bb-arrows">▸▸▸</span><span class="bb-batt">▮▮▮</span></div>' +
            '<div class="bb-run"><span class="bb-big">' + show(r.rate) + '</span> <small>mL/h</small></div>' +
            '<div class="bb-help">VTBI ' + show(r.vtbi) + ' mL · ' + hrsText(r.vtbi && r.rate ? r.vtbi / r.rate : NaN) + ' h left · C menu</div>';
        }
      }
      return '';
    }
    const KEYS = [['onoff', 'On/Off', 'bb-onoff'], ['door', 'Door ⏏'], ['bolus', 'Bolus'], ['connect', 'Connect'], ['c', 'C', 'bb-c'], ['ok', 'OK', 'bb-ok'], ['startstop', 'Start / Stop', 'bb-start']];
    function render() {
      host.innerHTML = '<div class="pump bbraun" aria-label="B. Braun Infusomat Space pump">' +
        '<div class="bb-top"><div class="bb-leds"><i class="' + (s.running ? 'on-green' : '') + '"></i></div><div class="bb-brand">Infusomat<sup>®</sup> Space</div></div>' +
        '<div class="bb-main"><div class="bb-screen" role="status" aria-live="polite">' + screenHTML() + '</div>' +
        '<div class="bb-keys">' +
        '<div class="bb-pad"><button type="button" data-k="up" aria-label="Up arrow">▲</button><button type="button" data-k="left" aria-label="Left arrow">◀</button><button type="button" data-k="right" aria-label="Right arrow">▶</button><button type="button" data-k="down" aria-label="Down arrow">▼</button></div>' +
        '<div class="bb-side">' + KEYS.map((x) => '<button type="button" data-k="' + x[0] + '" class="' + (x[2] || '') + '">' + x[1] + '</button>').join('') + '</div>' +
        '</div></div><div class="pump-foot">B. Braun Infusomat® Space · practice simulator</div></div>';
    }
    host.addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (!b || host.dataset.locked) return; key(b.dataset.k); render(); });
    render();
    return {
      touched: () => s.touched,
      lock: () => { host.dataset.locked = '1'; host.querySelectorAll('button').forEach((b) => { b.disabled = true; }); },
      result: () => {
        if (s.timer) stopPriming();
        if (s.pigy && (s.pigy.rate || s.pigy.vtbi)) return { mode: 'secondary', rate: s.pigy.rate, vtbi: s.pigy.vtbi, started: s.running && s.runCtx === 'PIGY', primaryRate: s.prim.rate };
        if (s.primProgrammed || (!ctx.primary && (s.prim.rate || s.running))) return { mode: 'primary', rate: s.prim.rate, vtbi: s.prim.vtbi, started: s.running && s.runCtx === 'PRIM', primaryRate: s.prim.rate };
        return { mode: null, rate: null, vtbi: null, started: false, primaryRate: s.prim.rate };
      }
    };
  }

  /* =====================================================================
   * BD Alaris 8015 PCU with one Alaris Pump (LVP) module, channel A.
   * Layout follows the real unit: 5 soft keys each side of the display (L1–L5, R1–R5), 4 below it (B1–B4),
   * Silence / Options on the left, System On on the right, keypad with ▲ ▼ Enter Cancel Clear.
   * The module has the Alarm / Infuse / Standby lights, rate display, message line, Channel Select, Pause,
   * Channel Off and Restart. START is a soft key under the display.
   * ===================================================================== */
  function mountAlaris(host, ctx) {
    const s = {
      on: !!ctx.primary, screen: ctx.primary ? 'main' : 'off', pidx: 0, profile: 'ADULT',
      prim: ctx.primary ? { rate: ctx.primary.rate, vtbi: ctx.primary.vtbi, running: true } : { rate: null, vtbi: null, running: false },
      sec: null, entry: null, field: 'rate', buf: '', callback: false, msg: null, touched: false, primProgrammed: false
    };
    const PROFILES = ['ADULT', 'ADULT ICU', 'PEDIATRIC'];

    function flash(text, next) { s.msg = { text, next: next || s.screen }; s.screen = 'msg'; }
    function beginEntry(kind, rate, vtbi, fieldName) { s.entry = { kind, rate, vtbi }; s.field = fieldName || 'rate'; s.buf = ''; s.screen = kind === 'sec' ? 'secbasic' : 'basic'; }
    /* entry values including what is still being typed */
    function entryVals() { const e = Object.assign({}, s.entry); if (s.buf !== '') { const v = parseFloat(s.buf); e[s.field] = isFinite(v) ? v : null; } return e; }
    function commitBuf() { if (s.buf !== '') { const v = parseFloat(s.buf); s.entry[s.field] = isFinite(v) ? v : null; s.buf = ''; } }
    function startEntry() {
      commitBuf();
      const e = s.entry;
      if (!e.rate) return flash('Enter a rate before pressing START.', s.screen);
      if (e.rate > 999) return flash('Rate must be 999 mL/h or less.', s.screen);
      if (e.kind === 'sec') {
        if (!e.vtbi) return flash('Enter the secondary VTBI.', s.screen);
        s.sec = { rate: e.rate, vtbi: e.vtbi, running: true };
      } else {
        s.prim = { rate: e.rate, vtbi: e.vtbi, running: true }; s.primProgrammed = true; s.sec = s.sec && s.sec.running ? s.sec : null;
      }
      s.entry = null; s.touched = true; s.screen = 'main';
    }

    /* Soft keys for the current screen: { slot: { t: caption, act } }. Captions show inside the display. */
    function softKeys() {
      const noop = (name) => () => flash(name + ' is not used in this practice.', s.screen);
      switch (s.screen) {
        case 'newpt': return { B1: { t: 'Yes', act: () => { s.screen = 'profile'; } }, B4: { t: 'No', act: () => { s.screen = 'profile'; } } };
        case 'profile': {
          const k = { B4: { t: 'Confirm', act: () => { s.profile = PROFILES[s.pidx]; s.screen = 'main'; } } };
          PROFILES.forEach((p, i) => { k['R' + (i + 1)] = { t: p, act: () => { s.pidx = i; } }; });
          return k;
        }
        case 'main': return { B1: { t: 'VOLUME INFUSED', act: noop('Volume Infused') }, B3: { t: 'AUDIO ADJUST', act: noop('Audio Adjust') } };
        case 'setup': return { R1: { t: 'Guardrails Drugs', act: () => flash('The drug library is not used in this practice. Choose Basic Infusion to program in mL/h.', 'setup') },
          R2: { t: 'Basic Infusion', act: () => beginEntry('prim', null, null) }, B4: { t: 'Cancel', act: () => { s.screen = 'main'; } } };
        case 'basic': case 'secbasic': {
          const k = { L1: { t: 'Rate', act: () => { commitBuf(); s.field = 'rate'; } }, L2: { t: 'VTBI', act: () => { commitBuf(); s.field = 'vtbi'; } },
            B1: { t: 'Cancel', act: () => { s.entry = null; s.buf = ''; s.screen = 'main'; } }, B4: { t: 'START', act: startEntry } };
          if (s.screen === 'secbasic') k.B2 = { t: 'Callback ' + (s.callback ? 'On' : 'Off'), act: () => { s.callback = !s.callback; } };
          return k;
        }
        case 'chan': return { L1: { t: 'Rate', act: () => beginEntry('prim', s.prim.rate, s.prim.vtbi, 'rate') }, L2: { t: 'VTBI', act: () => beginEntry('prim', s.prim.rate, s.prim.vtbi, 'vtbi') },
          B1: { t: 'Channel Options', act: noop('Channel Options') },
          B2: { t: 'SECONDARY', act: () => { if (!s.prim.rate) return flash('Program the primary infusion first.', 'chan'); s.screen = 'secsetup'; } },
          B4: { t: 'Main Display', act: () => { s.screen = 'main'; } } };
        case 'secsetup': return { R1: { t: 'Guardrails Drugs', act: () => flash('The drug library is not used in this practice. Choose Basic Secondary to program in mL/h.', 'secsetup') },
          R2: { t: 'Basic Secondary', act: () => beginEntry('sec', null, null) }, B4: { t: 'Cancel', act: () => { s.screen = 'chan'; } } };
        case 'msg': return { B4: { t: 'OK', act: () => { s.screen = s.msg.next; s.msg = null; } } };
      }
      return {};
    }

    function key(k) {
      if (k === 'on') {
        if (s.on) return flash('The PCU is already on.', s.screen);
        s.on = true; s.screen = 'selftest'; render();
        setTimeout(() => { if (s.screen === 'selftest') { s.screen = 'newpt'; render(); } }, 900);
        return;
      }
      if (!s.on || s.screen === 'selftest') return;
      if (/^[LRB][1-5]$/.test(k)) { const sk = softKeys()[k]; if (sk) sk.act(); return; }
      if (s.screen === 'msg') { if (k === 'enter' || k === 'cancel') { s.screen = s.msg.next; s.msg = null; } return; }
      const entering = s.screen === 'basic' || s.screen === 'secbasic';
      if ((/^\d$/.test(k) || k === '.') && entering) {
        if (k === '.' && s.buf.indexOf('.') >= 0) return;
        if (s.buf.replace('.', '').length >= 5) return;
        s.buf += k; s.touched = true; return;
      }
      switch (k) {
        case 'clear': if (entering) { s.buf = ''; s.entry[s.field] = null; } return;
        case 'enter':
          if (entering) { commitBuf(); s.field = s.field === 'rate' ? 'vtbi' : 'rate'; }
          else if (s.screen === 'profile') { s.profile = PROFILES[s.pidx]; s.screen = 'main'; }
          return;
        case 'cancel':
          if (entering) { s.entry = null; s.buf = ''; s.screen = s.prim.rate ? 'chan' : 'main'; }
          else if (['setup', 'chan', 'secsetup'].indexOf(s.screen) >= 0) s.screen = 'main';
          return;
        case 'up': case 'down':
          if (s.screen === 'profile') s.pidx = (s.pidx + (k === 'up' ? PROFILES.length - 1 : 1)) % PROFILES.length;
          return;
        case 'chsel':
          if (s.screen === 'newpt' || s.screen === 'profile') return flash('Answer New Patient? and confirm a profile first.', s.screen);
          s.screen = s.prim.rate || s.prim.running ? 'chan' : 'setup';
          return;
        case 'pause': if (s.sec && s.sec.running) s.sec.running = false; else s.prim.running = false; return;
        case 'restart': if (s.sec && !s.sec.running && s.sec.rate) s.sec.running = true; else if (s.prim.rate) s.prim.running = true; return;
        case 'choff': return flash('Channel Off is not needed in this practice.', s.screen);
        case 'silence': return flash('No alarm to silence.', s.screen);
        case 'options': return flash('Options is not used in this practice.', s.screen);
      }
    }

    function field(label, v, active, unit) {
      const shown = active && s.buf !== '' ? s.buf + '_' : (v == null ? '___' : MM.fmt(v));
      return '<div class="al-field' + (active ? ' act' : '') + '"><span>' + label + '</span><b>' + esc(shown) + '</b><small>' + unit + '</small></div>';
    }
    function centre() {
      switch (s.screen) {
        case 'selftest': return '<p class="al-big">Self test…</p>';
        case 'newpt': return '<p class="al-big">New Patient?</p><p>Yes clears the previous patient\'s data.</p>';
        case 'profile': return '<div class="al-sub">Select a Profile</div>' + PROFILES.map((p, i) => '<div class="al-item' + (i === s.pidx ? ' sel' : '') + '">' + p + '</div>').join('') + '<p><small>▲▼ or soft key, then Confirm</small></p>';
        case 'main': {
          const running = s.prim.rate || s.prim.running;
          const line = !running ? '<small>Press Channel Select on the pump module</small>'
            : s.sec && s.sec.running ? '<b>SECONDARY</b><br>' + MM.fmt(s.sec.rate) + ' mL/h · VTBI ' + MM.fmt(s.sec.vtbi) + ' mL<br><small>Primary ' + MM.fmt(s.prim.rate) + ' mL/h resumes after' + (s.callback ? ' · callback on' : '') + '</small>'
            : 'Primary<br>' + MM.fmt(s.prim.rate) + ' mL/h · VTBI ' + show(s.prim.vtbi) + ' mL<br><small>' + (s.prim.running ? 'Infusing' : 'Paused') + '</small>';
          return '<div class="al-chan"><span class="al-letter">A</span><div>' + line + '</div></div>';
        }
        case 'setup': return '<div class="al-sub">Channel A · Infusion Setup</div>';
        case 'secsetup': return '<div class="al-sub">Channel A · Secondary Setup</div><p>Primary ' + MM.fmt(s.prim.rate) + ' mL/h</p>';
        case 'chan': return '<div class="al-sub">Channel A</div>' + field('Rate', s.prim.rate, false, 'mL/h') + field('VTBI', s.prim.vtbi, false, 'mL') + '<p><small>' + (s.prim.running ? 'Infusing' : 'Paused') + '</small></p>';
        case 'basic': case 'secbasic': {
          const e = entryVals();
          return '<div class="al-sub">' + (s.screen === 'secbasic' ? 'Basic Secondary' : 'Basic Infusion') + '</div>' + field('Rate', e.rate, s.field === 'rate', 'mL/h') + field('VTBI', e.vtbi, s.field === 'vtbi', 'mL') +
            '<div class="al-field"><span>Duration</span><b>' + (e.rate && e.vtbi ? hrsText(e.vtbi / e.rate) : '--:--') + '</b><small>h:m</small></div><p><small>Keypad · Enter next field · START</small></p>';
        }
        case 'msg': return '<p class="al-big">' + esc(s.msg.text) + '</p>';
      }
      return '';
    }
    const btn = (k, label, cls, aria) => '<button type="button" data-k="' + k + '"' + (cls ? ' class="' + cls + '"' : '') + (aria ? ' aria-label="' + esc(aria) + '"' : '') + '>' + label + '</button>';
    function render() {
      const sk = s.on && s.screen !== 'selftest' ? softKeys() : {};
      const cap = (id) => (sk[id] ? esc(sk[id].t) : '');
      const softCol = (side) => [1, 2, 3, 4, 5].map((i) => btn(side + i, side === 'L' ? '▶' : '◀', 'al-soft', 'Soft key ' + side + i + (sk[side + i] ? ': ' + sk[side + i].t : ''))).join('');
      const caps = (side) => '<div class="al-caps ' + side + '" aria-hidden="true">' + [1, 2, 3, 4, 5].map((i) => '<span>' + cap(side + i) + '</span>').join('') + '</div>';
      const screen = !s.on ? '' :
        '<div class="al-hdr">Hospital Dataset<br>' + esc(s.profile) + '</div>' +
        '<div class="al-mid">' + caps('L') + '<div class="al-centre">' + centre() + '</div>' + caps('R') + '</div>' +
        '<div class="al-ftr"></div><div class="al-bcaps" aria-hidden="true">' + [1, 2, 3, 4].map((i) => '<span>' + cap('B' + i) + '</span>').join('') + '</div>';
      const infusing = (s.sec && s.sec.running) || s.prim.running;
      const rate = s.sec && s.sec.running ? s.sec.rate : s.prim.rate;
      const modMsg = !s.on ? '' : s.sec && s.sec.running ? 'SECONDARY' : s.prim.running ? 'INFUSING' : s.prim.rate ? 'PAUSED' : s.screen === 'basic' || s.screen === 'setup' ? 'PROGRAM' : '';
      host.innerHTML = '<div class="pump alaris" aria-label="BD Alaris PCU with Alaris Pump module">' +
        '<div class="al-pcu"><div class="al-brand"><span class="al-logo" aria-hidden="true">✺</span> BD Alaris™ PCU</div>' +
        '<div class="al-face">' +
        '<div class="al-softs L">' + softCol('L') + '</div>' +
        '<div class="al-screen' + (s.on ? '' : ' off') + '" role="status" aria-live="polite">' + screen + '</div>' +
        '<div class="al-softs R">' + softCol('R') + '</div>' +
        '<div class="al-leftkeys">' + btn('silence', 'Silence', 'al-silence') + btn('options', 'Options', 'al-options') +
        '<div class="al-icons" aria-hidden="true"><span title="Battery">▯</span><span title="AC power">⏻</span><span title="Wireless">((·))</span></div></div>' +
        '<div class="al-softs B">' + [1, 2, 3, 4].map((i) => btn('B' + i, '▲', 'al-soft', 'Soft key B' + i + (sk['B' + i] ? ': ' + sk['B' + i].t : ''))).join('') + '</div>' +
        '<div class="al-sysbox">' + btn('on', '', 'al-sys', 'System On') + '<span>System<br>On</span></div>' +
        '<div class="al-pad">' +
        btn('1', '1') + btn('2', '2') + btn('3', '3') + btn('up', '︿', 'al-nav', 'Up') +
        btn('4', '4') + btn('5', '5') + btn('6', '6') + btn('down', '﹀', 'al-nav', 'Down') +
        btn('7', '7') + btn('8', '8') + btn('9', '9') + btn('enter', 'Enter', 'al-nav') +
        btn('clear', 'Clear', 'al-nav') + btn('0', '0') + btn('.', '.', 'al-dot', 'Decimal point') + btn('cancel', 'Cancel', 'al-nav') +
        '</div></div></div>' +
        '<div class="al-mod"><div class="al-lights"><span class="' + (s.msg && /alarm/i.test(s.msg.text) ? 'lit-r' : '') + '">ALARM</span><span class="' + (infusing ? 'lit-g' : '') + '">INFUSE</span><span class="' + (s.on && !infusing ? 'lit-y' : '') + '">STANDBY</span></div>' +
        '<div class="al-modname">BD Alaris™ Pump</div>' +
        '<div class="al-led"><div class="al-seg">' + (s.on && rate && (infusing || s.prim.rate) ? MM.fmt(rate) : '') + '</div><div class="al-ledlbl">RATE (mL/h)</div><div class="al-msgline">' + modMsg + '</div></div>' +
        '<div class="al-chbox"><div class="al-seg al-ch">A</div>' + btn('chsel', 'Channel<br>Select', 'al-chsel') + '</div>' +
        btn('pause', 'Pause', 'al-modkey') + btn('choff', 'Channel<br>Off', 'al-modkey') + btn('restart', 'Restart', 'al-modkey') +
        '<div class="al-clamp">Close clamp before opening door</div><div class="al-door" aria-hidden="true"></div></div>' +
        '<div class="pump-foot">BD Alaris™ 8015 · practice simulator</div></div>';
    }
    host.addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (!b || host.dataset.locked) return; key(b.dataset.k); render(); });
    render();
    return {
      touched: () => s.touched,
      lock: () => { host.dataset.locked = '1'; host.querySelectorAll('button').forEach((b) => { b.disabled = true; }); },
      result: () => {
        if (s.sec || (s.entry && s.entry.kind === 'sec')) { const x = s.sec || entryVals(); return { mode: 'secondary', rate: x.rate, vtbi: x.vtbi, started: !!(s.sec && s.sec.running), primaryRate: s.prim.rate }; }
        if (s.primProgrammed) return { mode: 'primary', rate: s.prim.rate, vtbi: s.prim.vtbi, started: s.prim.running, primaryRate: s.prim.rate };
        if (s.entry && s.entry.kind === 'prim') { const e = entryVals(); return { mode: 'primary', rate: e.rate, vtbi: e.vtbi, started: false, primaryRate: s.prim.rate }; }
        return { mode: null, rate: null, vtbi: null, started: false, primaryRate: s.prim.rate };
      }
    };
  }

  MM.PUMPS = {
    alaris: { label: 'BD Alaris™ 8015', short: 'Alaris', mount: mountAlaris },
    bbraun: { label: 'B. Braun Infusomat® Space', short: 'Infusomat Space', mount: mountBraun }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
