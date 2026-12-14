# Evaluation results

This file is the committed record of every measured result. Model weights stay
local (see `models/README.md`); the *numbers* belong here so both machines and
the final report share one source of truth.

Record, for each run: date, machine, git commit, dataset/split, and the metric.

Reproduce everything below with:

```bash
python scripts/eval_marida.py --fit --split test --json eval/marida_ablation.json
```

---

## Verification Agent contribution (FR-2.4) — headline ablation

**MARIDA test split, held out. Thresholds fitted on train only.**
Run 2026-08-14, workstation, commit `8559696` + working tree, MARIDA v1.0.0.
359 patches → 6074 detections, 5738 excluded as unlabelled, **336 scored**.

| Configuration | Precision | Recall | F1 |
|---|---|---|---|
| Baseline detector (FDI only) | 0.2381 | 1.0000 | 0.3846 |
| \+ Verification, **unfitted** thresholds | 0.2583 | 0.7750 | 0.3875 |
| \+ Verification, **fitted** thresholds | **0.6230** | 0.9500 | **0.7525** |

**Headline: precision 0.238 → 0.623 (+0.385), F1 0.385 → 0.753 (+0.368), for 5
points of recall.** The false-positive rate falls from 0.762 to 0.377.

Confirmed on a second held-out split (val, 328 patches, 381 scored):

| Configuration | Precision | Recall | F1 |
|---|---|---|---|
| Baseline detector | 0.5354 | 1.0000 | 0.6974 |
| \+ Verification, unfitted | 0.5452 | 0.7990 | 0.6481 |
| \+ Verification, fitted | **0.7672** | 0.8725 | **0.8165** |

Two things this shows beyond the headline:

1. **The unfitted agent was worth roughly nothing** (+0.003 F1 on test) **and was
   actively harmful on val** (0.697 → 0.648). Reporting the agent without
   calibrating it would have understated it to the point of appearing useless.
2. **The splits differ in difficulty** — baseline precision is 0.238 on test and
   0.535 on val. Quote the test number as the headline; it is the harder set.

### Per failure mode — what the agent actually rejects

MARIDA test split, fitted thresholds. This is the part that makes the agent
defensible: it is not a uniform confidence haircut, it rejects specific,
named things.

| MARIDA truth class | Candidates | Rejected | Rate | Checks that fired |
|---|---|---|---|---|
| Clouds | 73 | 67 | 91.8% | bright_swir_target 66, bright_water_surface 1, kelp 1 |
| Turbid Water | 39 | 39 | 100.0% | bright_water_surface 39 |
| Waves | 47 | 40 | 85.1% | bright_swir_target 27, bright_water_surface 20 |
| Ship | 38 | 28 | 73.7% | bright_swir_target 20, bright_water_surface 8 |
| Sparse Sargassum | 24 | 16 | 66.7% | kelp_sargassum 16 |
| Dense Sargassum | 9 | 9 | 100.0% | kelp_sargassum 9 |
| Foam | 4 | 4 | 100.0% | bright_water_surface 4 |
| Wakes | 9 | 4 | 44.4% | bright_water_surface 4 |
| Sediment-Laden Water | 1 | 1 | 100.0% | bright_water_surface 1 |
| **Marine Debris (false rejection)** | **80** | **4** | **5.0%** | bright_swir_target 4 |

With the unfitted thresholds the same table rejected **22.5% of true Marine
Debris** via `cloud_shadow`, and caught no Sargassum, foam, waves or turbid
water at all.

### Detector region recall — the number that is *not* good

`region_recall` = fraction of annotated Marine Debris regions that any detection
lands on. Unaffected by verification; it is purely the detector.

| Split | Regions | Hit | Region recall |
|---|---|---|---|
| test | 236 | 96 | **0.4068** |
| val | — | — | 0.5635 |

**The FDI baseline misses ~59% of annotated debris regions on test.** The
precision/recall table above is conditioned on candidates the detector emitted,
so it cannot show this. Both numbers must be quoted together or the system looks
better than it is.

**This was the CNN variant's job, and it is now done:** FR-1.4 raises region
recall to **0.7034** on the same split — see the CNN section below. Everything
in this section describes the FDI baseline, which remains the fallback wherever
`models/detector_v1.pt` is absent.

---

## Threshold calibration

Every threshold was a literature-informed starting point. Fitted on **train
only**, detector first (maximising the *baseline's own* F1, so the ablation is
not measured against a strawman), then the verification thresholds by
coordinate descent with the detector held fixed.

| Parameter | Was | Fitted | Why it moved |
|---|---|---|---|
| `DEFAULT_FDI_THRESHOLD` | 0.006 | **0.025** | Marine water itself scores FDI ≈ 0.013, so 0.006 fires on open water |
| `shadow_brightness_max` | 0.015 | **0.008** | Sat in the middle of the true-debris brightness distribution (median 0.010) and rejected 78.6% of real debris |
| `glint_swir_min` | 0.05 | **0.02** | Clouds/ships sit at B11 ≈ 0.05; debris at 0.012 |
| `glint_flatness_max` | 0.18 | **0.20** | — |
| `foam_red_min` | 0.12 | **0.045** | Foam's red is only ≈ 0.048, so 0.12 never fired |
| `foam_ndvi_max` | 0.05 | **−0.10** | — |
| `kelp_ndvi_min` | 0.20 | **0.10** | Catches Sparse Sargassum (NDVI ≈ 0.25) as well as Dense |
| `kelp_ndvi_fdi_ratio` | 12.0 | **1.0** | — |

`glint_specular_angle_deg`, `shadow_cloud_fraction_min`, `persistence_tolerance_km`
and `inconclusive_penalty` were unchanged — the first three are not exercisable
on MARIDA (see caveats).

### Caveats — read before quoting any of this

1. ~~The checks fire outside their named failure modes.~~ **FIXED 2026-08-14.**
   Fitting made `foam_whitecap` reject 100% of Turbid Water and `sun_glint`
   reject clouds and ships — correct decisions, inaccurate labels, which FR-2.3
   and PRD §8 both care about. The checks are now named for the *signature* they
   measure (`bright_swir_target`, `bright_water_surface`) and name a specific
   cause only where the evidence supports it: sun glint when the specular angle
   says so, cloud when the cloud fraction does, turbidity when NDVI is below
   −0.30. Verified decision-neutral — every metric and per-class count above is
   byte-identical before and after the rename.
2. **Three of seven fitted values landed on a grid edge** (`glint_swir_min`
   0.02, `foam_ndvi_max` −0.10, `kelp_ndvi_fdi_ratio` 1.0). The true optimum may
   lie outside the search range; widen the grid in `VERIFY_GRID` before treating
   these as final.
3. **Only 3 of the 5 checks are evaluable on MARIDA.** Patches carry no
   acquisition geometry and no repeat passes, so `bright_swir_target` still
   disqualifies on spectral grounds but cannot name sun glint specifically, and
   `multi_temporal` is inconclusive throughout. **FR-2.2 has since been
   measured separately** against real L2A repeat passes — see the
   multi-temporal section below. It contributes nothing at present and is
   blocked on FR-3.1.

   Related bug found and fixed while renaming: `bright_swir_target` used to
   require *specular geometry or no geometry at all* in order to disqualify.
   MARIDA has no geometry, so it rejected 91.8% of clouds here — but on real
   L2A tiles, where geometry is present and usually non-specular, it would have
   silently stopped rejecting clouds and taken the headline result with it.
   Disqualification is now decided on the spectral signature alone; geometry
   only names the cause. Regression test in `tests/test_verification.py`.
4. **Fitted on MARIDA's 12 global regions**, not on the demo region alone. The
   region has since been settled (Gulf of Honduras) and the run AOI overlaps
   MARIDA's 16PCC annotations, so these thresholds were fitted on data that
   includes the demo water — but they are not tuned *to* it. Re-check if the
   AOI moves.
5. Ground truth per candidate is the majority *labelled* class in the same 5×5
   window verification samples. MARIDA is sparsely annotated (class 0 =
   unlabelled = 99.1% of pixels); unlabelled candidates are excluded, never
   assumed negative. On test that excluded 5738 of 6074 detections.

---

## CNN detector variant (FR-1.4) — vs. the FDI baseline

Run 2026-08-25, workstation (RTX 5070), commit `1c9d48a`. Reproduce with:

```bash
python scripts/train_cnn.py
python scripts/eval_marida.py --split test --detector fdi --json eval/detector_fdi_test.json
python scripts/eval_marida.py --split test --detector cnn --json eval/detector_cnn_test.json
```

Both detectors are scored by the **same script, through the same data loading,
the same labelling rule and the same region-recall code**. That is what makes
the comparison a claim rather than an anecdote — the two paths even receive
byte-identical 11-band Tiles, the FDI simply ignoring the seven bands it does
not use.

### Held-out MARIDA test split, 359 patches

| | FDI baseline | **CNN** |
|---|---|---|
| Candidates emitted | 6074 | **795** |
| Scored (carry a label) | 336 | 204 |
| Detector precision | 0.2381 | **0.6716** |
| Detector F1 | 0.3846 | **0.8035** |
| \+ Verification precision | 0.6230 | **0.7514** |
| \+ Verification F1 | 0.7525 | **0.8387** |
| **Region recall** | **0.4068** (96/236) | **0.7034** (166/236) |

