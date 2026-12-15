# NutriScan-AI Explainable Health Scoring Formula (`NutriScan-FSA-NOVA v1.0`)

## 1. Design Goals

Unlike black-box AI chatbots that return unrepeatable numbers or guess missing fields, NutriScan-AI computes a **deterministic, reproducible, and transparent 0–100 health score** (`src/engine/healthScoringEngine.ts`) strictly from available per-100g/100ml nutrient values and ingredient/additive composition.

- **Reproducibility**: Identical inputs always yield identical score, letter grade (`A+` to `E`), risk level, and itemized explanation lines.
- **Transparency**: Every added or deducted point is returned to the UI (`scoreBreakdown`) and displayed on the Result page.
- **Completeness Honesty**: Missing fields remain `null` (`"Not listed"` in the UI), reducing `completeness.percent` rather than being invented.

---

## 2. Mathematical Specification

Starting from a neutral baseline of **70 points**:

$$\text{Score} = \text{clamp}\big(\text{Base} - N_{\text{risk}} + P_{\text{nutrient}} - A_{\text{additive}},\, 0,\, 100\big)$$

Where:
- $\text{Base} = 70$
- $N_{\text{risk}} = \text{SugarPenalty} + \text{SatFatPenalty} + \text{SaltPenalty} + \text{CaloriePenalty}$
- $P_{\text{nutrient}} = \text{ProteinBonus} + \text{FiberBonus} + \text{WholeFoodBonus}$
- $A_{\text{additive}} = \min\big(18,\, 4 \cdot C_{\text{high}} + \text{round}(1.5 \cdot C_{\text{moderate}})\big)$

### 2.1 Risk Nutrient Deductions (per 100g / 100ml)

| Nutrient | Tier 1 | Tier 2 | Tier 3 | Tier 4 |
| :--- | :--- | :--- | :--- | :--- |
| **Sugar (g)** | `> 5g` (-7) | `> 12.5g` (-14) | `> 20g` (-20) | `> 30g` (-25) |
| **Saturated Fat (g)** | `> 1.5g` (-2) | `> 3.5g` (-6) | `> 7g` (-11) | `> 12g` (-15) |
| **Salt (g)** | `> 0.3g` (-2) | `> 0.6g` (-5) | `> 1.2g` (-10) | `> 2.0g` (-15) |
| **Calories (kcal)** | `> 280` (-4) | `> 400` (-8) | `> 500` (-12) | — |

### 2.2 Positive Nutritional & Whole-Food Bonuses

| Nutrient / Signal | Tier 1 | Tier 2 | Tier 3 |
| :--- | :--- | :--- | :--- |
| **Protein (g)** | `>= 4g` (+5) | `>= 8g` (+10) | `>= 12g` (+14) |
| **Dietary Fiber (g)** | `>= 2g` (+5) | `>= 4.5g` (+10) | `>= 8g` (+14) |
| **Whole-Food Bonus** | +4 per matched whole-food ingredient (max +8) when `high_concern` additives = 0 | — | — |

### 2.3 Additive & Ultra-Processing Penalty

Using the curated reference dictionary (`src/data/ingredientDatabase.ts`, 40+ additives/E-numbers & whole-food entries):
- **High-concern additives** (e.g., synthetic azo dyes E102/E110/E129, aspartame E951, sodium nitrite E250, potassium bromate E924): `-4 pts` each.
- **Moderate-caution additives** (e.g., E211 sodium benzoate, E621 MSG, E320/E321, palm oil): `-1.5 pts` each.
- Unrecognized ingredients are explicitly tagged **`unclassified`** and **never penalized or falsely labeled toxic**.

---

## 3. Grade & Risk Mapping

| Score Range | Letter Grade | Risk Classification |
| :--- | :--- | :--- |
| `90 – 100` | `A+` | Very Healthy |
| `80 – 89` | `A` | Very Healthy |
| `75 – 79` | `A` | Healthy |
| `60 – 74` | `B` | Healthy |
| `45 – 59` | `C` | Moderate |
| `30 – 44` | `D` | Unhealthy |
| `0 – 29` | `E` | Avoid Frequently |

*Note*: Personal Allergy Alerts (`userAllergies` matching declared allergens or ingredient substrings) trigger a separate **red Personal Allergy Alert Banner** on `ResultPage` and **never corrupt the general nutritional base score** of the product.
