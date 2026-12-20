/* IV rendering: bag labels and infusion-set packages. */
(function (g) {
  'use strict';
  const MM = (g.MM = g.MM || {});
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /* premix concentration per mL, in the unit the dose is ordered in (e.g. 16 mcg/mL, 100 units/mL, 1 unit/mL) */
  function concText(d, vol) {
    const u = d.concUnit || d.unit, v = MM.round(d.amt / vol * MM.kOf(d.unit, u), 3);
    return MM.fmt(v) + ' ' + (v === 1 && u === 'units' ? 'unit' : u) + '/mL';
  }
  const title = (s) => s.replace(/(^|[\s(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

  /* Bag graduations every 100 mL (every 50 for small bags), printed upside down on real bags; kept upright here. */
  function bagHTML(p, small) {
    const d = p.drug;
    let main, sub = '';
    if (!d) { main = title(p.title) + ' Injection, USP'; }
    else {
      main = title(p.title) + (p.premix ? ' in ' + title(d.base) : '');
      sub = MM.fmt(d.amt) + ' ' + d.unit + ' in ' + MM.fmt(p.vol) + ' mL' + (p.premix ? ' (' + concText(d, p.vol) + ')' : '') + (!p.premix && d.base ? ' ' + d.base : '');
    }
    const marks = [];
    const step = p.vol >= 500 ? 100 : p.vol >= 200 ? 50 : 25;
    for (let v = step; v < p.vol; v += step) marks.push('<span style="top:' + (8 + (v / p.vol) * 80) + '%">' + v + '</span>');
    return '<div class="ivbag' + (small ? ' small' : '') + (d ? ' med' : '') + '" role="img" aria-label="IV bag: ' + esc(main + (sub ? ', ' + sub : ', ' + p.vol + ' mL')) + '">' +
      '<div class="ivbag-hang"></div><div class="ivbag-body"><div class="ivbag-marks" aria-hidden="true">' + marks.join('') + '</div>' +
      '<div class="ivbag-label">' + (d ? '<div class="ivl-band">' + esc(title(p.title)) + '</div>' : '') +
      '<div class="ivl-main">' + esc(d ? (p.premix ? 'in ' + title(d.base) : sub) : main) + '</div>' +
      (d && p.premix ? '<div class="ivl-strength">' + esc(sub) + '</div>' : '') +
      '<div class="ivl-vol">' + MM.fmt(p.vol) + ' mL</div>' +
      '<div class="vl-tiny">Practice label · not for patient use</div></div></div>' +
      '<div class="ivbag-ports" aria-hidden="true"><i></i><i></i></div></div>';
  }

  MM.ivProductCard = function (q) {
    const p = q.product;
    let html = '<section class="card product" aria-label="Medication on hand"><h2>' + (p.drug && !p.premix ? 'IV piggyback on hand' : 'IV bag on hand') + '</h2>' +
      '<div class="bag-wrap">' + bagHTML(p) + '</div>';
    if (p.primary) {
      html += '<div class="running"><div class="bag-wrap">' + bagHTML({ title: p.primary.name, vol: p.primary.vol }, true) + '</div>' +
        '<p><strong>Already infusing on the pump (primary):</strong> ' + esc(p.primary.name) + ' ' + p.primary.vol + ' mL at <strong>' + p.primary.rate + ' mL/hr</strong>.</p></div>';
    }
    if (q.category === 'ivGravity') html += '<p class="muted small">No infusion pump is available. Two administration sets are on hand: check the drop factor on the package of the one you choose.</p>';
    return html + '</section>';
  };

  /* Drawing of the tubing inside its package. Primary: long line, roller clamp, Y-sites. Secondary: short line, clamp, hanger. */
  function setSVG(kind) {
    const prim = kind === 'primary';
    const len = prim ? 220 : 110;
    let s = '<svg viewBox="0 0 280 90" class="set-svg" aria-hidden="true">' +
      '<path d="M14 45 L28 45" stroke="#6b7280" stroke-width="3"/>' +          // spike
      '<path d="M6 45 L14 41 L14 49 Z" fill="#9ca3af"/>' +
      '<rect x="28" y="33" width="26" height="24" rx="5" fill="#e8f3f6" stroke="#4b5563" stroke-width="1.5"/>' + // drip chamber
      '<circle cx="38" cy="45" r="2.5" fill="#60a5fa"/>' +
      '<path d="M54 45 C 90 45, 90 20, 120 20 S ' + (len - 20) + ' 70, ' + (54 + len) + ' 62" fill="none" stroke="#94a3b8" stroke-width="3"/>' +
      '<rect x="74" y="34" width="20" height="14" rx="3" fill="#0f6e7a"/><circle cx="84" cy="41" r="4" fill="#cde8eb"/>'; // roller clamp
    if (prim) s += '<circle cx="150" cy="38" r="5" fill="#fff" stroke="#4b5563" stroke-width="1.5"/><circle cx="235" cy="66" r="5" fill="#fff" stroke="#4b5563" stroke-width="1.5"/>';
    s += '<rect x="' + (50 + len) + '" y="56" width="16" height="12" rx="3" fill="#cbd5e1" stroke="#4b5563" stroke-width="1.2"/>';
    if (!prim) s += '<path d="M200 20 v24 a8 8 0 0 0 16 0 v-6" fill="none" stroke="#9ca3af" stroke-width="3"/>'; // extension hanger
    return s + '</svg>';
  }

  /* Picker cards. For gravity questions the package shows its drop factor. */
  MM.ivSetPickerHTML = function (q) {
    const sets = q.product.sets;
    const pkg = (kind) => {
      const prim = kind === 'primary';
      const df = sets ? sets[kind] : null;
      const sub = prim ? (q.category === 'ivPump' ? 'Pump administration set' : 'Administration set') + ' · roller clamp · 2 Y-sites' : 'Short set with hanger for IVPB · connects to upper Y-site';
      return '<label class="choice set-card"><input type="radio" name="ivset" value="' + kind + '"><span>' +
        '<span class="set-pkg">' + setSVG(kind) + '<span class="set-text"><b>' + esc(MM.IV_SET_NAMES[kind]) + '</b><small>' + esc(sub) + '</small>' +
        (df ? '<span class="df">' + df + ' gtt/mL' + (df === 60 ? ' (microdrip)' : ' (macrodrip)') + '</span>' : '') + '</span></span></span></label>';
    };
    return '<div class="choices set-picker" role="radiogroup" aria-label="Infusion sets">' + pkg('primary') + pkg('secondary') + '</div>';
  };

  const baseProduct = MM.productCard;
  MM.productCard = (q) => (MM.isIV && MM.isIV(q) ? MM.ivProductCard(q) : baseProduct(q));
})(typeof globalThis !== 'undefined' ? globalThis : this);
