"""Build the 34-province classroom map from js/vn-map-data.js (Shapely 2.x)."""

import json
from pathlib import Path
import re

from shapely import Polygon, make_valid, unary_union


ROOT = Path(__file__).resolve().parents[1]
# 19/2025/QĐ-TTg codes and 202/2025/QH15 membership (source map IDs).
GROUPS = [
    ("01", "Hà Nội", "HN"),
    ("04", "Cao Bằng", "04"),
    ("08", "Tuyên Quang", "03 07"),
    ("11", "Điện Biên", "71"),
    ("12", "Lai Châu", "01"),
    ("14", "Sơn La", "05"),
    ("15", "Lào Cai", "02 06"),
    ("19", "Thái Nguyên", "69 53"),
    ("20", "Lạng Sơn", "09"),
    ("22", "Quảng Ninh", "13"),
    ("24", "Bắc Ninh", "56 54"),
    ("25", "Phú Thọ", "68 14 70"),
    ("31", "Hải Phòng", "HP 61"),
    ("33", "Hưng Yên", "66 20"),
    ("37", "Ninh Bình", "18 63 67"),
    ("38", "Thanh Hóa", "21"),
    ("40", "Nghệ An", "22"),
    ("42", "Hà Tĩnh", "23"),
    ("44", "Quảng Trị", "25 24"),
    ("46", "Huế", "26"),
    ("48", "Đà Nẵng", "DN 27"),
    ("51", "Quảng Ngãi", "29 28"),
    ("52", "Gia Lai", "30 31"),
    ("56", "Khánh Hòa", "34 36"),
    ("66", "Đắk Lắk", "33 32"),
    ("68", "Lâm Đồng", "35 40 72"),
    ("75", "Đồng Nai", "39 58"),
    ("79", "TP. Hồ Chí Minh", "SG 43 57"),
    ("80", "Tây Ninh", "37 41"),
    ("82", "Đồng Tháp", "45 46"),
    ("86", "Vĩnh Long", "49 50 51"),
    ("91", "An Giang", "44 47"),
    ("92", "Cần Thơ", "CT 52 73"),
    ("96", "Cà Mau", "59 55"),
]


def polygons(geometry):
    if geometry.geom_type == "Polygon":
        return [geometry] if not geometry.is_empty else []
    return [p for part in getattr(geometry, "geoms", []) for p in polygons(part)]


def read_geometry(path):
    # Match Canvas even-odd fill so that the source map's holes stay holes.
    outline = Polygon()
    for ring in path.split("M")[1:]:
        points = [tuple(map(float, pair.split(","))) for pair in ring.replace("Z", "").split()]
        if len(set(points)) >= 3:
            outline = outline.symmetric_difference(unary_union(polygons(make_valid(Polygon(points)))))
    return outline


def encode_geometry(geometry):
    return "".join(
        "M" + " ".join(f"{x:.6f},{y:.6f}" for x, y in list(ring.coords)[:-1]) + "Z"
        for part in polygons(geometry)
        for ring in [part.exterior, *part.interiors]
    )


def main():
    source = (ROOT / "js/vn-map-data.js").read_text(encoding="utf-8")
    old = {p["id"]: p for p in json.loads(re.search(r"TouchAudioVnData = (.*);", source)[1])["provinces"]}
    membership = ["VN-" + short for _, _, group in GROUPS for short in group.split()]
    assert len(membership) == len(old) and set(membership) == old.keys(), "Every old province must belong to exactly one group"
    output = []
    for code, name, group in GROUPS:
        members = ["VN-" + short for short in group.split()]
        originals = [read_geometry(old[member]["shape"]) for member in members]
        geometry = unary_union(originals).normalize()
        assert geometry.is_valid and geometry.area > 0, name
        # Label anchors come from the largest part, so a coastal island cannot claim the mainland label.
        anchor = max(polygons(geometry), key=lambda part: part.area).representative_point()
        output.append({
            "id": "VN34-" + code, "name": name, "members": members,
            "x": round(anchor.x, 6), "y": round(anchor.y, 6), "shape": encode_geometry(geometry)
        })
    encoded = json.dumps(output, ensure_ascii=False, separators=(",", ":"))
    (ROOT / "js/vn34-map-data.js").write_text(
        "// Tạo bởi tools/build-vn34-map.py từ địa giới giản lược theo Nghị quyết 202/2025/QH15.\n"
        "(typeof window !== 'undefined' ? window : globalThis).TouchAudioVn34Data = " + encoded + ";\n",
        encoding="utf-8"
    )
    print(f"Built {len(output)} provinces from {len(membership)} members")


if __name__ == "__main__":
    main()