**Headline: region recall 0.407 → 0.703 (+0.296).** The detector now finds 166
of 236 annotated debris regions instead of 96, and does it while emitting 7.6×
*fewer* candidates — 795 against 6074.

This is the number FR-1.4 existed to move. Everywhere else in this document
region recall is the figure that had to be quoted alongside the headline
precision gain to keep it honest; it is no longer the embarrassing one.

### Where the improvement actually comes from

The FDI's false positives largely disappear rather than being filtered out
later. Candidates by MARIDA truth class, test split:

| Truth class | FDI candidates | CNN candidates |
|---|---|---|
| Marine Debris | 80 | **137** |
| Clouds | 73 | **1** |
| Waves | 47 | 25 |
| Turbid Water | 39 | **0** |
| Ship | 38 | 13 |
| Sparse + Dense Sargassum | 33 | **0** |
| Foam | 4 | **0** |

**Corrected 2026-09-02.** Three CNN cells previously read 112 / 19 / 12. They
were a mis-transcription of this table, not a bad run. `eval/detector_cnn_test.json`
gives 137 / 25 / 13, and it is the self-consistent artefact: its per-class
candidates sum to exactly 204, which is both its own `n_labelled` and its
`detections_total` (795) minus `detections_unlabelled_excluded` (591). The prose
figures reconciled with nothing. Every other CNN number here — region recall
0.7034, detector precision 0.6716, F1 0.8035, the +0.0799 verification delta —
was already exact. Caught by the PRD §12 write-up cross-checking prose against
the committed JSON, which is the reason that check exists.

Training multi-class rather than debris-vs-rest is what did this. MARIDA
separately labels the exact things the Verification Agent has to rule out, so
the network learns Sargassum, cloud and turbid water as their own classes
instead of inheriting the index's confusion between them.

### The finding that matters for PRD §12

**The CNN substantially subsumes the Verification Agent.** Its measured
contribution collapses when the detector improves:

| Detector | Verification precision gain | Verification F1 gain |
|---|---|---|
| FDI | **+0.3849** | +0.3679 |
| CNN | **+0.0799** | +0.0352 |

That is a real overlap between two agents and must be reported, not hidden. The
PRD §7 design test — removing any one agent should *break* the system — is
weaker for verification once the CNN is the detector: it still adds precision
(+0.080), still rejects 73.7% of waves and still catches 100% of the one cloud
that survives, but it is no longer the difference between usable and unusable
output that it is over the FDI.

The honest framing for the report: verification is load-bearing **for the
spectral baseline**, and becomes a smaller safety net once a learned detector
has already excluded most confusers. Both numbers above should be quoted.

### Model and training

Plain 4-level U-Net, 7.77 M parameters, 11 input bands → 16 classes, written in
PyTorch with no dependency beyond torch (see `requirements-gpu.txt` for why smp
and torchvision were deliberately not installed).

| | |
|---|---|
| Train / val patches | 694 / 328 |
| Epochs | 60 (best at 51), 6.4 min on an RTX 5070 |
| Loss | Cross-entropy, `ignore_index=0`, inverse-sqrt class weights |
| Selection | **val debris F1** — never accuracy, which is meaningless here |
| Best val debris | P 0.8213 R 0.8679 **F1 0.8440**, macro F1 0.7226 |
| Checkpoint | `models/detector_v1.pt`, 31 MB, **not committed** |

### Probability threshold — calibrated on val, never on test

`DEFAULT_PROB_THRESHOLD = 0.40`. Chosen to maximise **region recall**, which is
what FR-1.4 exists to fix. The two objectives genuinely conflict:

| Threshold | Detector precision | Detector F1 | Region recall |
|---|---|---|---|
| 0.20 | 0.7825 | 0.8780 | 0.7038 |
| 0.30 | 0.8219 | 0.9022 | 0.7350 |
| **0.40** | 0.8626 | 0.9262 | **0.7550** |
| 0.50 | 0.8885 | 0.9410 | 0.7127 |
| 0.60 | 0.8915 | 0.9426 | 0.6169 |
| 0.70 | 0.9031 | 0.9491 | 0.4989 |

Precision climbs monotonically with the threshold while region recall peaks at
0.40 and then collapses. **Tuning on precision alone would have produced a
better-looking table and found less debris** — 0.70 reads as the best row and
misses half the regions.

**Artefact-backed since 2026-09-04**, in `eval/cnn_prob_sweep_val.json`. Until
then this table was prose only — no `eval/*.json` held it — which the viva pack
caught while checking every quoted figure against its evidence. All eighteen
cells above reproduce exactly. Re-derive the whole table with:

```bash
python scripts/eval_marida.py --prob-sweep --detector cnn --split val \
    --json eval/cnn_prob_sweep_val.json
```

`--prob-sweep` **refuses `--split test`**. The cut-off was selected on val, and
sweeping an objective over the held-out split is how it stops being held out:
every later test number would then be reported through a threshold chosen on
test. It also warns if the sweep's best region recall is no longer the
configured `DEFAULT_PROB_THRESHOLD`, so the constant and this table cannot
drift apart silently.

### Caveats — read before quoting any of this

1. **204 scored candidates on test.** MARIDA is sparsely annotated, so 591 of
   795 CNN detections land on unlabelled pixels and are excluded rather than
   assumed wrong. The precision figures rest on a small sample; region recall,
   which uses all 236 annotated regions, is the more robust number.
2. **Val is not independent.** Both the training epoch and the probability
   threshold were selected on val, so val figures are optimistic by
   construction. Test was touched once, after both were fixed — quote test.
3. **It still misses 70 of 236 regions (29.7%).** Better, not solved.
4. **Trained on MARIDA's 12 global regions**, not on the Gulf of Honduras
   specifically. The demo AOI overlaps MARIDA's 16PCC annotations, so the demo
   water is represented in training but the model is not tuned to it.
5. **These are within-tile numbers.** 327 of the 359 test patches (91%) sit on
   MGRS tiles that also appear in train, because MARIDA splits by patch rather
   than by tile. The cost of a genuinely unseen region is measured separately —
   see *Geographic generalisation* below: −0.072 debris F1, almost all of it
   recall.
6. **The checkpoint is not committed** (31 MB, MACHINE-WORKFLOW.md sync rule 2).
   A machine without `models/detector_v1.pt` cannot run the CNN path;
   `load_detector` raises and names the command that produces it.

### One bug this work exposed

Loading 11-band Tiles silently broke verification, because
`BandWindow.brightness` and `.flatness` averaged over *whatever bands the dict
happened to hold*. The thresholds were fitted against four. Feeding 11-band
tiles through them dropped held-out precision from 0.623 to 0.447 and cloud
rejection from 91.8% to 69.9% — with no error anywhere. Both statistics are now
pinned to `REQUIRED_BANDS`, and the FDI numbers above reproduce exactly. A
threshold is only meaningful against a fixed basis.


### Geographic generalisation — does it work on a region it has never seen?

Run 2026-09-02, workstation. Reproduce with:

```
python scripts/train_cnn.py --holdout-tile 18QYF --out models/detector_holdout_18QYF.pt
python scripts/train_cnn.py --eval-only --holdout-tile 18QYF \
    --out models/detector_holdout_18QYF.pt --json eval/holdout_18QYF.json
python scripts/train_cnn.py --eval-only --holdout-tile 18QYF \
    --out models/detector_v1.pt --json eval/holdout_18QYF_leaky.json
```

**Why this was needed: MARIDA's published splits are by patch, not by tile.** Six
of the eight MGRS tiles in the test split also appear in train, so **327 of 359
test patches (91%) sit on ground the model trained on**. Every number in the
section above is therefore a *within-tile* result. It is a fair comparison — the
FDI baseline is scored through the identical path — but it says nothing about a
new region, which is the first thing an operator would ask.

So a second detector was trained with **18QYF (Gulf of Gonâve, Haiti) withheld
from both train and val** — val too, because model selection is on val debris F1
and leaving it in would pick the checkpoint that best fits the supposedly unseen
region. 635 train / 305 val patches, otherwise identical recipe, seed and
epoch budget to `detector_v1`.

**The paired comparison, over the identical 84 18QYF patches:**

| Marine Debris, 84 patches / 1112 labelled px | Precision | Recall | F1 |
|---|---|---|---|
| `detector_v1` — **trained on** 18QYF | 0.9355 | 0.9254 | 0.9304 |
| holdout model — **images withheld** from train/val | 0.9085 | 0.8129 | 0.8581 |
| **observed difference (confounded)** | **−0.0270** | **−0.1125** | **−0.0723** |

The image-holdout model scores 0.0723 lower F1 on the same labelled patches,
mostly through recall. This is a limited transfer comparison, not an isolated
causal effect of geography or evidence that individual detections are trustworthy.
Both historical arms used the original training split's aggregate class weights
and band-normalization statistics, including images subsequently withheld.
The stricter September 22 protocol recomputes both from retained training data.

