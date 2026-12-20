/* Sanity-checks every question in the bank. Run: node tests/validate.js */
require('../js/data.js');
const MM = require('../js/engine.js');
let bad = 0;
const fail = (q, m) => { bad++; console.log('FAIL', q.id, m); };
const counts = {};
MM.bank.forEach((q) => {
  counts[q.category] = (counts[q.category] || 0) + 1;
  const a = q.answer, da = a.da;
  const val = MM.daValue(da);
  const expect = q.category === 'po' || q.category === 'poTrap' ? a.qty : a.volume;
  if (Math.abs(val - expect) > 1e-6) fail(q, 'DA value ' + val + ' != ' + expect);
  const cancelled = MM.cancelUnits(da);
  // the one numerator unit left uncancelled must be the result unit
  const left = [['s', da.start.u]].concat(da.factors.map((f, i) => ['n' + i, f.num.u])).filter(([k]) => !cancelled[k]).map(([, u]) => u);
  if (left.length !== 1 || left[0] !== da.result.u) fail(q, 'units do not cancel to ' + da.result.u + ': ' + left);
  if (q.category === 'inj' || q.category === 'insulin' || q.category === 'recon') {
    const s = MM.SYRINGES[a.best];
    if (!MM.onGrid(a.volume, a.best)) fail(q, 'volume not on grid');
    if (a.volume > s.ticks * s.minor + 1e-9) fail(q, 'volume exceeds syringe');
    if (a.tick !== Math.round(a.volume / s.minor)) fail(q, 'tick mismatch');
    // a perfect response must score perfectly
    const needle = s.attached ? null : a.needles[0];
    const g = MM.grade(q, { calc: a.volume, syringe: a.best, needle, tick: a.tick });
    if (!g.correct) fail(q, 'perfect answer graded wrong: ' + JSON.stringify(g.parts.filter((p) => !p.ok)));
    if (q.category === 'insulin' && g.parts.some((p) => p.key === 'calc')) fail(q, 'insulin should not have a volume calculation');
    // the classic errors must be caught
    if (q.category === 'inj') {
      const wrong = MM.grade(q, { calc: q.order.dose.v, syringe: 'ins30', needle: null, tick: 1 });
      if (wrong.correct || wrong.parts[1].ok) fail(q, 'insulin syringe accepted');
    }
  } else {
    const g = MM.grade(q, { calc: a.qty, decision: a.feasible ? 'give' : 'hold' });
    if (!g.correct) fail(q, 'perfect oral answer graded wrong');
  }
});
MM.bank.forEach((q) => { const a = q.answer; if (a.volume === 5 && !a.accepted.includes('luer10')) fail(q, '5 mL should allow a 10 mL syringe'); if (a.volume === 3 && !a.accepted.includes('luer5')) fail(q, '3 mL should allow a 5 mL syringe'); });
/* prefilled devices: give from the device; transferring to a syringe or wasting too much is wrong */
const prefilled = MM.bank.filter((q) => q.product && q.product.device);
if (prefilled.length < 4) { console.error('expected prefilled questions'); process.exitCode = 1; }
prefilled.forEach((q) => {
  const a = q.answer, d = MM.SYRINGES[q.product.device];
  if (a.volume > d.fill + 1e-9) fail(q, 'dose exceeds prefilled fill');
  if (MM.grade(q, { calc: a.volume, syringe: 'luer5', needle: null, tick: Math.round(a.volume / 0.2) }).correct) fail(q, 'transfer to a Luer syringe accepted');
  if (a.tick > 0 && MM.grade(q, { calc: a.volume, syringe: d.id, needle: null, tick: a.tick - 1 }).correct) fail(q, 'over-wasting accepted');
});
MM.bank.filter((q) => q.category === 'recon').forEach((q) => {
  const p = q.answer.prep, rc = q.product.recon;
  const g = MM.gradeRecon1(q, { calc: rc.dil, syringe: p.best, needle: p.needle, tick: Math.round(rc.dil / MM.SYRINGES[p.best].minor) });
  if (!g.correct) fail(q, 'perfect part-1 answer graded wrong: ' + JSON.stringify(g.parts.filter((x) => !x.ok)));
  const wrong = MM.gradeRecon1(q, { calc: rc.dil, syringe: p.best, needle: '21g1' });
  if (wrong.correct) fail(q, 'sharp needle accepted for diluent withdrawal');
});
/* ---- IV infusions (js/iv.js adds them to the bank) ---- */
const before = MM.bank.length;
require('../js/iv.js');
const iv = MM.bank.slice(before);
const unitsLeft = (da) => {
  const c = MM.cancelUnits(da);
  const nums = [['s', da.start.u]].concat(da.factors.map((f, i) => ['n' + i, f.num.u])).filter(([k]) => !c[k]).map(([, u]) => u);
  const dens = (da.start.den ? [['sd', da.start.den.u]] : []).concat(da.factors.map((f, i) => ['d' + i, f.den.u])).filter(([k]) => !c[k]).map(([, u]) => u);
  return nums.join('·') + '/' + dens.join('·');
};
iv.forEach((q) => {
  counts[q.category] = (counts[q.category] || 0) + 1;
  const a = q.answer;
  if (Math.abs(MM.daValue(a.da) - a.exact) > 1e-6) fail(q, 'IV DA value ' + MM.daValue(a.da) + ' != ' + a.exact);
  if (unitsLeft(a.da) !== a.calcUnit) fail(q, 'IV units cancel to ' + unitsLeft(a.da) + ' not ' + a.calcUnit);
  if (q.category === 'ivPump') {
    const perfect = { set: a.set, calc: a.rate, pump: { mode: a.set, rate: a.rate, vtbi: a.vtbi, started: true, primaryRate: q.product.primary ? q.product.primary.rate : a.rate } };
    const g = MM.grade(q, perfect);
    if (!g.correct) fail(q, 'perfect IV answer graded wrong: ' + JSON.stringify(g.parts.filter((p) => !p.ok)));
    if (a.rate >= 100 && Math.abs(a.rate - Math.round(a.rate)) > 1e-9) fail(q, 'rate >= 100 should be whole');
    if (MM.grade(q, Object.assign({}, perfect, { set: a.set === 'primary' ? 'secondary' : 'primary' })).correct) fail(q, 'wrong set accepted');
    if (MM.grade(q, Object.assign({}, perfect, { pump: Object.assign({}, perfect.pump, { started: false }) })).correct) fail(q, 'unstarted pump accepted');
    if (a.set === 'secondary') {
      const reprog = MM.grade(q, Object.assign({}, perfect, { pump: { mode: 'primary', rate: a.rate, vtbi: a.vtbi, started: true, primaryRate: a.rate } }));
      if (reprog.correct) fail(q, 'reprogramming the primary accepted for a piggyback');
    }
  } else {
    const g = MM.grade(q, { set: a.set, calc: a.gtt });
    if (!g.correct) fail(q, 'perfect gravity answer graded wrong');
    if (a.dropFactor !== q.product.sets[a.set]) fail(q, 'drop factor does not match the correct set');
  }
});
console.log('Bank size:', MM.bank.length, counts);
const ids = new Set(MM.bank.map((q) => q.id));
if (ids.size !== MM.bank.length) { bad++; console.log('FAIL duplicate ids'); }
['mixed', 'syringe', 'insulin', 'recon', 'po', 'iv'].forEach((m) => { const d = MM.makeDeck(m, 20); if (d.length !== 20) { bad++; console.log('FAIL deck', m); } });
console.log(bad ? bad + ' problem(s)' : 'All checks passed');
process.exit(bad ? 1 : 0);
