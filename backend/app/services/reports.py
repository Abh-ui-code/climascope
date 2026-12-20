"""PDF (IFRS S2-shaped) and Excel exports."""
from __future__ import annotations

import io
import re
from datetime import date

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import method as M
from app.models import Portfolio, Score, Site
from app.services import rollup

LEVEL_COL = {1: "#3b9d8f", 2: "#a3c653", 3: "#f2c14e", 4: "#e8833a", 5: "#c4343e"}
LEVEL_FILL = {k: v.lstrip("#") for k, v in LEVEL_COL.items()}
INK, MUTED, BRAND = "#0f2a2e", "#5b6b70", "#0e7c86"


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "portfolio"


def _lv(score: float | None) -> int | None:
    return M.to_level(score)


def _fmt(x, nd=1, suffix=""):
    return "–" if x is None else f"{x:.{nd}f}{suffix}"


def _pct(x):
    return "–" if x is None else f"{x*100:.0f}%"


def _money(x):
    if not x:
        return "–"
    for div, u in ((1e9, "bn"), (1e6, "m"), (1e3, "k")):
        if x >= div:
            return f"{x/div:,.1f}{u}"
    return f"{x:,.0f}"


# ------------------------------------------------------------------------------------------- PDF
def build_pdf(db: Session, pf: Portfolio) -> bytes:
    base = getSampleStyleSheet()
    H1 = ParagraphStyle("H1", parent=base["Heading1"], fontName="Helvetica-Bold", fontSize=18, textColor=colors.HexColor(INK), spaceAfter=6)
    H2 = ParagraphStyle("H2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=12.5, textColor=colors.HexColor(BRAND), spaceBefore=12, spaceAfter=5)
    P = ParagraphStyle("P", parent=base["BodyText"], fontName="Helvetica", fontSize=9, leading=12.5, textColor=colors.HexColor(INK))
    SM = ParagraphStyle("SM", parent=P, fontSize=7.5, leading=10, textColor=colors.HexColor(MUTED))
    CELL = ParagraphStyle("CELL", parent=P, fontSize=8, leading=10)
    s_top = rollup.summary(db, pf.id, "ssp585_2050")
    s_mod = rollup.summary(db, pf.id, "ssp245_2050")
    s_base = rollup.summary(db, pf.id, M.BASELINE)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title=f"{pf.name}: physical climate risk", author="ClimaScope")

    def footer(c, d):
        c.saveState()
        c.setFont("Helvetica", 7)
        c.setFillColor(colors.HexColor(MUTED))
        c.drawString(16 * mm, 9 * mm, f"ClimaScope · method v{M.METHOD_VERSION} · {pf.name}")
        c.drawRightString(A4[0] - 16 * mm, 9 * mm, f"Page {d.page}")
        c.restoreState()

    story: list = []
    story += [Paragraph("Physical climate risk assessment", H1),
              Paragraph(f"<b>{pf.entity or pf.name}</b> · portfolio “{pf.name}” · prepared {date.today():%d %B %Y}", P),
              Paragraph("Structured to support IFRS S2 (ISSB) disclosure of climate-related physical risks.", SM), Spacer(1, 8)]

    kp = [["Sites assessed", "Portfolio value", "Overall score · baseline", "Overall score · SSP5-8.5 2050", "Sites vulnerable* · SSP5-8.5 2050"],
          [str(s_top["assessed"]), _money(s_top.get("total_value")), _fmt((s_base.get("overall") or {}).get("avg_score"), 1) + " / 5",
           _fmt((s_top.get("overall") or {}).get("avg_score"), 1) + " / 5", f"{(s_top.get('any_vulnerable') or {}).get('count', 0)} ({_pct((s_top.get('any_vulnerable') or {}).get('share_sites'))})"]]
    t = Table(kp, colWidths=[34 * mm] * 5)
    t.setStyle(TableStyle([("FONT", (0, 0), (-1, 0), "Helvetica", 7), ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor(MUTED)),
                           ("FONT", (0, 1), (-1, 1), "Helvetica-Bold", 13), ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#d5dfe1")),
                           ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d5dfe1")), ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f4f8f8")),
                           ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    story += [t, Paragraph("* vulnerable = a site scored 4 or 5 on at least one hazard.", SM)]

    # headline
    worst = max(s_top.get("hazards", []), key=lambda h: h["avg_score"] or 0, default=None)
    if worst:
        d = (s_top["overall"]["delta"] or 0)
        story += [Spacer(1, 6), Paragraph(
            f"Under SSP5-8.5 by 2050 the portfolio's overall physical-risk score is <b>{_fmt(s_top['overall']['avg_score'])}</b> "
            f"({'up' if d >= 0 else 'down'} {abs(d):.1f} from baseline). The highest-scoring hazard is <b>{worst['label'].lower()}</b> "
            f"({_fmt(worst['avg_score'])}). {(s_top['any_vulnerable'] or {})['count']} of {s_top['assessed']} sites "
            f"({_pct(s_top['any_vulnerable']['share_sites'])}), holding {_pct(s_top['any_vulnerable']['share_value'])} of asset value, score 4 or 5 on at least one hazard.", P)]

    # scenario comparison
    story += [Paragraph("1. Scenario analysis: time horizons and climate resilience", H2),
              Paragraph("Value-weighted mean score (1 low – 5 very high) per hazard across the baseline and both scenarios (IFRS S2 ¶22).", SM)]
    head = ["Hazard", "Baseline", "SSP2-4.5\n2030", "SSP2-4.5\n2050", "SSP5-8.5\n2030", "SSP5-8.5\n2050"]
    rows = [head]
    tr = s_top.get("trend", {})
    for hz in ["overall", *M.HAZARDS]:
        if hz not in tr:
            continue
        rows.append([("Overall" if hz == "overall" else M.HAZARD_META[hz]["label"])] + [_fmt((tr[hz].get(k) or {}).get("score")) for k in M.KEYS])
    story.append(_scored_table(rows, [38 * mm] + [28 * mm] * 5))

    # vulnerable assets
    story += [Paragraph("2. Assets vulnerable to physical risk (cross-industry metric)", H2),
              Paragraph("Number and share of sites and of asset value scoring 4 or 5, for each hazard (IFRS S2 ¶29(b)).", SM)]
    rows = [["Hazard", "Kind", "Sites (SSP2-4.5 2050)", "Sites (SSP5-8.5 2050)", "% value (SSP5-8.5 2050)"]]
    mod = {h["hazard"]: h for h in s_mod.get("hazards", [])}
    for h in s_top.get("hazards", []):
        m = mod.get(h["hazard"], {}).get("vulnerable", {})
        rows.append([h["label"], h["kind"], f"{m.get('count', 0)} ({_pct(m.get('share_sites'))})",
                     f"{h['vulnerable']['count']} ({_pct(h['vulnerable']['share_sites'])})", _pct(h["vulnerable"]["share_value"])])
    a, am = s_top["any_vulnerable"], s_mod.get("any_vulnerable", {})
    rows.append(["Any hazard", "-", f"{am.get('count', 0)} ({_pct(am.get('share_sites'))})", f"{a['count']} ({_pct(a['share_sites'])})", _pct(a["share_value"])])
    story.append(_plain_table(rows, [38 * mm, 28 * mm, 42 * mm, 42 * mm, 32 * mm], CELL))

    # concentration
    story += [Paragraph("3. Concentration of risk", H2), Paragraph("Value-weighted overall score (SSP5-8.5, 2050) by country and by asset type.", SM)]
    rows = [["Country", "Sites", "% of value", "Overall", *[M.HAZARD_META[h]["label"] for h in M.HAZARDS]]]
    for r in s_top.get("by_country", [])[:12]:
        rows.append([r["name"], r["sites"], _pct(r["value_share"]), _fmt(r["overall"]), *[_fmt(r["hazards"].get(h)) for h in M.HAZARDS]])
    story.append(_scored_table(rows, [34 * mm, 14 * mm, 20 * mm, 18 * mm, 20 * mm, 22 * mm, 22 * mm, 24 * mm], first_cols=3))
    story.append(Spacer(1, 6))
    rows = [["Asset type", "Sites", "% of value", "Overall", *[M.HAZARD_META[h]["label"] for h in M.HAZARDS]]]
    for r in s_top.get("by_asset_type", []):
        rows.append([M.ASSET_TYPES.get(r["name"], r["name"]), r["sites"], _pct(r["value_share"]), _fmt(r["overall"]), *[_fmt(r["hazards"].get(h)) for h in M.HAZARDS]])
    story.append(_scored_table(rows, [34 * mm, 14 * mm, 20 * mm, 18 * mm, 20 * mm, 22 * mm, 22 * mm, 24 * mm], first_cols=3))

    # top sites
    story += [PageBreak(), Paragraph("4. Highest-risk sites (SSP5-8.5, 2050)", H2)]
    sites = db.scalars(select(Site).where(Site.portfolio_id == pf.id)).all()
    sc = {(r.site_id, r.hazard): r for r in db.scalars(select(Score).where(Score.portfolio_id == pf.id, Score.key == "ssp585_2050"))}
    ranked = sorted([s for s in sites if (s.id, "overall") in sc], key=lambda s: -(sc[(s.id, "overall")].score or 0))[:20]
    rows = [["Site", "Country", "Asset", "Overall", *[M.HAZARD_META[h]["label"] for h in M.HAZARDS]]]
    for s in ranked:
        rows.append([Paragraph(s.name, CELL), s.country or "–", M.ASSET_TYPES.get(s.asset_type, s.asset_type).split(" /")[0],
                     _fmt(sc[(s.id, "overall")].score), *[_fmt(sc[(s.id, h)].score if (s.id, h) in sc else None) for h in M.HAZARDS]])
    story.append(_scored_table(rows, [46 * mm, 26 * mm, 22 * mm, 16 * mm, 16 * mm, 16 * mm, 16 * mm, 16 * mm], first_cols=3))

    # IFRS mapping
    story += [Paragraph("5. IFRS S2 requirement mapping", H2)]
    rows = [["IFRS S2 requirement", "What this assessment provides"]] + [[Paragraph(r["requirement"], CELL), Paragraph(r["provides"], CELL)] for r in M.IFRS_S2]
    story.append(_plain_table(rows, [75 * mm, 100 * mm], CELL))

    # method note
    story += [PageBreak(), Paragraph("Method note", H1), Paragraph(
        f"Version {M.METHOD_VERSION}. Each site is scored from 1 (low) to 5 (very high) per hazard, scenario and year from three parts: "
        "<b>hazard</b> (intensity at the site, banded 1–5 against fixed global thresholds), <b>vulnerability</b> (multiplier 0.5–1.5 by asset type and hazard) "
        "and <b>exposure</b> (share of portfolio value, used to weight roll-ups). Score = 1 + (band − 1) × vulnerability, kept within 1–5. "
        f"Overall = {M.OVERALL_MAX_WEIGHT} × worst hazard + {1 - M.OVERALL_MAX_WEIGHT:.1f} × mean of hazards. Low / middle / high values are the spread across the climate models in each layer.", P),
        Paragraph("Hazard thresholds", H2)]
    rows = [["Hazard", "Metric", "Band 1", "Band 2", "Band 3", "Band 4", "Band 5"]]
    for h in M.HAZARDS:
        m = M.HAZARD_META[h]
        rows.append([Paragraph(m["label"], CELL), Paragraph(m["metric"], CELL), *[Paragraph(b, CELL) for b in m["bands"]]])
    story.append(_plain_table(rows, [24 * mm, 36 * mm, *[23 * mm] * 5], CELL))
    story.append(Paragraph("Vulnerability multipliers (expert-set assumption)", H2))
    rows = [["Asset type", *[M.HAZARD_META[h]["label"] for h in M.HAZARDS]]] + [[M.ASSET_TYPES[a], *[f"{M.VULNERABILITY[a][h]:.1f}" for h in M.HAZARDS]] for a in M.ASSET_TYPES]
    story.append(_plain_table(rows, [50 * mm, 30 * mm, 30 * mm, 30 * mm, 30 * mm], CELL))
    story.append(Paragraph("Limitations", H2))
    story += [Paragraph(f"• {x}", P) for x in M.KNOWN_LIMITATIONS]
    story.append(Paragraph("Data sources and attribution", H2))
    today = f"{date.today():%d %B %Y}"
    for s in M.DATA_SOURCES:
        if s["status"] != "planned":
            story.append(Paragraph(f"• <b>{s['name']}</b> ({s['licence']}): {s['attribution'].format(date=today)}", SM))
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()