#### One number in this experiment must not be quoted

`--eval-only --holdout-tile` also prints the holdout model's score on the rest
of the test split (debris F1 0.6637). **Subtracting that from the 18QYF score is
not a generalisation gap and the script now says so on its face**, because the
two arms differ in task difficulty far more than in geography:

| | debris px / patch |
|---|---|
| 18QYF | 13.24 |
| test minus 18QYF | 0.98 |

18QYF is MARIDA's densest debris region by an order of magnitude, so a model
scores *higher* there whether or not it trained on it. The naive subtraction
gives −0.194 — the wrong sign and a meaningless magnitude. The paired table above controls evaluation-patch difficulty, but training size
and aggregate preprocessing remain confounds. It does not isolate geography.

#### Caveats

1. **One region, one seed, no repeats.** 18QYF was chosen because it is the
   documented secondary/stretch region and MARIDA's densest debris; it is not a
   random draw, and −0.072 F1 is a single measurement, not a confidence interval.
2. **The holdout model trained on 8.5% less data** (635 vs 694 patches). Part of
   the −0.072 is less training data rather than the region being unseen, so the
   figure cannot establish the true generalisation cost or a statistical bound.
3. **Haiti is the same current system and water type as the demo region.** This
   measures generalisation to an unseen *tile* in the western Caribbean, not to
   a different ocean. Southeast Asian tiles would be the harder test.
4. **It does not license the Gulf of Gonâve stretch goal on its own** — it says
   detection would likely transfer, nothing about drift, attribution or the
   region's own extracts.
5. `models/detector_holdout_18QYF.pt` is **not committed** (31 MB, sync rule 2).
   It is an experiment artefact; `detector_v1.pt` remains the pipeline's
   detector, unchanged by this work.

---

## Multi-temporal consistency (FR-2.2) — measured, and it does not yet earn its place

Run 2026-08-15, workstation. Every arm re-run to its own artefact 2026-09-02;
all four pairs and the sensitivity row reproduced cell-for-cell. Reproduce with:

```bash
# the headline pair
python scripts/eval_multitemporal.py \
    --tile 16PCC --date-a 2020-09-18 --date-b 2020-09-23 \
    --bbox -88.631 15.723 -88.050 15.897 \
    --json eval/multitemporal.json
# the three supporting pairs
python scripts/eval_multitemporal.py \
    --tile 18QYF --date-a 2020-03-14 --date-b 2020-03-19 \
    --bbox -72.511 18.548 -72.390 18.596 \
    --json eval/multitemporal_18QYF_2020-03.json
python scripts/eval_multitemporal.py \
    --tile 18QYF --date-a 2020-11-29 --date-b 2020-12-04 \
    --bbox -72.685 18.745 -72.539 18.815 \
    --json eval/multitemporal_18QYF_2020-11.json
python scripts/eval_multitemporal.py \
    --tile 16PCC --date-a 2018-09-14 --date-b 2018-09-19 \
    --bbox -88.230 15.792 -88.135 15.907 \
    --json eval/multitemporal_16PCC_2018-09.json
# the sensitivity arm
python scripts/eval_multitemporal.py \
    --tile 16PCC --date-a 2020-09-18 --date-b 2020-09-23 \
    --bbox -88.631 15.723 -88.050 15.897 \
    --current-speed-ms 0.10 \
    --json eval/multitemporal_sensitivity_010.json
```

**Pass `--bbox`.** Each pair's AOI is the box where both dates carry
annotations, printed per pair by `--list-pairs`. The defaults are the headline
pair's, so running an 18QYF pair without its own bbox scores a Haiti tile
against the Honduras AOI and silently returns nothing.

This was the last unmeasured verification check. `scripts/eval_marida.py` cannot
touch it — MARIDA patches carry no repeat pass, so the check reports itself
inconclusive throughout. The harness therefore streams two real L2A acquisitions
onto one fixed grid (so pixel `(r, c)` is the same ground position on both
dates) and rasterises MARIDA's masks onto that grid for ground truth.

**Result: no measurable contribution on any labelled repeat pair, and on the one
pair where the check acted it removed a true detection and no false positive.**

| Pair | Cand. A | Labelled | ΔPrecision | ΔRecall | ΔF1 | True debris lost |
|---|---|---|---|---|---|---|
| 16PCC 2020-09-18 → 09-23 | 144 | 12 | +0.000 | **−0.250** | **−0.167** | **1** |
| 18QYF 2020-03-14 → 03-19 | 21 | 7 | 0.000 | 0.000 | 0.000 | 0 |
| 18QYF 2020-11-29 → 12-04 | 22 | 0 | — | — | — | 0 |
| 16PCC 2018-09-14 → 09-19 | 0 | 0 | — | — | — | — |

Deltas are measured against the four spectral checks, so they isolate what
multi-temporal adds on top of them.

### RE-MEASURED WITH A REAL CURRENT FIELD (2026-09-04) — the harm is gone, the contribution is still zero

`EARTHDATA_TOKEN` was created on 2026-09-04 and OSCAR downloaded for the first
time (`scripts/fetch_oscar.py --pairs`, 32 granules, 1.06 GB). Every pair above
was re-run with `--oscar`, which sizes the coherence envelope from the real
field instead of leaving it at the 5 km floor:

| Pair | Measured current | Incoherent rejections | True debris lost | ΔF1 |
|---|---|---|---|---|
| 16PCC 2020-09-18 → 09-23 | 0.0139 m/s | **6 → 0** | **1 → 0** | **−0.167 → 0.000** |
| 18QYF 2020-03-14 → 03-19 | 0.0001 m/s | 0 → 0 | 0 → 0 | 0.000 → 0.000 |
| 18QYF 2020-11-29 → 12-04 | 0.0907 m/s | 0 → 0 | 0 → 0 | — |
| 16PCC 2018-09-14 → 09-19 | 0.0157 m/s | 0 → 0 | 0 → 0 | — |

**Reason 1 below is now closed. Reasons 2 and 3 are not, and they are why this
still is not a contribution.** With a real field the envelope on the headline
pair grows from the 5 km floor to about 11 km, and every false rejection
disappears — including the one true detection the check was destroying. So
removing multi-temporal verification would no longer *improve* the pipeline. It
would change nothing measurable: ΔF1 is 0.000 on the only pair that has a
measurable delta, and **transients found across all four pairs is still exactly
zero**. The check moved from actively harmful to inert, not to load-bearing.

The 0.10 m/s sensitivity arm reached the right conclusion for a slightly wrong
reason. The real current is **0.0139 m/s, an order of magnitude slower**; the
false rejections vanish anyway because roughly doubling the envelope was enough.

#### The measured speeds are sub-grid, and three of the four should not be quoted alone

OSCAR is a 0.25° (~28 km) global product and these AOIs are 5–60 km across:

| AOI | Spans (OSCAR cells) | |
|---|---|---|
| 16PCC headline | 2.32 × 0.70 | the only one resolving more than one cell |
| 18QYF (Gulf of Gonâve) | 0.48 × 0.19 | **smaller than a single cell** |
| 16PCC 2018 | 0.38 × 0.46 | **smaller than a single cell** |

For the sub-grid AOIs every sample interpolates between the same few nodes, so
the figure is the large-scale current *in the vicinity*, not the circulation of
that bay. The giveaway is 18QYF: **0.0001 m/s in March against 0.0907 m/s in
November over the identical AOI** — a 900× swing that shows the field is poorly
constrained at this scale, not seasonal variability anyone has resolved. That is
acceptable for an *envelope* — debris advects with the large-scale current and
sub-grid eddies are noise on top of it — and not acceptable as a statement about
local currents. Quote the envelope result; do not quote 0.0001 m/s as Gulf of
Gonâve's current.

Artefacts: `eval/multitemporal_oscar.json` and the three
`eval/multitemporal_oscar_*.json` supporting arms. The no-field arms are kept as
the historical baseline. **The console has not caught up**: `benchmark.py` still
reads `eval/multitemporal.json` and still states the check is blocked on FR-3.1,
which is now stale — FR-3.1's data exists. That is a UI change with a caveat to
rewrite, not a number to swap.

#### A sixth trap in the OSCAR reader, found by the first real download

`load_oscar_field` documents five traps, all found against synthetic NetCDF.
Real data produced a sixth immediately: OSCAR's FINAL product declares
`calendar: julian`, so xarray decodes its time axis to `cftime.DatetimeJulian`
and any window selection raises `TypeError: cannot compare ... (different
calendars)`. Synthetic fixtures decode as `datetime64`, so no test could have
caught it before the data existed. Now normalised in `_standard_calendar`.
The conversion is by date **components**, not by absolute instant — Julian and
Gregorian differ by ~13 days for modern dates, and reinterpreting the instant
would have silently shifted every field a fortnight and selected the wrong days.
Verified against the granule filenames (decoded 2018-09-13 → 2018-09-13,
matching `..._20180913.nc`) before being relied on.

### Three reasons, and only one of them is the check's fault

