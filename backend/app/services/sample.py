"""A ready-made demo portfolio so a new user can see results in one click."""
from __future__ import annotations

from app.models import Site

# name, address/country, lat, lon, asset_type, value (USD m)
SAMPLE = [
    ("Mumbai Assembly Plant", "Mumbai, India", 19.1136, 72.8697, "factory", 42),
    ("Chennai Data Centre", "Chennai, India", 13.0827, 80.2707, "data_centre", 95),
    ("Kolkata Distribution Hub", "Kolkata, India", 22.5726, 88.3639, "warehouse", 18),
    ("Delhi Head Office", "Delhi, India", 28.6139, 77.2090, "office", 30),
    ("Punjab Agri Estate", "Ludhiana, India", 30.9010, 75.8573, "farm", 12),
    ("Dhaka Garment Factory", "Dhaka, Bangladesh", 23.8103, 90.4125, "factory", 22),
    ("Karachi Port Warehouse", "Karachi, Pakistan", 24.8607, 67.0011, "warehouse", 16),
    ("Rotterdam Logistics Hub", "Rotterdam, Netherlands", 51.9244, 4.4777, "warehouse", 55),
    ("Amsterdam Retail Store", "Amsterdam, Netherlands", 52.3676, 4.9041, "retail", 9),
    ("Cologne Plant", "Cologne, Germany", 50.9375, 6.9603, "factory", 38),
    ("London Head Office", "London, United Kingdom", 51.5072, -0.1276, "office", 70),
    ("Paris Flagship Store", "Paris, France", 48.8566, 2.3522, "retail", 24),
    ("Madrid Distribution Centre", "Madrid, Spain", 40.4168, -3.7038, "warehouse", 21),
    ("Seville Solar Farm Office", "Seville, Spain", 37.3891, -5.9845, "farm", 14),
    ("Houston Petrochemical Plant", "Houston, United States", 29.7604, -95.3698, "factory", 120),
    ("Miami Retail Centre", "Miami, United States", 25.7617, -80.1918, "retail", 34),
    ("New Orleans Warehouse", "New Orleans, United States", 29.9511, -90.0715, "warehouse", 26),
    ("Phoenix Data Centre", "Phoenix, United States", 33.4484, -112.0740, "data_centre", 140),
    ("Fresno Almond Orchard", "Fresno, United States", 36.7378, -119.7871, "farm", 17),
    ("Mexico City Office", "Mexico City, Mexico", 19.4326, -99.1332, "office", 19),
    ("Sao Paulo Factory", "Sao Paulo, Brazil", -23.5505, -46.6333, "factory", 48),
    ("Manaus Plantation", "Manaus, Brazil", -3.1190, -60.0217, "farm", 11),
    ("Lagos Retail Hub", "Lagos, Nigeria", 6.5244, 3.3792, "retail", 13),
    ("Cairo Distribution Hub", "Cairo, Egypt", 30.0444, 31.2357, "warehouse", 15),
    ("Nairobi Regional Office", "Nairobi, Kenya", -1.2921, 36.8219, "office", 8),
    ("Johannesburg Mine Office", "Johannesburg, South Africa", -26.2041, 28.0473, "office", 20),
    ("Dubai Data Centre", "Dubai, United Arab Emirates", 25.2048, 55.2708, "data_centre", 110),
    ("Riyadh Warehouse", "Riyadh, Saudi Arabia", 24.7136, 46.6753, "warehouse", 28),
    ("Singapore Regional HQ", "Singapore", 1.3521, 103.8198, "office", 85),
    ("Bangkok Assembly Plant", "Bangkok, Thailand", 13.7563, 100.5018, "factory", 36),
    ("Ho Chi Minh Warehouse", "Ho Chi Minh City, Vietnam", 10.8231, 106.6297, "warehouse", 19),
    ("Jakarta Retail Store", "Jakarta, Indonesia", -6.2088, 106.8456, "retail", 12),
    ("Manila Back Office", "Manila, Philippines", 14.5995, 120.9842, "office", 16),
    ("Shanghai Electronics Plant", "Shanghai, China", 31.2304, 121.4737, "factory", 150),
    ("Shenzhen Data Centre", "Shenzhen, China", 22.5431, 114.0579, "data_centre", 130),
    ("Guangzhou Distribution Hub", "Guangzhou, China", 23.1291, 113.2644, "warehouse", 44),
    ("Tokyo Head Office", "Tokyo, Japan", 35.6762, 139.6503, "office", 160),
    ("Osaka Plant", "Osaka, Japan", 34.6937, 135.5023, "factory", 75),
    ("Seoul Retail Store", "Seoul, South Korea", 37.5665, 126.9780, "retail", 27),
    ("Sydney Office", "Sydney, Australia", -33.8688, 151.2093, "office", 52),
    ("Brisbane Warehouse", "Brisbane, Australia", -27.4698, 153.0251, "warehouse", 23),
    ("Darwin Cattle Station", "Darwin, Australia", -12.4634, 130.8456, "farm", 10),
]


def sample_sites() -> list[Site]:
    out = []
    for i, (name, addr, lat, lon, asset, val) in enumerate(SAMPLE, start=2):
        out.append(Site(row_num=i, name=name, address=addr, lat=lat, lon=lon, asset_type=asset, value=val * 1_000_000.0,
                        geo_source="input", geo_precision="exact", geo_status="ok"))
    return out
