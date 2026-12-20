import pytest

from app.core import method as m


@pytest.mark.parametrize("hazard,value,band", [
    ("flood", 0, 1), ("flood", 0.04, 1), ("flood", 0.05, 2), ("flood", 0.3, 3), ("flood", 0.75, 4), ("flood", 1.5, 5), ("flood", 9, 5),
    ("heat", 0, 1), ("heat", 1, 2), ("heat", 10, 3), ("heat", 30, 4), ("heat", 90, 5),
    ("cyclone", 0, 1), ("cyclone", 17.5, 2), ("cyclone", 33, 3), ("cyclone", 45, 4), ("cyclone", 58, 5),
    ("drought", 0.05, 1), ("drought", 0.1, 2), ("drought", 0.4, 4), ("drought", 0.8, 5),
])
def test_band_thresholds(hazard, value, band):
    assert m.band_of(hazard, value) == band


def test_missing_values_are_none():
    assert m.band_of("flood", None) is None
    assert m.band_of("flood", float("nan")) is None
    assert m.site_score(None, 1.0) is None
    assert m.overall_score({"flood": None, "heat": None}) is None


def test_drought_band_from_aqueduct_score():
    assert m.drought_band(0.5) == 1 and m.drought_band(1.0) == 2 and m.drought_band(3.9) == 4 and m.drought_band(4.0) == 5
    assert m.drought_band(None) is None


def test_site_score_formula_and_clamp():
    assert m.site_score(1, 1.5) == 1.0           # band 1 never raises the score
    assert m.site_score(4, 1.0) == 4.0
    assert m.site_score(4, 1.3) == 4.9            # worked example on the Methodology page
    assert m.site_score(5, 1.5) == 5.0            # clipped at 5
    assert m.site_score(3, 0.5) == 2.0


def test_overall_is_weighted_max_and_mean():
    # 0.6 * max + 0.4 * mean
    assert m.overall_score({"a": 5.0, "b": 1.0, "c": 1.0, "d": 1.0}) == round(0.6 * 5 + 0.4 * 2, 2)
    assert m.overall_score({"a": 3.0}) == 3.0
    assert m.overall_score({"a": 2.0, "b": None}) == 2.0


@pytest.mark.parametrize("score,level", [(1.0, 1), (1.49, 1), (1.5, 2), (2.5, 3), (4.49, 4), (4.5, 5), (5.0, 5), (None, None)])
def test_level_rounds_half_up(score, level):
    assert m.to_level(score) == level


def test_vulnerability_table_is_complete_and_in_range():
    for asset in m.ASSET_TYPES:
        row = m.VULNERABILITY[asset]
        assert set(row) == set(m.HAZARD_META)
        assert all(0.5 <= v <= 1.5 for v in row.values())


def test_asset_aliases():
    assert m.normalise_asset("Data Center") == "data_centre"
    assert m.normalise_asset("  FACTORY ") == "factory"
    assert m.normalise_asset("spaceship") is None


def test_keys_and_sources_documented():
    assert m.KEYS[0] == "baseline" and len(m.KEYS) == 5
    assert all(k in m.key_label(k).lower() or m.key_label(k) for k in m.KEYS)
    assert all(s["status"] in {"checked", "to_confirm", "planned"} for s in m.DATA_SOURCES)