**1. ~~It is structurally dependent on the Drift Agent (FR-3), which is unwritten.~~ RESOLVED — see below.**
`check_persistence` allows a displacement of `current_speed × Δt + 5 km`. With no
OSCAR field loaded, `current_speed_ms` is `None`, so the envelope collapses to the
5 km base tolerance — while genuine debris drifting at only 0.1 m/s covers ~43 km
in the 5 days between passes. The check therefore calls real drift "incoherent
motion". Measured directly as a sensitivity analysis:

| Assumed current | Incoherent rejections | True debris lost | ΔF1 |
|---|---|---|---|
| none (5 km envelope) | 6 | 1 | −0.167 |
| 0.10 m/s (assumed) | **0** | **0** | 0.000 |

Every false rejection disappears once the envelope is realistic.

**CLOSED 2026-09-04.** This reason is no longer live: OSCAR is downloaded and the
re-measurement above was run against the real field. The measured current on the
headline pair is 0.0139 m/s — an order of magnitude below the 0.10 m/s assumed
here — and all six false rejections still disappear, because the envelope only
needed to roughly double. The 0.10 m/s row remains as the sensitivity arm that
predicted this before the data existed; it was never a result and still is not.
Reasons 2 and 3 below are untouched by the current field and are now the whole
of why FR-2.2 earns nothing.

**2. Zero transients in every pair — the check's strongest signal never fires.**
"Appears once and vanishes" is what separates foam and glint from a debris raft.
But repeats are built by nearest-neighbour matching, and with 9–130 candidates in
an AOI something is always within the search radius: 144/144, 21/21 and 22/22
candidates were "re-observed". Nearest-neighbour matching cannot distinguish *this
patch persisting* from *some other detection existing nearby*. A defensible
implementation needs identity-preserving matching — drift-predicted position plus
a spectral-similarity gate — not proximity alone.

**3. The labelled samples are tiny.** 12 and 7 scored candidates on the two
usable pairs. MARIDA annotates sparsely and the two dates' annotation footprints
barely overlap, so none of these deltas would survive a significance test. They
are indicative, not conclusive.

### What this means for the PRD §12 ablation

The design test in PRD §7 is that removing any single agent should *break* the
system. Multi-temporal verification fails that test, and the 2026-09-04
re-measurement changed **how** it fails without rescuing it:

| | Removing FR-2.2 would… |
|---|---|
| Before the current field | **improve** the pipeline — it was destroying a true detection (ΔF1 −0.167) |
| With the real current field | **change nothing measurable** — ΔF1 0.000, and 0 transients found across all four pairs |

So the honest reading is no longer "blocked on FR-3.1". FR-3.1's data now
exists, the check was given exactly what it asked for, and it still contributes
nothing. What remains is reasons 2 and 3: nearest-neighbour matching cannot
distinguish *this patch persisting* from *some other detection nearby*, so the
check's strongest signal — the transient — never fires; and the labelled samples
are too small for any of it to be significant.

**Do not quote FR-2.2 as a contribution.** Quote it as a measured negative with
a named cause: given a real current field it is inert, and the reason is the
matching strategy, not the missing dependency. Fixing it needs
identity-preserving matching (drift-predicted position plus a spectral-similarity
gate), which is a design change to `check_persistence`, not more data.

This is a *better* result for the report than the original, not a worse one: the
first version could be dismissed as "you were missing a dataset". This version
says the dataset arrived, the check was re-run, and the honest answer did not
change.

### The prescribed fix, built and measured (2026-09-29) — still inert, for a different reason

The paragraph above names the fix: drift-predicted position plus a spectral
gate. `src/ghostnet/temporal_matching.py` implements it experimentally — each
earlier detection is advected with the existing OSCAR ensemble, and repeats in
the later scene are ranked by normalised residual, spectral angle (B04/B06/B08/
B11) and log area ratio, with equal weights fixed **before** measurement. A
repeat is reported `not_reobserved` only if the whole search disk is clear,
valid water; otherwise absence is `inconclusive`. Production verification is
**not** changed. Artefact: `eval/temporal_matching.json`; reproduce with
`python scripts/eval_temporal_matching.py --json eval/temporal_matching.json`.

| Pair | Candidates | Labelled | Baseline F1 (reproduced) | Experimental F1 | Rows changed |
|---|---|---|---|---|---|
| 16PCC 2020-09 | 144 | 12 | 0.500 ✓ | 0.500 | 0 |
| 18QYF 2020-03 | 21 | 7 | 0.500 ✓ | 0.500 | 0 |
| 18QYF 2020-11 | 22 | 0 | — ✓ | — | 0 |
| 16PCC 2018-09 | 0 | 0 | — ✓ | — | 0 |

The historical baseline was reproduced exactly on all four pairs, so the
harness is measuring the same thing as the published artefacts. **The
experimental arm changed zero rows.** Every one of 187 candidates was
`matched`; none was `not_reobserved`.

**Why:** the search radius is the 5 km floor plus the ensemble's five-day
uncertainty, a median of **30–40 km** — comparable to the AOIs themselves. The
envelope covers most of the later scene, so some candidate always falls inside
it (144 sources collapse onto 61 distinct targets on the largest pair), and no
disk was ever fully clear, so absence could never be asserted. Identity-
preserving scoring cannot help when the drift model's own uncertainty admits
the whole scene.

So FR-2.2 remains a measured negative. The binding constraint has moved from
the matching strategy to **drift uncertainty at a five-day revisit** (consistent
with the miscalibrated, bimodal FR-3 envelope reported below). With 19
labelled candidates in total, this could not have shown a significant gain
either way. The equal weights are not calibrated, and MARIDA labels verify
debris class, not repeat identity.

---

## Detection (FR-1) — precision / recall vs. MARIDA

Baseline FDI detector, from the ablation run above.

| Date | Machine | Commit | Detector | Split | Precision | Recall | Region recall |
|---|---|---|---|---|---|---|---|
| 2026-08-14 | Workstation | `8559696`+ | FDI (spectral) | test | 0.2381 | 1.0000¹ | 0.4068 |
| 2026-08-14 | Workstation | `8559696`+ | FDI (spectral) | val | 0.5354 | 1.0000¹ | 0.5635 |

¹ Recall over *scored candidates* is 1.0 for the baseline by construction — the
baseline selects every candidate it emitted. Region recall is the meaningful
detector-recall number.

CNN variant (FR-1.4): **built and measured** — see the CNN section. Both traps
from `data/README.md` were handled explicitly (class 0 is unlabelled not
background at 99.1% of pixels; masks load as float32).

## Drift Agent accuracy (FR-3) — vs. NOAA Global Drifter Program

**MEASURED 2026-09-07, workstation.** PRD §12 bullet 3. Reproduce with:

```bash
python scripts/fetch_oscar.py --start 2014-04-01 --end 2014-09-30 --stride 6
python scripts/eval_drift.py --region gulf_of_honduras \
    --start 2014-04-01 --end 2014-09-30 --json eval/drift.json
```

Each drogued drifter track seeds `run_trajectory` at its first fix; the
predicted 7-day path is compared against where that buoy actually went. A
satellite detection has no ground truth about where it drifted, so a buoy is
the only object in this water whose real path is known.

| | |
|---|---|
| Tracks / observations | **19** / 406 |
| **Mean track error** | **34.64 km** |
| Median / worst track | 35.51 / 73.88 km |
| **Within uncertainty envelope** | **24.5%** |
| Current field | `oscar mean 2014-04-01..2014-09-30 (31 steps, 87 files, 42% land)` |

### This is a model check over 2014, NOT a validation of the demo run

**Zero drifter observations fall inside the Gulf of Honduras bbox during the
2018-02-01…2018-10-01 demo window.** Not few — zero. The buoys that exist are
in other years, so drift validation cannot be contemporaneous with the demo,
exactly as the MARIDA benchmark is independent of it. `eval/drift.json` records
`window_is_demo_window: false` structurally, and the artefact is deliberately
**not surfaced on the console**: showing it beside the displayed trajectories
would imply it validates them, which it cannot.

The sample also comes from the region bbox plus a **300 km buffer** — it
characterises the same current system, not this bbox alone.

### The mean hides the finding: error is bimodal in horizon

| Prediction horizon | Tracks | Mean error | Within envelope |
|---|---|---|---|
| ≤ 4.5 days | 7 | **10.46 km** | 52% |
| > 4.5 days | 12 | **48.74 km** | 9% |

Error differs **4.7×** between these two track groups. This does not isolate a
cause: the groups differ in tracks as well as duration. The time-mean field was
a plausible contributor, not an established dominant error source. The paired
September 22 temporal-current experiment below does not support that earlier
causal claim for the available approximately six-day snapshots.

**Report both track groups rather than 34.64 km alone.** These are descriptive
cohorts, not a controlled estimate of the effect of prediction duration. Use the
paired fixed-horizon table below for a seven-day endpoint-error claim.

### The envelope is miscalibrated, and that is a result

`fraction_within_envelope` is **24.5%**. The envelope claims to bound where
debris could plausibly be, and it contains the truth roughly one time in four —
9% beyond 4.5 days. An envelope that misses three times in four is too narrow:
the 64-member ensemble's velocity and windage sigmas are tuned optimistically
for this horizon. `mean_track_error_km` was written to report this precisely
because "an envelope that never contains the truth is worse than useless, and
one that always does is probably too wide".

