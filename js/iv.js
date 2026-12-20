/* IV infusions: mL/hr pump rates, gtt/min gravity rates, primary vs secondary set selection.
 * Loaded after engine.js; adds its questions to MM.bank. No DOM access. */
(function (g) {
  'use strict';
  const MM = (g.MM = g.MM || {});
  const { round, fmt, kOf } = MM;
  const isInt = (n) => Math.abs(n - Math.round(n)) < 1e-6;

  /* ---------------- Data ----------------
   * fluids: continuous primary infusions given as a volume over hours.
   * ivpb: intermittent secondary (piggyback) infusions: drug in a small bag over minutes/hours.
   * drips: continuous dose-based infusions (always on a pump, primary channel). */
  MM.IV_FLUIDS = [
    { id: 'ns', name: '0.9% sodium chloride', short: '0.9% NaCl', aka: 'normal saline', bags: [1000, 500], hours: [4, 5, 6, 8, 10, 12], indic: 'dehydration' },
    { id: 'lr', name: 'Lactated Ringer\'s', short: 'LR', bags: [1000], hours: [4, 5, 8, 10, 12], indic: 'fluid replacement' },
    { id: 'd5w', name: '5% dextrose in water', short: 'D5W', bags: [1000, 500, 250], hours: [4, 5, 8, 10], indic: 'maintenance fluids' },
    { id: 'd5hns', name: '5% dextrose and 0.45% sodium chloride with 20 mEq KCl', short: 'D5 ½NS + 20 mEq KCl', bags: [1000], hours: [8, 10, 12], indic: 'maintenance fluids' }
  ];
  /* mins: infusion time; base: diluent printed on the bag */
  MM.IV_PIGGYBACKS = [
    { id: 'cefazolin', drug: 'Cefazolin', amt: 1, unit: 'g', vol: 50, base: '5% dextrose', mins: 30, freq: 'q8h', indic: 'cellulitis' },
    { id: 'cefazolin2', drug: 'Cefazolin', amt: 2, unit: 'g', vol: 100, base: '5% dextrose', mins: 30, freq: 'q8h', indic: 'surgical prophylaxis' },
    { id: 'ceftriaxone', drug: 'Ceftriaxone', amt: 1, unit: 'g', vol: 50, base: '5% dextrose', mins: 30, freq: 'daily', indic: 'pneumonia' },
    { id: 'piptazo', drug: 'Piperacillin-tazobactam', amt: 3.375, unit: 'g', vol: 50, base: '0.9% sodium chloride', mins: 240, freq: 'q8h (extended infusion)', indic: 'intra-abdominal infection' },
    { id: 'vanco', drug: 'Vancomycin', amt: 1, unit: 'g', vol: 250, base: '0.9% sodium chloride', mins: 120, freq: 'q12h', indic: 'MRSA infection' },
    { id: 'vanco15', drug: 'Vancomycin', amt: 1.5, unit: 'g', vol: 300, base: '0.9% sodium chloride', mins: 120, freq: 'q12h', indic: 'MRSA infection' },
    { id: 'levo', drug: 'Levofloxacin', amt: 750, unit: 'mg', vol: 150, base: '5% dextrose', mins: 90, freq: 'daily', indic: 'pneumonia' },
    { id: 'metro', drug: 'Metronidazole', amt: 500, unit: 'mg', vol: 100, base: '0.9% sodium chloride', mins: 60, freq: 'q8h', indic: 'C. difficile infection' },
    { id: 'kcl10', drug: 'Potassium chloride', amt: 10, unit: 'mEq', vol: 100, base: 'sterile water', mins: 60, freq: 'q1h × 2 doses', indic: 'hypokalemia (K⁺ 3.1)' },
    { id: 'kcl20', drug: 'Potassium chloride', amt: 20, unit: 'mEq', vol: 100, base: 'sterile water', mins: 120, freq: 'once', indic: 'hypokalemia (K⁺ 3.2)' },
    { id: 'mag2', drug: 'Magnesium sulfate', amt: 2, unit: 'g', vol: 50, base: 'sterile water', mins: 120, freq: 'once', indic: 'hypomagnesemia' },
    { id: 'mag1', drug: 'Magnesium sulfate', amt: 1, unit: 'g', vol: 100, base: '5% dextrose', mins: 60, freq: 'once', indic: 'hypomagnesemia' },
    { id: 'apap', drug: 'Acetaminophen', amt: 1000, unit: 'mg', vol: 100, base: '', mins: 15, freq: 'q6h PRN', indic: 'fever > 38.5 °C', noGravity: true },
    { id: 'panto', drug: 'Pantoprazole', amt: 40, unit: 'mg', vol: 100, base: '0.9% sodium chloride', mins: 15, freq: 'daily', indic: 'GI bleed prophylaxis', noGravity: true }
  ];
  /* rates: ordered doses per `per` (hr or min). bag: drug amount in volume (mL). */
  MM.IV_DRIPS = [
    { id: 'heparin', drug: 'Heparin sodium', bags: [{ amt: 25000, unit: 'units', vol: 250, base: '0.45% sodium chloride' }, { amt: 25000, unit: 'units', vol: 500, base: '5% dextrose' }],
      per: 'hr', doseUnit: 'units', doses: [800, 1000, 1100, 1200, 1300, 1500, 1800], indic: 'DVT (per heparin protocol)' },
    { id: 'insulin', drug: 'Insulin regular (human)', bags: [{ amt: 100, unit: 'units', vol: 100, base: '0.9% sodium chloride' }],
      per: 'hr', doseUnit: 'units', doses: [2, 3, 4, 5, 6, 8, 10, 12], indic: 'DKA (per insulin infusion protocol)' },
    { id: 'norepi', drug: 'Norepinephrine', bags: [{ amt: 4, unit: 'mg', vol: 250, base: '5% dextrose' }, { amt: 8, unit: 'mg', vol: 250, base: '5% dextrose' }],
      per: 'min', doseUnit: 'mcg', doses: [2, 4, 5, 6, 8, 10, 12], indic: 'MAP < 65 mmHg (titrate per protocol)' },
    { id: 'ntg', drug: 'Nitroglycerin', bags: [{ amt: 50, unit: 'mg', vol: 250, base: '5% dextrose' }],
      per: 'min', doseUnit: 'mcg', doses: [5, 10, 15, 20, 30, 40], indic: 'chest pain (titrate per protocol)' },
    { id: 'diltiazem', drug: 'Diltiazem', bags: [{ amt: 125, unit: 'mg', vol: 125, base: '5% dextrose' }],
      per: 'hr', doseUnit: 'mg', doses: [5, 10, 15], indic: 'atrial fibrillation with RVR' }
  ];
  /* Drop factors printed on gravity tubing packages. */
  MM.DROP_FACTORS = { primary: [10, 15, 20, 60], secondary: [10, 15, 20] };
  /* A running primary line behind every piggyback-on-a-pump question */
  const PRIMARY_RUNNING = [
    { name: '0.9% sodium chloride', short: '0.9% NaCl', vol: 1000, rate: 75 },
    { name: 'Lactated Ringer\'s', short: 'LR', vol: 1000, rate: 100 },
    { name: '5% dextrose and 0.45% sodium chloride', short: 'D5 ½NS', vol: 1000, rate: 80 }
  ];

  /* ---------------- Builders ---------------- */
  const timeText = (mins) => (mins % 60 === 0 ? (mins / 60) + ' hr' : mins > 60 ? Math.floor(mins / 60) + ' hr ' + (mins % 60) + ' min' : mins + ' min');
  /* Pumps are programmed to the tenth of a mL/hr; rates of 100 mL/hr or more are kept to whole numbers. */
  const pumpRate = (exact) => round(exact, 1);
  const rateOk = (exact) => exact > 0 && exact <= 999 && (exact < 100 ? true : isInt(exact));

  /* time part of a dimensional-analysis start term: volume over time, with minutes converted to hours if needed */
  function volOverTime(vol, mins, want) {
    const inHr = mins % 60 === 0;
    const start = { v: vol, u: 'mL', den: inHr ? { v: mins / 60, u: 'hr' } : { v: mins, u: 'min' } };
    const factors = [];
    if (want === 'hr' && !inHr) factors.push({ num: { v: 60, u: 'min' }, den: { v: 1, u: 'hr' } });
    if (want === 'min' && inHr) factors.push({ num: { v: 1, u: 'hr' }, den: { v: 60, u: 'min' } });
    return { start, factors };
  }

  function buildFluidPump(f, vol, hrs, n) {
    const exact = vol / hrs;
    if (!rateOk(exact)) return null;
    const rate = pumpRate(exact);
    const d = volOverTime(vol, hrs * 60, 'hr');
    return {
      id: 'ivp|' + f.id + '|' + vol + '|' + hrs, category: 'ivPump', drug: f.name, infusion: 'continuous',
      order: { drug: f.name, dose: { v: vol, u: 'mL' }, route: 'IV', freq: 'continuous', rows: [
        ['Solution', f.name + (f.aka ? ' (' + f.aka + ')' : ''), true], ['Volume', vol + ' mL', true], ['Route', 'IV continuous infusion via pump'], ['Infuse over', hrs + ' hr', true], ['Indication', f.indic]] },
      product: { kind: 'bag', title: f.name, short: f.short, vol, drug: null },
      answer: { set: 'primary', rate, exact, vtbi: vol, calcUnit: 'mL/hr', da: { start: d.start, factors: d.factors, result: { v: rate, u: 'mL/hr' } } }
    };
  }

  function buildPiggybackPump(p, n) {
    const exact = (p.vol / p.mins) * 60;
    if (!rateOk(exact)) return null;
    const rate = pumpRate(exact);
    const d = volOverTime(p.vol, p.mins, 'hr');
    const primary = PRIMARY_RUNNING[n % PRIMARY_RUNNING.length];
    return {
      id: 'ivp|' + p.id, category: 'ivPump', drug: p.drug, infusion: 'intermittent',
      order: { drug: p.drug, dose: { v: p.amt, u: p.unit }, route: 'IV', freq: p.freq, rows: [
        ['Medication', p.drug, true], ['Dose', fmt(p.amt) + ' ' + p.unit + ' in ' + p.vol + ' mL', true], ['Route', 'IV piggyback (IVPB) via pump'], ['Frequency', p.freq], ['Infuse over', timeText(p.mins), true], ['Indication', p.indic]] },
      product: { kind: 'bag', title: p.drug, vol: p.vol, drug: { amt: p.amt, unit: p.unit, base: p.base }, primary },
      answer: { set: 'secondary', rate, exact, vtbi: p.vol, calcUnit: 'mL/hr', da: { start: d.start, factors: d.factors, result: { v: rate, u: 'mL/hr' } } }
    };
  }

  /* Concentration is shown in the unit the dose is ordered in when the bag is labelled in a larger unit
   * (norepinephrine 4 mg/250 mL reads 16 mcg/mL, the way the drip is titrated), otherwise in the bag's unit. */
  function concUnitFor(t, bag) { return t.doseUnit !== bag.unit && kOf(bag.unit, t.doseUnit) > 1 ? t.doseUnit : bag.unit; }
  MM.ivConcUnit = concUnitFor;
  function buildDrip(t, bag, dose, n) {
    const doseInBag = dose * kOf(t.doseUnit, bag.unit);
    const perHr = t.per === 'min' ? 60 : 1;
    const exact = (doseInBag * perHr / bag.amt) * bag.vol;
    if (!rateOk(exact) || exact < 1) return null;
    /* keep to rates that come out to the tenth exactly or need one sensible rounding */
    const rate = pumpRate(exact);
    const factors = [];
    if (t.per === 'min') factors.push({ num: { v: 60, u: 'min' }, den: { v: 1, u: 'hr' } });
    if (t.doseUnit !== bag.unit) factors.push(MM.convFactor(t.doseUnit, bag.unit));
    factors.push({ num: { v: bag.vol, u: 'mL' }, den: { v: bag.amt, u: bag.unit } });
    const doseText = fmt(dose) + ' ' + t.doseUnit + '/' + t.per;
    return {
      id: 'ivd|' + t.id + '|' + bag.amt + '/' + bag.vol + '|' + dose, category: 'ivPump', drug: t.drug, infusion: 'continuous',
      order: { drug: t.drug, dose: { v: dose, u: t.doseUnit + '/' + t.per }, route: 'IV', freq: 'continuous', rows: [
        ['Medication', t.drug, true], ['Dose', doseText, true], ['Route', 'IV continuous infusion via pump'], ['Indication', t.indic]] },
      product: { kind: 'bag', title: t.drug, vol: bag.vol, drug: { amt: bag.amt, unit: bag.unit, base: bag.base, concUnit: concUnitFor(t, bag) }, premix: true },
      answer: { set: 'primary', rate, exact, vtbi: bag.vol, calcUnit: 'mL/hr', rounded: !isInt(exact * 10),
        da: { start: { v: dose, u: t.doseUnit, den: { v: 1, u: t.per } }, factors, result: { v: rate, u: 'mL/hr' } } }
    };
  }

  /* Gravity: two tubing packages are on hand; the student picks the right one and uses its drop factor. */
  function setsOnHand(n, correct) {
    const P = MM.DROP_FACTORS.primary, S = MM.DROP_FACTORS.secondary;
    let p = P[n % P.length], s = S[(n * 7 + 1) % S.length];
    if (p === s) s = S[(S.indexOf(s) + 1) % S.length];
    return { primary: p, secondary: s, used: correct === 'primary' ? p : s };
  }
  function gttDA(vol, mins, df) {
    const d = volOverTime(vol, mins, 'min');
    d.factors.push({ num: { v: df, u: 'gtt' }, den: { v: 1, u: 'mL' } });
    const exact = (vol / mins) * df;
    return { exact, da: { start: d.start, factors: d.factors, result: { v: Math.round(exact), u: 'gtt/min' } } };
  }
  function buildFluidGravity(f, vol, hrs, n) {
    const sets = setsOnHand(n, 'primary');
    const { exact, da } = gttDA(vol, hrs * 60, sets.used);
    if (exact < 8 || exact > 200) return null;
    return {
      id: 'ivg|' + f.id + '|' + vol + '|' + hrs + '|' + sets.primary + '/' + sets.secondary, category: 'ivGravity', drug: f.name, infusion: 'continuous',
      order: { drug: f.name, dose: { v: vol, u: 'mL' }, route: 'IV', freq: 'continuous', rows: [
        ['Solution', f.name + (f.aka ? ' (' + f.aka + ')' : ''), true], ['Volume', vol + ' mL', true], ['Route', 'IV continuous infusion by gravity (no pump available)'], ['Infuse over', hrs + ' hr', true], ['Indication', f.indic]] },
      product: { kind: 'bag', title: f.name, short: f.short, vol, drug: null, sets },
      answer: { set: 'primary', gtt: Math.round(exact), exact, mins: hrs * 60, dropFactor: sets.used, calcUnit: 'gtt/min', da }
    };
  }
  function buildPiggybackGravity(p, n) {
    if (p.noGravity) return null;
    const sets = setsOnHand(n + 3, 'secondary');
    const { exact, da } = gttDA(p.vol, p.mins, sets.used);
    if (exact < 8 || exact > 200) return null;
    return {
      id: 'ivg|' + p.id + '|' + sets.primary + '/' + sets.secondary, category: 'ivGravity', drug: p.drug, infusion: 'intermittent',
      order: { drug: p.drug, dose: { v: p.amt, u: p.unit }, route: 'IV', freq: p.freq, rows: [
        ['Medication', p.drug, true], ['Dose', fmt(p.amt) + ' ' + p.unit + ' in ' + p.vol + ' mL', true], ['Route', 'IV piggyback (IVPB) by gravity (no pump available)'], ['Frequency', p.freq], ['Infuse over', timeText(p.mins), true], ['Indication', p.indic]] },
      product: { kind: 'bag', title: p.drug, vol: p.vol, drug: { amt: p.amt, unit: p.unit, base: p.base }, sets },
      answer: { set: 'secondary', gtt: Math.round(exact), exact, mins: p.mins, dropFactor: sets.used, calcUnit: 'gtt/min', da }
    };
  }

  function buildIV() {
    const out = [];
    let n = 0;
    MM.IV_FLUIDS.forEach((f) => f.bags.forEach((v) => f.hours.forEach((h) => {
      const a = buildFluidPump(f, v, h, n), b = buildFluidGravity(f, v, h, n);
      n++; if (a) out.push(a); if (b) out.push(b);
    })));
    MM.IV_PIGGYBACKS.forEach((p, i) => { const a = buildPiggybackPump(p, i), b = buildPiggybackGravity(p, i); if (a) out.push(a); if (b) out.push(b); });
    MM.IV_DRIPS.forEach((t) => { let k = 0; t.bags.forEach((bag) => t.doses.forEach((d) => { const q = buildDrip(t, bag, d, k++); if (q) out.push(q); })); });
    return out;
  }
  MM.bank.push.apply(MM.bank, buildIV());

  MM.MODES.iv = { label: 'IV infusions (pump mL/hr & gravity gtt/min)', weights: { ivPump: 70, ivGravity: 30 } };
  MM.MODES.mixed.weights.ivPump = 12;
  MM.MODES.mixed.weights.ivGravity = 5;

  /* ---------------- Grading ----------------
   * r = { set, calc, pump: { mode: 'primary'|'secondary'|null, rate, vtbi, started } } */
  const SET_NAMES = { primary: 'Primary infusion set', secondary: 'Secondary (piggyback) set' };
  function gradeIV(q, r) {
    const a = q.answer, parts = [];
    const setOk = r.set === a.set;
    parts.push({ key: 'ivSet', label: 'Infusion set', ok: setOk, yours: r.set ? SET_NAMES[r.set] : '—', correct: SET_NAMES[a.set],
      msg: setOk ? '' : a.set === 'primary'
        ? (q.infusion === 'continuous' ? 'A continuous infusion runs on a primary set connected to the patient\'s IV site.' : 'This infusion runs on the primary set.')
        : 'An intermittent medication (IVPB, e.g. an antibiotic or electrolyte replacement) runs on a short secondary set connected to the upper Y-site of the primary line. Hang the secondary bag higher than the primary bag.' });

    if (q.category === 'ivGravity') {
      const calcOk = r.calc != null && Math.abs(r.calc - a.gtt) < 1e-9;
      let msg = '';
      if (!calcOk && r.calc != null) {
        const other = q.product.sets[a.set === 'primary' ? 'secondary' : 'primary'];
        const wrongDf = gttDAexact(q, other);
        if (Math.abs(r.calc - Math.round(wrongDf)) < 1e-9) msg = 'You used the drop factor of the ' + (a.set === 'primary' ? 'secondary' : 'primary') + ' set (' + other + ' gtt/mL). Use the drop factor printed on the set you are hanging: ' + a.dropFactor + ' gtt/mL.';
        else if (Math.abs(r.calc - a.exact) < 1 && !isInt(r.calc)) msg = 'Round to the nearest whole drop: you cannot count part of a drop.';
        else if (Math.abs(r.calc - (a.exact * 60)) < 1 || Math.abs(r.calc - a.exact / 60) < 1) msg = 'Check the time units: drops are counted per minute, so convert hours to minutes (× 60).';
      }
      parts.push({ key: 'ivCalc', label: 'Drip rate', ok: calcOk, msg, yours: r.calc == null ? '—' : fmt(r.calc) + ' gtt/min', correct: a.gtt + ' gtt/min' });
      return { parts, correct: parts.every((p) => p.ok) };
    }

    const calcOk = r.calc != null && Math.abs(r.calc - a.rate) < 1e-6;
    let msg = '';
    if (!calcOk && r.calc != null) {
      if (Math.abs(r.calc - a.exact) < 0.1) msg = 'Round to the nearest tenth of a mL/hr: the pump is programmed to one decimal place.';
      else if (q.order.dose.u === 'mL' && Math.abs(r.calc - q.order.dose.v) < 1e-9) msg = 'That is the bag volume. Divide the volume by the time in hours.';
      else if (Math.abs(r.calc * 60 - a.exact) < 0.1 || Math.abs(r.calc / 60 - a.exact) < 0.1) msg = 'Check the time units: a pump rate is mL per hour, so convert minutes to hours (60 min = 1 hr).';
      else if (/\//.test(q.order.dose.u) && Math.abs(r.calc - q.order.dose.v) < 1e-9) msg = 'That is the dose (' + q.order.dose.u + '), not the rate in mL/hr. Use the bag concentration to convert.';
      else if ([10, 100, 1000].some((k) => Math.abs(r.calc * k - a.exact) < 0.1 || Math.abs(r.calc / k - a.exact) < 0.1)) msg = 'Your answer is off by a power of ten: check the decimal point and any mg ↔ mcg conversion.';
    }
    parts.push({ key: 'ivCalc', label: 'Rate', ok: calcOk, msg, yours: r.calc == null ? '—' : fmt(r.calc) + ' mL/hr', correct: fmt(a.rate) + ' mL/hr' });

    const p = r.pump || {};
    const modeOk = p.mode === a.set;
    parts.push({ key: 'pumpMode', label: 'Pump: infusion type', ok: modeOk, yours: p.mode ? (p.mode === 'secondary' ? 'Secondary' : 'Primary') : '—', correct: a.set === 'secondary' ? 'Secondary' : 'Primary',
      msg: modeOk ? '' : a.set === 'secondary'
        ? 'You reprogrammed the primary infusion. The ' + q.product.primary.short + ' would now run at the piggyback rate. Program the IVPB as a secondary infusion so the pump returns to the primary rate when it finishes.'
        : 'A continuous infusion is programmed as the primary infusion.' });
    /* a rate the pump worked out from VTBI and time (e.g. 83.33) is accepted if it rounds to the answer */
    const rateOk2 = p.rate != null && (Math.abs(p.rate - a.rate) < 1e-6 || Math.abs(p.rate - a.exact) <= 0.05 + 1e-9);
    parts.push({ key: 'pumpRate', label: 'Pump: rate', ok: rateOk2, yours: p.rate == null ? '—' : fmt(p.rate) + ' mL/hr', correct: fmt(a.rate) + ' mL/hr',
      msg: rateOk2 || p.rate == null ? '' : (calcOk ? 'Your calculation was right, but a different rate was programmed. Always double-check the screen against your calculation before pressing start.' : '') });
    const vtbiOk = p.vtbi != null && Math.abs(p.vtbi - a.vtbi) < 1e-6;
    parts.push({ key: 'pumpVtbi', label: 'Pump: VTBI', ok: vtbiOk, yours: p.vtbi == null ? '—' : fmt(p.vtbi) + ' mL', correct: fmt(a.vtbi) + ' mL',
      msg: vtbiOk ? '' : 'The volume to be infused (VTBI) is the volume in the bag: ' + fmt(a.vtbi) + ' mL.' });
    if (a.set === 'secondary' && q.product.primary) {
      const keep = q.product.primary.rate, okP = p.primaryRate != null && Math.abs(p.primaryRate - keep) < 1e-6;
      parts.push({ key: 'pumpPrimary', label: 'Pump: primary left at ' + keep + ' mL/hr', ok: okP, yours: p.primaryRate == null ? '—' : fmt(p.primaryRate) + ' mL/hr', correct: keep + ' mL/hr',
        msg: okP ? '' : 'The primary infusion rate was changed. When the piggyback finishes, the ' + q.product.primary.short + ' would run at the wrong rate.' });
    }
    parts.push({ key: 'pumpStart', label: 'Pump: started', ok: !!p.started, yours: p.started ? 'Started' : 'Not started', correct: 'Started',
      msg: p.started ? '' : 'The infusion was programmed but not started. Confirm the settings, then press the start key.' });
    return { parts, correct: parts.every((x) => x.ok) };
  }
  function gttDAexact(q, df) { return (q.product.vol / q.answer.mins) * df; }

  function ivSenseCheck(q) {
    const a = q.answer;
    if (q.category === 'ivGravity') return 'Gravity drip rates are whole drops per minute, counted in the drip chamber. A larger drop factor (smaller drops) means more drops per minute for the same mL/hr. Use the drop factor printed on the package of the set you hang (here ' + a.dropFactor + ' gtt/mL).';
    if (q.infusion === 'intermittent') return 'This IVPB is ' + fmt(q.product.vol) + ' mL. ' + (a.rate > q.product.vol ? 'It runs for less than an hour, so the hourly rate is more than the bag volume.' : a.rate < q.product.vol ? 'It runs for more than an hour, so the hourly rate is less than the bag volume.' : 'It runs for exactly 1 hour, so the rate equals the bag volume.');
    if (q.product.drug) { const b = q.product.drug; return 'The bag holds ' + fmt(b.amt) + ' ' + b.unit + ' in ' + fmt(q.product.vol) + ' mL, which is ' + fmt(round(b.amt / q.product.vol, 3)) + ' ' + b.unit + ' per mL. The pump is programmed in mL/hr, never in the ordered dose units.'; }
    return fmt(q.product.vol) + ' mL over several hours should give a rate well below ' + fmt(q.product.vol) + ' mL/hr.';
  }

  /* hook into the shared grading / sense-check entry points */
  const baseGrade = MM.grade, baseSense = MM.senseCheck;
  MM.isIV = (q) => q.category === 'ivPump' || q.category === 'ivGravity';
  MM.grade = (q, r) => (MM.isIV(q) ? gradeIV(q, r) : baseGrade(q, r));
  MM.senseCheck = (q) => (MM.isIV(q) ? ivSenseCheck(q) : baseSense(q));
  MM.IV_SET_NAMES = SET_NAMES;
  MM.ivTimeText = timeText;
})(typeof globalThis !== 'undefined' ? globalThis : this);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.MM;
