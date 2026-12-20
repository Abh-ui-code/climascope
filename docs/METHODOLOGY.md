# Methodology (method version 1.0.0)

The authoritative values live in `backend/app/core/method.py`; the website's Methodology page is generated from it.

## Score
1. **Hazard band (1–5)** from fixed global thresholds:

| Hazard | Metric | Band cut-offs (1→5) |
|---|---|---|
| Flood | 1-in-100-yr depth (m), river + coastal, worst cell within ~2 km | 0.05 · 0.3 · 0.75 · 1.5 |
| Extreme heat | days per year above 35 °C | 1 · 10 · 30 · 90 |
| Tropical cyclone | 1-in-100-yr 10-min sustained wind (m/s) | 17.5 · 33 · 45 · 58 |
| Drought & water stress | water stress (withdrawals ÷ supply); band = max(stress band, drought-risk band) | 0.1 · 0.2 · 0.4 · 0.8; drought score cut at 1/2/3/4 |

2. **Site score** = `clip(1 + (band − 1) × V, 1, 5)`; V is 0.5–1.5 by asset type and hazard.
3. **Overall** = `0.6 × worst hazard + 0.4 × mean of hazards`. The displayed level is the score rounded half up.
4. **Exposure** = the site's share of portfolio value (equal weights if no values; a missing value gets the mean). Roll-ups are value-weighted means.
5. **Vulnerable** = level 4 or 5. **Change** = score(scenario) − score(baseline). **Range** = low/mid/high across climate models.

Polygons: flood takes the worst cell inside the area; other layers take the area-weighted or maximum value as documented per hazard.

## Limitations
- Global resolution (about 1–25 km); local defences, drainage and elevation detail are not modelled. Flood depths are undefended.
- **SSP2-4.5 flood** uses Aqueduct RCP4.5; **SSP5-8.5** uses RCP8.5 (closest available pairing).
- **SSP2-4.5 water stress** uses Aqueduct "business as usual" (SSP3-RCP7.0) as the nearest published scenario.
- **Cyclone**: STORM future tracks exist for one high-emission period; the SSP2-4.5 values are a 50/50 blend of present and future. Ex-tropical cyclones (e.g. northern Europe) are under-represented.
- **Heat**: one year per model and horizon (3 models), so interannual noise is visible in the range.
- Vulnerability multipliers are an expert assumption, versioned with the method and open to calibration.
- Supports, but does not replace, an entity's own IFRS S2 assessment.

## Versioning
`METHOD_VERSION` is stored on each portfolio and printed on every report. Changing a threshold or multiplier bumps it; old
results keep the version they were produced with and can be re-run explicitly.