This is an undercoverage finding. Wider radii and time-varying currents are
candidate changes to evaluate, not established fixes. The paired experiment
below distinguishes path accuracy from the coverage/width trade-off.

### Caveats

1. **19 tracks is a small sample**, and the two populations mean the mean is
   not a good summary. Quote the split.
2. **3855 undrogued observations were excluded.** A buoy that has shed its
   drogue is wind-driven; OSCAR models the 15 m current. Scoring undrogued
   buoys would measure the wrong thing.
3. **2014 was chosen because that is where the drogued buoys are** — 19 usable
   tracks against 0 in the demo window. OSCAR was downloaded for it
   specifically; the choice is data-driven, not arbitrary.
4. **The dominant error source is not established.** Current resolution,
   temporal sampling, coastal approximations and drifter/model mismatch remain
   possible contributors; a more detailed model does not guarantee improvement.

### Paired temporal currents and internal uncertainty calibration — September 22

Artifacts: `eval/drift_temporal.json` and `eval/drift_calibration.json`.
Protocol: `docs/drift-comparison-protocol.md`. Same 19 buoys and 406 observations;
no paired exclusions. The mean-field arm reproduces the historical overall
track error (34.639 km rounded); the temporal arm is 34.831 km. This uses linear
interpolation between existing approximately six-day snapshots, not daily data.

| Horizon | Paired tracks | Mean-field endpoint error (km) | Temporal endpoint error (km) |
|---|---:|---:|---:|
| 24 h | 19 | 12.40 | 12.47 |
| 48 h | 17 | 23.97 | 23.58 |
| 72 h | 16 | 35.13 | 37.13 |
| 96 h | 14 | 52.03 | 53.37 |
| 120 h | 12 | 71.74 | 71.53 |
| 168 h | 7 | 74.49 | 79.55 |

Tracks must contain a fix at the stated horizon; counts therefore decrease.
Do not compare different horizon rows as if they contained the same buoys.
Seven-day mean track error is 43.50 vs 47.20 km on the same seven tracks.
There is no consistent accuracy benefit: **do not promote temporal currents
into the demo on this evidence**. The opt-in implementation rejects temporal
extrapolation and gaps above seven days. Backward RK4 sampling now correctly
uses past intermediate times; constant-field baseline behaviour is preserved.

For a separate internal calibration check, an ID-hash split assigned six buoys
(129 observations) to calibration and thirteen (277) to evaluation. The 90th
percentile error/radius ratio was fitted only on calibration observations.

| Field | Radius multiplier | Evaluation coverage before / after | Mean calibrated radius |
|---|---:|---:|---:|
| Mean | 2.865 | 28.97% / 88.65% | 51.62 km |
| Temporal | 3.096 | 36.81% / 95.10% | 57.76 km |

Coverage is averaged per evaluation track. The larger radii may be impractical
for response planning; coverage alone is not success. This is post-hoc radius
dilation, not improved mean paths or physically recalibrated ensemble dynamics.
The historical data had already been inspected: this is **internal validation**,
not independent external confirmation. Neither calibrated radii nor temporal
currents have been applied to served artifacts.

```text
py -3.11 scripts/eval_drift_temporal.py --json eval/drift_temporal.json
py -3.11 scripts/calibrate_drift_envelope.py eval/drift_temporal.json --json eval/drift_calibration.json
```

### A physically motivated envelope: eddy diffusivity — September 29 (negative)

The multiplier above is post-hoc widening. The physical alternative is to model
dispersion by currents the field does not resolve as a random walk with eddy
diffusivity K. That makes spread grow as √t. Method frozen before any outcome:
[docs/drift-diffusivity-protocol.md](../docs/drift-diffusivity-protocol.md).
Artefact: `eval/drift_diffusivity.json`.

- Same buoys, segments, seed, ensemble, step and time-mean field as the mean
  arm above; the K = 0 run reproduces the 34.639 km baseline exactly.
- Same buoy split as the multiplier; K fitted on the six calibration buoys only.
- Fixed grid {0, 30, 100, 300, 1000, 3000, 10000} m²/s; select the smallest K
  reaching 0.90 pooled calibration coverage. K = 1000 reached 0.8217, so
  **K = 3000 m²/s** was selected. That is inside the order of magnitude
  reported for drifter-derived surface diffusivity (10³–10⁴ m²/s), so the fitted
  value itself is physically plausible.

Held-out evaluation (13 buoys, track-mean):

| Envelope | Coverage | Mean radius | 24 h coverage / radius | 168 h coverage / radius |
|---|---:|---:|---:|---:|
| Baseline (K = 0) | 0.29 | 18.0 km | 0.27 / 4.3 km | 0.03 / 22.9 km |
| Radius × 2.865 | 0.89 | 51.6 km | 0.88 / 12.3 km | 0.96 / 65.7 km |
| Diffusivity K = 3000 | 0.96 | **77.6 km** | **1.00 / 33.4 km** | 1.00 / 90.5 km |

**The diffusion model is rejected for this purpose, because its envelope has
the wrong shape.** On the held-out buoys, from 24 h to 168 h the diffusion
radius grows 2.7× (33.4 → 90.5 km, the √t of a random walk), while the mean
error grows 6.2× (7.3 → 45.0 km) and the multiplier's radius grows 5.3×
(12.3 → 65.7 km). A random walk's envelope is too wide early relative to late,
whatever K is chosen.

The size of the over-coverage is partly an artefact of the grid, and should not
be quoted as the evidence. The pre-registered grid jumps from K = 1000 (0.8217
pooled calibration coverage) to K = 3000 (1.00), and the rule takes the first
grid value at or above 0.90. A K just above 1000 would have been narrower than
3000 (radius scales with √K). So "100% coverage at 24 h with a 33 km radius
against a 7.3 km error" and "50% wider than the multiplier overall" describe the
selected K = 3000, not the best possible diffusivity. The shape argument above
holds for any K.

The same shape shows in the full series. Endpoint error in
`eval/drift_temporal.json` (mean arm) rises from 12.4 km at 24 h to 74.5 km at
168 h. Error per hour stays roughly constant (0.44–0.60 km/h), while error per
√hour rises from 2.5 at 24 h to 6.6 at 120 h (5.8 at 168 h, from only 7 tracks).
**Drift error grows roughly linearly (ballistically), not diffusively.** That
points to a systematic error in the time-mean current, which a random walk
cannot represent. A linear-in-time radius, which is what the constant
multiplier effectively is, matches that shape better. Track counts fall with
horizon (19 → 7), so the rows are not the same buoys.

So the checklist item "physically justified uncertainty calibration" is now
**measured, with a negative result**: the standard physical dispersion term,
with a plausible fitted K, does not fit these errors. **It remains a stated
limitation:** served runs still use the uncalibrated ensemble envelope (the
multiplier above was never applied to them), and no physically calibrated
envelope exists. The physically consistent
next hypothesis is a *velocity-error* ensemble: larger coherent perturbations
of the current itself, which grow linearly. It was not tested, to avoid tuning
a second model on the same buoys without a frozen protocol. Internal validation
on previously inspected 2014 data, not the demo window. The production default
(K = 0) and all served runs are unchanged.

```text
py -3.11 scripts/calibrate_drift_diffusivity.py --json eval/drift_diffusivity.json
```

## Priority robustness — weight sensitivity (2026-09-22)

Artifact: `eval/priority_sensitivity.json`. Recomputed prioritisation over the
three existing real-run artifacts, with SHA-256 input hashes recorded. Each of
four default weights was varied independently by relative +/-10%, +/-25% and
+/-50%, then normalised: 24 variants per region. Capacity is three sites and
planning horizon seven days. Missing components remain unavailable and their
weights are redistributed by the existing planner. No models were retrained,
upstream evidence changed, LLM called or human approval recorded.

| Region | Eligible candidates | Variants changing first choice | Variants changing dispatch membership |
|---|---:|---:|---:|
| Honduras | 443 | 4 / 24 | 10 / 24 |
| Gonave | 65 | 0 / 24 | 1 / 24 |
| Puducherry | 6 | 0 / 24 | 2 / 24 |

Honduras recommendations are sensitive to the weight choice; this supports
showing alternative priorities during human review. These fractions describe
the specified perturbation grid, not probabilities of a wrong decision.
Gonave/Puducherry first choices stayed stable under this grid; that does not
establish correctness. Puducherry has had GFW input since its December 14 re-export; all three of
its sites share vessel correlation strength 1.0, so perturbing that
component changes no ranks. Candidate IDs are acquisition records, not unique
confirmed debris objects. Rank correlations use ordinal positions with ID-based
tie-breaking, and all comparisons hold upstream evidence fixed. This is not a
joint uncertainty or operational validation study.

Reproduce:

```text
py -3.11 scripts/eval_sensitivity.py webapp_data/gulf_of_honduras.run.json webapp_data/gulf_of_gonave.run.json webapp_data/puducherry_coast.run.json --json eval/priority_sensitivity.json
```

## Source attribution (FR-4) — vs. The Ocean Cleanup rankings