def _plain_table(rows, widths, style) -> Table:
    data = [[Paragraph(str(c), style) if not hasattr(c, "wrap") else c for c in r] for r in rows]
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(BRAND)), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                           ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d5dfe1")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                           ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f6f9f9")]),
                           ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    for c in range(len(rows[0])):  # header text in white
        if hasattr(data[0][c], "style"):
            data[0][c].style = ParagraphStyle("hdr", parent=style, textColor=colors.white, fontName="Helvetica-Bold")
    return t


def _scored_table(rows, widths, first_cols: int = 1) -> Table:
    """Table whose numeric score cells are tinted by risk level."""
    data = [[c if hasattr(c, "wrap") else str(c) for c in r] for r in rows]
    t = Table(data, colWidths=widths, repeatRows=1)
    style = [("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 8), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(BRAND)), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
             ("FONT", (0, 1), (-1, -1), "Helvetica", 8), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d5dfe1")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
             ("ALIGN", (first_cols if first_cols > 1 else 1, 1), (-1, -1), "CENTER"), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    for r, row in enumerate(rows[1:], start=1):
        for c, v in enumerate(row):
            if c >= first_cols and isinstance(v, str):
                try:
                    lv = _lv(float(v))
                except ValueError:
                    continue
                style += [("BACKGROUND", (c, r), (c, r), colors.HexColor(LEVEL_COL[lv])),
                          ("TEXTCOLOR", (c, r), (c, r), colors.white if lv in (1, 4, 5) else colors.HexColor(INK))]
    t.setStyle(TableStyle(style))
    return t


# ------------------------------------------------------------------------------------------- Excel
HDR = PatternFill("solid", fgColor="0E7C86")


def _sheet(ws, header: list[str], rows: list[list], widths: list[int] | None = None) -> None:
    ws.append(header)
    for c in ws[1]:
        c.font, c.fill, c.alignment = Font(bold=True, color="FFFFFF"), HDR, Alignment(vertical="center", wrap_text=True)
    for r in rows:
        ws.append(r)
    ws.freeze_panes = "A2"
    for i, h in enumerate(header, start=1):
        ws.column_dimensions[get_column_letter(i)].width = (widths[i - 1] if widths else max(11, min(34, len(str(h)) + 4)))


def _tint(ws, first_col: int, last_col: int) -> None:
    for row in ws.iter_rows(min_row=2, min_col=first_col, max_col=last_col):
        for c in row:
            if isinstance(c.value, (int, float)):
                c.fill = PatternFill("solid", fgColor=LEVEL_FILL[_lv(c.value)])
                c.number_format = "0.0"
                c.alignment = Alignment(horizontal="center")


def build_xlsx(db: Session, pf: Portfolio) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    s = rollup.summary(db, pf.id, "ssp585_2050")
    ws.append(["ClimaScope physical climate risk assessment"]); ws["A1"].font = Font(bold=True, size=14)
    for k, v in [("Portfolio", pf.name), ("Reporting entity", pf.entity or "–"), ("Prepared", f"{date.today():%Y-%m-%d}"), ("Method version", M.METHOD_VERSION),
                 ("Sites assessed", s["assessed"]), ("Portfolio value", s.get("total_value") or "–"),
                 ("Overall score, baseline", (rollup.summary(db, pf.id, M.BASELINE).get("overall") or {}).get("avg_score")),
                 ("Overall score, SSP5-8.5 2050", (s.get("overall") or {}).get("avg_score")),
                 ("Sites vulnerable (any hazard, SSP5-8.5 2050)", (s.get("any_vulnerable") or {}).get("count"))]:
        ws.append([k, v])
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 44, 30
    ws.append([]); ws.append(["Weighted mean score by hazard and scenario"]); ws.cell(ws.max_row, 1).font = Font(bold=True)
    ws.append(["Hazard", *[M.key_label(k) for k in M.KEYS]])
    for c in ws[ws.max_row]:
        c.font, c.fill = Font(bold=True, color="FFFFFF"), HDR
    start = ws.max_row + 1
    for hz in ["overall", *M.HAZARDS]:
        t = s.get("trend", {}).get(hz)
        if t:
            ws.append(["Overall" if hz == "overall" else M.HAZARD_META[hz]["label"], *[(t.get(k) or {}).get("score") for k in M.KEYS]])
    for col in "CDEF":
        ws.column_dimensions[col].width = 20
    _tint(ws, 2, 6) if False else None
    for row in ws.iter_rows(min_row=start, max_row=ws.max_row, min_col=2, max_col=6):
        for c in row:
            if isinstance(c.value, (int, float)):
                c.fill, c.number_format, c.alignment = PatternFill("solid", fgColor=LEVEL_FILL[_lv(c.value)]), "0.0", Alignment(horizontal="center")

    # sites ---------------------------------------------------------------------------------
    sites = db.scalars(select(Site).where(Site.portfolio_id == pf.id).order_by(Site.id)).all()
    scores = db.scalars(select(Score).where(Score.portfolio_id == pf.id)).all()
    by = {(r.site_id, r.key, r.hazard): r for r in scores}
    hz_all = ["overall", *M.HAZARDS]
    header = ["Site", "Address", "Country", "Region", "Asset type", "Value", "Latitude", "Longitude", "Geocoding", *[f"{h} · {M.key_label(k)}" for k in M.KEYS for h in hz_all]]
    rows = []
    for st in sites:
        rows.append([st.name, st.address, st.country, st.region, M.ASSET_TYPES.get(st.asset_type, st.asset_type), st.value, st.lat, st.lon,
                     f"{st.geo_source}/{st.geo_precision}", *[(by.get((st.id, k, h)).score if by.get((st.id, k, h)) else None) for k in M.KEYS for h in hz_all]])
    w2 = wb.create_sheet("Sites")
    _sheet(w2, header, rows, [30, 30, 16, 16, 18, 14, 10, 10, 16] + [13] * (len(header) - 9))
    _tint(w2, 10, len(header))
    w2.row_dimensions[1].height = 42

    # long scores ------------------------------------------------------------------------------
    w3 = wb.create_sheet("Scores (long)")
    names = {st.id: st.name for st in sites}
    _sheet(w3, ["Site", "Scenario / time", "Hazard", "Metric (mid)", "Score low", "Score mid", "Score high", "Level"],
           [[names[r.site_id], M.key_label(r.key), r.hazard, r.metric, r.score_low, r.score, r.score_high, r.level] for r in scores if r.site_id in names],
           [30, 24, 12, 12, 11, 11, 11, 8])

    # roll-ups ----------------------------------------------------------------------------------
    w4 = wb.create_sheet("Roll-ups (SSP5-8.5 2050)")
    hdr = ["Group", "Name", "Sites", "% of value", "Overall", *[M.HAZARD_META[h]["label"] for h in M.HAZARDS]]
    rr = [["Country", r["name"], r["sites"], r["value_share"], r["overall"], *[r["hazards"].get(h) for h in M.HAZARDS]] for r in s.get("by_country", [])]
    rr += [["Asset type", M.ASSET_TYPES.get(r["name"], r["name"]), r["sites"], r["value_share"], r["overall"], *[r["hazards"].get(h) for h in M.HAZARDS]] for r in s.get("by_asset_type", [])]
    _sheet(w4, hdr, rr, [14, 28, 8, 12, 10, 14, 14, 16, 22])
    _tint(w4, 5, 9)
    for row in w4.iter_rows(min_row=2, min_col=4, max_col=4):
        for c in row:
            c.number_format = "0%"

    # IFRS ----------------------------------------------------------------------------------------
    w5 = wb.create_sheet("IFRS S2")
    rows5 = [[r["requirement"], r["provides"]] for r in M.IFRS_S2]
    _sheet(w5, ["IFRS S2 requirement", "What this assessment provides"], rows5, [70, 90])
    w5.append([]); w5.append(["Assets vulnerable to physical risk (score 4 or 5)"]); w5.cell(w5.max_row, 1).font = Font(bold=True)
    for k in ("ssp245_2050", "ssp585_2050"):
        sk = rollup.summary(db, pf.id, k)
        for h in sk.get("hazards", []):
            w5.append([f"{M.key_label(k)} · {h['label']}", f"{h['vulnerable']['count']} sites ({h['vulnerable']['share_sites']*100:.0f}% of sites, {h['vulnerable']['share_value']*100:.0f}% of value)"])
        av = sk.get("any_vulnerable", {})
        w5.append([f"{M.key_label(k)} · any hazard", f"{av.get('count')} sites ({av.get('share_sites', 0)*100:.0f}% of sites, {av.get('share_value', 0)*100:.0f}% of value)"])
    for row in w5.iter_rows():
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")

    # method ----------------------------------------------------------------------------------------
    w6 = wb.create_sheet("Method")
    w6.append(["Method version", M.METHOD_VERSION]); w6.append([])
    w6.append(["Hazard", "Metric", "Band 1", "Band 2", "Band 3", "Band 4", "Band 5"])
    for c in w6[w6.max_row]:
        c.font, c.fill = Font(bold=True, color="FFFFFF"), HDR
    for h in M.HAZARDS:
        w6.append([M.HAZARD_META[h]["label"], M.HAZARD_META[h]["metric"], *M.HAZARD_META[h]["bands"]])
    w6.append([]); w6.append(["Asset type", *[M.HAZARD_META[h]["label"] for h in M.HAZARDS]])
    for c in w6[w6.max_row]:
        c.font, c.fill = Font(bold=True, color="FFFFFF"), HDR
    for a, v in M.VULNERABILITY.items():
        w6.append([M.ASSET_TYPES[a], *[v[h] for h in M.HAZARDS]])
    w6.append([]); w6.append(["Limitations"]); w6.cell(w6.max_row, 1).font = Font(bold=True)
    for x in M.KNOWN_LIMITATIONS:
        w6.append([x])
    w6.append([]); w6.append(["Data sources and attribution"]); w6.cell(w6.max_row, 1).font = Font(bold=True)
    for d in M.DATA_SOURCES:
        if d["status"] != "planned":
            w6.append([d["name"], d["licence"], d["attribution"].format(date=f"{date.today():%d %B %Y}")])
    for i, w in enumerate([34, 40, 24, 24, 24, 24, 24], start=1):
        w6.column_dimensions[get_column_letter(i)].width = w
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
