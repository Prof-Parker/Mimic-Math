# Mimic Math

Front-end-only practice tool for first-semester nursing students: read the order, check the vial or bottle, calculate, **choose the syringe and needle, and draw up the dose** on a virtual syringe. Wrong answers show the correct setup and the dimensional analysis. Nothing is stored or sent anywhere.

- ~312 generated questions: injectables (IV/IM/SQ), two-part reconstitution of powder vials (ceftriaxone, ampicillin, pantoprazole: withdraw the diluent with a blunt fill needle, then draw up the ordered dose), U-100 insulin (30/50/100 unit syringes), and oral meds (scored, enteric-coated, extended-release, capsules, "hold and clarify" cases).
- 125 IV infusion questions: continuous fluids, IV piggybacks (antibiotics, electrolytes) and dose-based drips (heparin, insulin, norepinephrine, nitroglycerin, diltiazem). Students choose a **primary or secondary infusion set**, calculate **mL/hr** (pump) or **gtt/min** (gravity, using the drop factor on the package they picked), then **program a mock pump**: BD Alaris 8015 or B. Braun Infusomat Space, chosen on the start screen and switchable per question. Piggyback questions start with a primary already running and check that it is left at its rate.
- No build step. Open `index.html` or serve the folder.

## Deploy on GitHub Pages
Repo **Settings → Pages → Source: GitHub Actions**, then push to `main`. The workflow validates the bank and publishes `index.html`, `css/`, `js/`.

## Branding
The header uses the Mimic Health lockup from the `scsimhardware` repository (`src/shared/brand.ts` and `brand.css`, guide in `docs/branding.md`): forest-green bar `#16302B`, chameleon mark, "mimic" wordmark and a teal letter-spaced product title (MATH). Text is set in Nunito from Google Fonts.

## Adding drugs
Edit `js/data.js` (`INJECTABLES`, `INSULINS`, `RECONS`, `ORALS`) or `js/iv.js` (`IV_FLUIDS`, `IV_PIGGYBACKS`, `IV_DRIPS`, `DROP_FACTORS`). Doses that can't be measured on a real syringe are filtered out automatically. Then run `node tests/validate.js`. `node scripts/export-bank.js > bank.csv` lists every question.

## Rules encoded (js/engine.js)
Smallest Luer-Lock syringe that holds the volume (1/3/5/10 mL; exactly 3 mL also allows 5 mL, exactly 5 mL also allows 10 mL); insulin syringes for U-100 insulin only; SQ ≤1 mL: 1 mL Luer-Lock or TB with 25 G × ⅝"; IM: 21 G × 1"/1½" or 25 G × 1"; IV push: Luer-Lock, no needle. 18 G × 1½" is a distractor (draw-up needle). Review these against your program's policy.

Prefilled devices (`device` on a concentration, devices in `MM.SYRINGES` with `prefilled: true`): labetalol 20 mg/4 mL Carpuject™ cartridge and hydromorphone 0.5 mg/0.5 mL prefilled syringe. Students choose to give from the device, which starts full, and push the plunger in to **waste down to the dose**; the plunger cannot be pulled back. Transferring to another syringe or wasting too much is marked wrong, and controlled substances remind students to waste with a witness. Doses that need more than one vial are kept on purpose.

## Pump simulators (js/pumps.js)
- **B. Braun Infusomat Space**: follows the Instructions for Use for software 686G: On/Off and self-test, line confirmation, prime, "Use last therapy?", Main Menu (Rate / VTBI / Time, two of three calculate the third), arrow-key digit entry (◀▶ digit, ▲▼ value, OK, C), and Special Functions → Piggyback (pump must be stopped, primary rate and VTBI set, automatic or manual change back, PRIM/PIGY headline).
- **BD Alaris 8015**: laid out from a photo of a real PCU and Alaris Pump module: 5 soft keys on each side of the display and 4 below it, Silence, Options, System On, a keypad with ▲ ▼ Enter Clear Cancel, and a module with Alarm/Infuse/Standby lights, rate display, Channel Select, Pause, Channel Off and Restart. Flow: System On → New Patient? → profile → Channel Select → Basic Infusion (Rate, Enter, VTBI, START soft key); piggyback via the SECONDARY soft key → Basic Secondary. The BD manual download was blocked, so screen wording comes from general knowledge; check it against your units.
- Both programme a basic infusion in mL/hr; the drug library options show a note that they are not used in this practice.