**MEASURED 2026-09-07, workstation**, on the real Gulf of Honduras run
(`webapp_data/gulf_of_honduras.run.json`, 826 CNN detections, 443 verified).
Candidate rivers come from Meijer et al. 2021 clipped to the region — 221
mouths within the bbox plus a 250 km drift buffer.

### Attribution finds the Motagua when the debris is near it

Every verified detection carries a probability distribution over candidate
source rivers, produced by scoring the backward trajectory against each mouth.
Binned by the detection's distance from the Motagua mouth (15.810 N, 88.758 W):

| Distance to Motagua mouth | Detections | Motagua ranked 1st | Mean P(Motagua) |
|---|---|---|---|
| 0–15 km | 2 | **100%** | 0.622 |
| 15–30 km | 26 | **58%** | 0.252 |
| 30–60 km | 413 | 0% | 0.059 |
| 60+ km | 2 | 0% | 0.000 |

**Probability decays monotonically with distance**, which is the behaviour the
agent is supposed to have. The Motagua is ranked first for every detection
within 15 km of its mouth and for a majority within 30 km.

### The Motagua is NOT the modal attribution across the run, and that is the AOI

Counted over all 443 attributions, the Motagua is only the **fifth** most
common top-ranked source — 17 detections, against 164 for an unnamed mouth at
16.365 N. Taken alone that reads like a failure. It is not:

**93% of detections (413 of 443) sit 30–60 km from the river mouth.** The demo
AOI was placed for water fraction and MARIDA overlap, not centred on the
Motagua — `config/regions.yaml` records that boxes on the river mouth itself
were 38% SCL water against 67.7% for the one chosen, because they fall half
outside tile 16PCC's footprint and come back nodata. So the aggregate count
answers "what do detections *in this box* attribute to", while the table above
answers "does attribution find the Motagua when debris is near it".

**Report both the distance bins and aggregate count.** They describe behavior
within the selected AOI; neither independently validates the true source.

### Caveats

1. **n = 2 in the 0–15 km bin.** "100%" is two detections. The 15–30 km bin
   (n=26, 58%) is the more robust figure and is the one to lead with.
2. **The river names are OURS, not Meijer's.** The published dataset carries no
   names — it models ~31,000 mouths from hydrology, not from a gazetteer — so
   "Motagua" is an annotation attached by coordinate proximity in
   `scripts/convert_meijer_rivers.py`, and every row carries `name_source` to
   keep that distinction machine-readable. Four of the five most-attributed
   sources are positional ids, because nobody has identified those rivers.
   "Ranked 4th by modelled emission" is a claim from the data; "the Motagua" is
   a claim about a name we attached.
3. **This is a distance-behavior check, not source accuracy.** The September 23
   published-prior comparison below completes the ranking comparison, while
   independent source labels remain unavailable.
4. **Attribution runs downstream of verification**, so only verified detections
   have it. That is the pipeline's design, not a gap here.

## Dark vessel correlation (FR-5) — vs. GFW published case studies

Real GFW input integration and full Honduras/Gonave exports are now complete
(see [integration record](../docs/gfw-integration.md)). Independent comparison
against published case studies remains unmeasured. Hourly grid observations are
not unique vessels; acquisition success does not establish correlation accuracy.

## System-level ablation — every agent removed in turn, on REAL inputs

**MEASURED 2026-09-07, workstation.** PRD §12 bullet 5. Reproduce with:

```bash
python scripts/eval_ablation.py --region gulf_of_honduras --detector cnn \
    --allow-degraded --json eval/ablation_system.json
```

Run on the real Gulf of Honduras inputs (826 CNN detections), not the synthetic
demo scene. `run_ablation_study()` had existed since the pipeline was built but
had only ever run on generated arrays, whose numbers are illustrative.

| Variant | Dispatched | Verified | Rejected | Attributions | Top score |
|---|---|---|---|---|---|
| **full** | 3 | 443 | 383 | 443 | 0.8511 |
| without_detection | **0** | 0 | 0 | 0 | — |
| without_verification | 3 | **0** | **0** | **826** | **0.9295** |
| without_drift | 3 | 443 | 383 | **0** | **0.557** |
| without_attribution | 3 | 443 | 383 | **0** | 0.8511 |
| without_vessels | 3 | 443 | 383 | 443 | 0.8511 |
| without_prioritisation | **0** | 443 | 383 | 443 | — |

### Removing verification makes the system look BETTER, which is the point

`without_verification` raises the top priority score from 0.8511 to **0.9295**
and puts all 826 raw candidates into the queue. The naive metric *improves*
because the quality gate is gone: the highest-scoring site is a false positive
nobody rejected, and 383 detections that failed a documented check are now
dispatchable.

This is the strongest form the ablation could take. An agent whose removal
makes every number worse is easy to argue for; an agent whose removal makes the
headline number better, while destroying the meaning of it, is the case that
actually demonstrates why the architecture is not decorative.

### Removing drift breaks two things, not one

`without_drift` costs the top score 0.8511 → **0.557** *and* zeroes attribution
entirely. One removal, two failures, because drift feeds both prioritisation's
urgency component and attribution's backward trajectory (FR-4.1). The run's
`degradations` names both rather than reporting a single number moving — which
is the "specific and explainable" half of the §12 criterion.

### Two rows that do NOT show a loss, and why

**`without_vessels` — no measurable change, but the agent was already starved.**
`gfw` was absent in this measurement, so dark-vessel correlation was degraded
*before* the ablation began. This row measures removing an agent that was not
working, which is not evidence that it does not matter. The artefact records
this as `inputs_degraded_before_ablation`. GFW inputs now exist for Honduras and Gonave; the replacement ablation with real GFW input is the [full-input repeat](#full-input-repeat-including-gfw--september-22) below (September 22, repeated on the open-sea exports November 8).

**`without_attribution` changes only attribution.** Nothing downstream consumes
it — the dispatch plan and its ranking are unchanged. That is honest and worth
stating: attribution answers a *research* question (where did this come from)
rather than an operational one (where should the vessel go). It earns its place
against PRD §3's source-attribution goal, not by moving the dispatch list.

### This does not contradict the FR-2.2 exception

PRD §12 records multi-temporal consistency (FR-2.2) as a measured exception to
the every-agent-is-load-bearing test. That exception is about a *check inside*
the Verification Agent, not a top-level agent, so it does not appear as a row
here. Ablating `verification` removes all five checks together, and the
result above is dominated by the four that do work. The two results are
consistent: verification as a whole is load-bearing, and one of its five checks
is currently inert.

### Caveats

1. **`without_vessels` is uninformative in this measurement** because GFW was
   absent, for the reason above; the full-input repeat below supersedes it.
2. **Dispatched is capacity-bounded at 3** (FR-6.2), so it is insensitive to
   changes that do not alter the top of the ranking. Read `top_score` and the
   verified/rejected split alongside it.
3. **Single region, single run.** These are the shape of the degradations, not
   a statistical result.

### Full-input repeat, including GFW — September 22

`eval/ablation_system_full_inputs.json` repeats all seven pipeline variants with
no input degraded before ablation. It supersedes the earlier study's missing-GFW
limitation; the earlier artifact remains as a historical baseline.

| Variant | Forward trajectories | Attributions | Dispatch sites | Top priority score |
|---|---:|---:|---:|---:|
| Full | 443 | 443 | 3 | 0.8410 |
| Without detection | 0 | 0 | 0 | — |
| Without verification | 826 | 826 | 3 | 0.9008 |
| Without drift | 0 | 0 | 3 | 0.5910 |
| Without attribution | 443 | 0 | 3 | 0.8410 |
| Without vessels | 443 | 443 | 3 | 0.8511 |
| Without prioritisation | 443 | 443 | 0 | — |

Vessel evidence now demonstrably affects the computed score; removing it raises
the top score because the remaining weights are redistributed. A higher score
is not better accuracy. This shows a dependency, not independently validated
vessel attribution or dispatch quality. Attribution adds source explanations
without changing priority scores. FR-2.2's inert result concerns one verification
check, not removal of the whole verification agent. No confirmed-net or unique-
vessel counts can be inferred from these candidate/grid records.

```text
py -3.11 scripts/eval_ablation.py --region gulf_of_honduras --detector cnn --json eval/ablation_system_full_inputs.json
```

## End-to-end demo latency

**MEASURED 2026-09-07, workstation** (RTX 5070, Windows 11, Python 3.11).
PRD §8 targets *"well under an hour"* for one region, **from raw tile ingestion
to output**. Reproduce with:

```bash
python scripts/eval_latency.py --region gulf_of_honduras --detector cnn \
    --allow-degraded --json eval/latency.json
```

| Phase | Seconds | % of total |
|---|---|---|
| **ingest (network)** | **845.96** | **90.6%** |
| drift | 49.54 | 5.3% |
| detection (CNN) | 37.91 | 4.1% |
| attribution | 0.5 | 0.1% |
| prioritisation | 0.1 | 0.0% |
| verification | 0.1 | 0.0% |
| vessels | 0.0 | 0.0% |
| **TOTAL** | **934.03** | **15.6 min** |

**15.6 minutes against a one-hour target — met with a wide margin.**

### The system is I/O-bound, not compute-bound

**90.6% of the run is waiting for Sentinel-2 to arrive** from a public STAC
catalogue. All six agents together — including CNN inference over 11-band tiles
on a GPU — account for 88 seconds of a 934-second run.

Three consequences, and the first is the one a reader is most likely to get
wrong:

1. **A faster GPU would not meaningfully speed this up.** The project trains a
   U-Net, so the natural assumption is that inference dominates. It does not:
   detection is 4.1%.
2. **Scaling to more regions is a bandwidth and caching problem.**
   `data/raw/sentinel2` exists as an optional local cache and is currently
   unused; populating it is the lever that would actually matter.
3. **Everything optimised so far lives in the 9%.** The CNN's candidate volume,
   the 64-member ensemble, the trajectory step resolution — all real
   improvements, none of them on the critical path for latency.

### Drift costs more than detection, and that is not a bug

Drift is 49.54 s against detection's 37.91 s. The CNN runs once per tile on the
GPU; drift integrates a **64-member RK4 ensemble for each of 443 verified
detections, twice** (backward and forward) on the CPU — roughly 57,000
trajectory integrations. `--step-hours 12` halves this relative to the 6 h
default, so a full-resolution run costs about twice this.

**Verification costs 0.1 s** — a tenth of a second for the agent carrying the
project's headline result (+0.385 precision). Five spectral checks over sampled
band windows is arithmetic, not modelling. It is simultaneously the cheapest
agent and the most valuable.

### Caveats

1. **Ingest is a LOWER BOUND.** Tile streaming is cached by the OS and by prior
   runs, and this region had been exported several times the same day. The
   artefact records `cold_run_asserted: false`. A genuinely cold run is slower.
2. **`vessels` reads 0.0 s because `gfw` is absent** — it returns immediately
   rather than doing no work efficiently.
3. **One region, one run, one machine.** The artefact records the machine.
4. **Measured to pipeline output**, not through artefact serialisation, which
   is seconds and not on the operator's critical path.
5. **This is the demo path, not an operational one.** A deployed service would
   cache tiles and would not re-stream a region per run.

### Full-input repeat including serialization — September 22

`eval/latency_full_inputs.json`: all inputs present; 826 candidates and 443
verified. Cold cache was not established. The served run was not overwritten.

| Phase | Seconds |
|---|---:|
| Input loading / imagery ingestion | 844.92 |
| Six-agent pipeline | 172.27 |
| Artifact assembly and local write | 0.05 |
| **Total** | **1017.24 (17.0 minutes)** |

The one-hour target is met for this single workstation run. Input loading is
83.1% of total. This is not a cold-start guarantee, deployment SLA, or controlled
before/after performance comparison: the older baseline omitted GFW and
serialization. No browser rendering or deployment time is included.

```text
py -3.11 scripts/eval_latency.py --region gulf_of_honduras --detector cnn --json eval/latency_full_inputs.json
```

## Hardware baseline

| Machine | Device | VRAM | Compute | torch | fp32 4096³ matmul | Date |
|---|---|---|---|---|---|---|
| Workstation | RTX 5070 | 12.8 GB | sm_120 (Blackwell) | 2.12.0.dev20260408+cu128 | 18.8 ms (~7.3 TFLOPS) | 2026-08-14 |
| MacBook Air M3 | — | — | no CUDA | not installed | — | 2026-08-14 |

## Strict geographic validation — September 22 runs, audited September 23

Source: `eval/geographic_validation.json`; frozen mask/population audit:
`eval/geographic_split_audit.json`. Each tile is excluded from training,
model-selection validation, class weights and band normalization. Three fixed
seeds, 60 epochs, existing U-Net recipe; checkpoint selected only on retained
validation debris F1. All six completed; no held-out threshold tuning.

| Held-out tile | Seed | Precision | Recall | F1 |
|---|---|---:|---:|---:|
| 16PDC | 20260825 | 0.5515 | 0.6364 | 0.5909 |
| 16PDC | 20260826 | 0.4826 | 0.6783 | 0.5640 |
| 16PDC | 20260827 | 0.6464 | 0.8182 | 0.7222 |
| 48PZC | 20260825 | 0.6053 | 0.9583 | 0.7419 |
| 48PZC | 20260826 | 0.5455 | 1.0000 | 0.7059 |
| 48PZC | 20260827 | 0.6316 | 1.0000 | 0.7742 |

Across-seed mean ± sample standard deviation (not confidence intervals):

| Tile | Precision | Recall | F1 | Label support |
|---|---|---|---|---|
| 16PDC | 0.5602 ± 0.0822 | 0.7110 ± 0.0952 | 0.6257 ± 0.0846 | 143 debris pixels / 37 positive patches / 182 total patches |
| 48PZC | 0.5941 ± 0.0441 | 0.9861 ± 0.0241 | 0.7407 ± 0.0342 | 24 debris pixels / 8 positive patches / 53 total patches |

Retained training/validation populations: 613/298 for 16PDC and 685/301 for
48PZC. Metrics use labelled pixels only; unlabelled pixels are not negatives.
The 48PZC result is exploratory because support is extremely small. Seeds
measure training variability, not independent geographic samples or annotation
uncertainty. Neighbouring tiles may remain in training. No claim of worldwide
transfer, confirmed ghost nets or accuracy of the local exported runs follows.

These are not directly comparable with the historical 18QYF experiment:
training size, geography and aggregate preprocessing differ. Remaining-test
metrics in the JSON mix seen/unseen geography and are not a causal gap.
The interrupted v1 attempt retained global normalization and is excluded.
Served checkpoints and research thresholds remain unchanged.

Reproduce on the workstation with Python 3.11:

```text
python scripts/fit_geographic_normalisation.py
python scripts/run_geographic_validation.py
python scripts/summarise_geographic_validation.py --json eval/geographic_validation.json
```

The committed audit is the frozen input; running its generator again requires
checking the population hashes before fitting. Checkpoints remain workstation-local.

### Threshold-free and candidate-level view of the same holdouts — September 29

The numbers above are argmax **pixel** counts. The pipeline emits **candidates**
(debris probability > 0.40, 4-connected, ≥ 3 px). `eval/geographic_candidates.json`
re-scores the same six checkpoints on the same unseen tiles with no retraining.
Checkpoint hashes and normalisation are verified first, and the run aborts unless
it reproduces the published pixel counts exactly. It reproduced all six.

| Tile | PR-AUC (mean, min–max) | No-skill baseline (prevalence) | Candidate precision bound | Label fragments hit |
|---|---|---|---|---|
| 16PDC | **0.581** (0.507–0.703) | 0.0010 | 0.06–0.17 ≤ p ≤ 0.66–0.85 | 40% mean |
| 48PZC | **0.923** (0.912–0.931) | 0.0021 | 0.18–0.22 ≤ p ≤ 0.71–0.83 | 90% mean |

**PR-AUC is well above the no-skill line on both tiles.** The probability ranks
labelled debris above other labelled classes far better than chance, and this
doesn't depend on the 0.40 threshold. Compare it with the prevalence, not with 0.5.

**Candidate precision can only be bounded, not measured.** Most predicted
candidates touch **only unlabelled pixels** (for example 94 of 122 and 508 of 555
on 16PDC). MARIDA's class 0 means "not annotated", not "not debris", so those are
*unverifiable*, not false positives. The lower bound counts them all as wrong
and the upper bound excludes them. The truth lies in between and this data can't
narrow it.

**Object recall isn't a valid object metric here.** Of 16PDC's 105 labelled
debris components, **101 are smaller than 3 px (median 1 px)**, and on 48PZC 12
of 13 are. MARIDA debris labels are sparse pixel annotations, not object
outlines. The "label fragments hit" column counts fragments a candidate touched,
not debris items found. It must not be quoted as detected objects.

The same caveats as above apply: very low support (48PZC has 8 positive patches);
three seeds measure training variability, not label uncertainty; and this is
MARIDA patches without cloud masks or verification, not export accuracy.
Reproduce with `python scripts/eval_holdout_candidates.py --json eval/geographic_candidates.json`.


## FR-4 published-ranking comparison — September 23

`eval/river_rankings.json` compares all three existing real runs against the
Meijer 2021 emission prior. Method, published references, naming uncertainty and
external-validation requirements: [river attribution study](../docs/river-attribution-validation.md).

| Run | Attributed detections | Top source in regional top 5 | Top source in global top 1000 |
|---|---:|---:|---:|
| Honduras | 443 | 17 / 443 (3.84%) | 18 / 443 (4.06%) |
| Gonave | 65 | 13 / 65 (20.00%) | 13 / 65 (20.00%) |
| Puducherry | 6 | 6 / 6 (100%) | 6 / 6 (100%) |

**Consistency only, not accuracy:** the emission ranking is already an input.
An emission-only baseline achieves 100% regional top-k agreement trivially.
Annual source strength does not label individual debris origins. Coordinate and
emission matching avoids treating local names as independent truth. All 31,819
global records remain in the rank reference; 130 duplicate-coordinate records
are disclosed, not silently removed. No model or served output changed.
Independent attribution accuracy remains unmeasured.

## Why Puducherry verifies only 6 of 117 — September 29

Artefact: `eval/rejection_breakdown.json` (counts from the committed run
artefacts; no recomputation). Share of candidates each check disqualifies
(checks can co-occur):

| Check | Honduras (826) | Gonâve (247) | Puducherry (117) |
|---|---:|---:|---:|
| Cloud shadow / contamination | 20.6% | 36.8% | **64.1%** |
| Kelp / Sargassum | 20.1% | 43.7% | **3.4%** |
| Bright SWIR target | 5.4% | 1.6% | **35.9%** |
| Bright water surface | 3.5% | 2.8% | **29.9%** |
| Verified | 53.6% | 26.3% | **5.1%** |

The low Puducherry rate isn't explained by one check's threshold misbehaving in
unfamiliar water. **All 75 of its cloud-shadow rejections have cloud inside the
sampling window** (median 28% of the window), compared with 100 of 170 in
Honduras. The rejected windows are brighter (median 0.017) than the Caribbean
ones, so these are not dark coastal waters being mistaken for shadow. The
region's two usable scenes carried 17% and 32% scene cloud, per the STAC survey
noted in `config/regions.yaml`; the region's cloud limit had to be raised to 40%
to get any imagery at all. Kelp is nearly absent (4 candidates), as expected outside the Sargassum-affected
Caribbean. The bright-surface checks fire far more often, which fits glint,
whitecaps or turbidity in those scenes, but this is not confirmed.

**This explains why candidates were rejected, not whether the rejections were
right.** No local labels exist for Puducherry, so whether the Caribbean-fitted
thresholds transfer to Bay of Bengal water is **unmeasured**. The honest
reading is "cloudy acquisition, rejections dominated by cloud contamination",
not "the detector finds little here" and not "verification is miscalibrated".

```text
python scripts/eval_rejection_breakdown.py --json eval/rejection_breakdown.json
```

## Correction: detections on land, inland water, image edges and shorelines — November 7–8

**This supersedes every regional count above that predates it** (Honduras 826 /
443, Gonâve 247 / 65, and results computed from those runs). The MARIDA
benchmark results (verification precision 23.8% → 62.3%, CNN recall, strict
holdout PR-AUC, drift, temporal matching) are **not affected**: they score
labelled sea patches directly and never used the regional runs.

### How it was found

A recurrence analysis looked for places detected on many image dates. The most
persistent "sites" sat within 11–25 m of the same point on 9–18 dates over
months, which floating debris cannot do. On true-colour Sentinel-2 imagery, the
three most persistent were a lagoon and a pond on land (Gonâve) and the no-data
edge of an image swath (Honduras).

### How big it was

Every served detection was classified against its own source scene's SCL
classification at 20 m: *image edge* if no-data lay within 300 m; *inland* if
the water it sat on was not connected to open sea (cloud allowed to connect
water); otherwise *sea*.

| Region | Detections | Open sea | Land or inland water | Image edge |
|---|---:|---:|---:|---:|
| Gulf of Honduras | 826 | 416 (50%) | 327 (40%) | 83 (10%) |
| Gulf of Gonâve | 247 | 124 (50%) | 119 (48%) | 4 (2%) |
| Puducherry | 117 | 117 (100%) | 0 | 0 |

Verified sites were affected about as much: 208 of 443 in Honduras and 30 of 65
in Gonâve were inland or on land. A random sample of 8 "inland" detections was
checked on true-colour imagery: all 8 were on land or inland water (jungle
rivers, a riverbank, a pond behind a beach, a shoreline), and SCL classified 7
of the 8 centre pixels as vegetation. **One of the three dispatched sites in each
region's plan was inland** (Honduras rank 3, Gonâve rank 2).

### Cause

Ingest zeroes non-water pixels. That keeps the FDI at 0 on land, so the FDI
detector never fired there. The CNN detector (FR-1.4) does not behave that way:
it fires along the artificial edge between zeroed land and water, and its output
was only cloud-masked. Separately, SCL "water" includes rivers, lagoons and
ponds. The verification checks test for glint, foam, vegetation and cloud, not
for land, so they did not catch it.

### First fix (November 7): mask the output

`ghostnet.sea_mask.open_sea_mask` keeps SCL water connected to at least 25 km²
of water (cloud may connect water but does not count towards the area, so a
cloud bank over land joined to a lake cannot pass as sea), more than 300 m from
no-data. Both detectors apply it. All three regions were re-exported with their
original settings (CNN, the same checkpoints, 12 h drift steps; Honduras and
Gonâve strict with GFW, Puducherry with GFW unavailable). Every detection was
then open sea by the classifier above:

| Region (first fix, superseded) | Detections | Verified | Rejected | Plan top 3 |
|---|---:|---:|---:|---|
| Gulf of Honduras | 411 | 216 | 195 | 0.8410 / 0.8341 / 0.8318 |
| Gulf of Gonâve | 108 | 33 | 75 | 0.7212 / 0.5961 / 0.5908 |
| Puducherry | 117 | 6 | 111 | 0.6433 / 0.5895 / 0.5785 |

### Second finding (November 7): the CNN input itself

A visual review of the first-fix runs still showed persistent detections hugging
island and mainland shores, on water pixels connected to the sea. An A/B on two
scenes, same checkpoint and same open-sea output mask, counted detections within
40 m of land:

| Scene | Land-zeroed input (as exported) | Real reflectance |
|---|---|---|
| Gonâve 2020-11-29 | 3 detections, 3 against land | 0 detections |
| Honduras 2018-04-22 | 92 detections, 16 against land | 71 detections, 0 against land |

The CNN and the verification thresholds were trained and fitted on unmasked
MARIDA patches; it had never seen a zeroed land edge. The CNN path now reads real
reflectance (`water_only=False`) and keeps the open-sea mask on its output. The
FDI path still zeroes land, where the FDI is 0 by construction.

### Final re-export (November 8)

Same settings as above. These are the served runs:

| Region | Detections | Verified | Rejected | Plan |
|---|---:|---:|---:|---|
| Gulf of Honduras | **155** | **112** | 43 | 0.8410 / 0.8341 / 0.8318 (same three sites) |
| Gulf of Gonâve | **12** | **2** | 10 | 0.4285 / 0.2946 (two sites; capacity 3) |
| Puducherry | **6** | **3** | 3 | 0.5895 / 0.5785 / 0.5543 |

Checks on the final runs: IDs are unique and every detection has a verification
record; the classifier finds every detection on open sea; 6 of 173 lie within
40 m of SCL land. On true-colour imagery those 6 are one Gonâve beach on three
dates and one other Gonâve shoreline point (all 4 rejected by verification) and
one small Honduras islet on two dates (both verified; neither in the plan).
Recurrence: no position is detected on more than 3 dates within 100 m (the
Gonâve beach); before the fix the most persistent sat on 9–18 dates.

Re-run on the final exports: priority sensitivity (Honduras: top site changes in
4 / 24 variants, dispatched set in 6 / 24; Gonâve 0 and 0; Puducherry 0 and 0,
was 2), the rejection breakdown (Honduras kelp/Sargassum rejections 103 → 1,
bright SWIR target 41), and the river-ranking comparison (global top-1000
agreement 13 / 112 = 11.6% Honduras, 0 / 2 Gonâve, 3 / 3 Puducherry; still
consistency with an input, not accuracy).

In the A/B scene, detections away from land went from 76 to 71, but whole-run
counts fell much further (Honduras 411 → 155, Gonâve 108 → 12). Without labels
for these regions, that drop cannot be split into removed artefacts and lost
real detections. With 2 verified sites, Gonâve's plan is too small to support
any regional claim.

System ablation and latency, repeated on the final Honduras run
(`eval/ablation_system_open_sea.json`, `eval/latency_open_sea.json`; the
September 22 full-input artefacts stay as the historical record): top score
0.841 full, 0.9008 without verification, 0.591 without drift, 0.8511 without
vessels, unchanged without attribution (which removes all 112 attributions);
17.6 min end to end, 96.5% of it network ingest, cache state not controlled.

### Limits of the fix

The mask is a per-scene approximation from Sentinel-2's own classification,
not a coastline dataset. A lagoon with an open inlet counts as sea; very turbid
sea that SCL does not label as water is excluded; mixed shoreline pixels that
SCL labels water can still produce a detection (the 6 above). A fixed shoreline
buffer would remove them at the cost of real nearshore debris; it was not added.
No independent labels exist for these regions, so these counts are still not
accuracy figures.

```text
py -3.11 scripts/export_run.py --region <region> --detector cnn --checkpoint <checkpoint> --step-hours 12 [--allow-degraded]
py -3.11 scripts/eval_sensitivity.py webapp_data/gulf_of_honduras.run.json webapp_data/gulf_of_gonave.run.json webapp_data/puducherry_coast.run.json --json eval/priority_sensitivity.json
py -3.11 scripts/eval_rejection_breakdown.py --json eval/rejection_breakdown.json
py -3.11 scripts/eval_river_rankings.py --json eval/river_rankings.json
```
