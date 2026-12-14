#!/usr/bin/env python3
"""Export your laptop knot (knot.db) so the web version can import it.

Run it in your knot folder:   python3 tools/export_knotdb.py
It writes knot-export.json. In the web version: Settings -> Bring in your laptop knot -> choose that file.

It copies knots, ties, likes/dislikes/views, untied creators and tags, boards, followed channels, interests,
mix and focus, your YouTube API key, and every creator knot has found.
The file holds your API key, so don't share it or put it on GitHub.
"""
import json, sqlite3, sys
from pathlib import Path


def find_db():
    if len(sys.argv) > 1:
        return Path(sys.argv[1])
    here = Path(__file__).resolve().parent
    for p in (Path.cwd() / "knot.db", here.parent / "knot.db", here / "knot.db"):
        if p.exists():
            return p
    sys.exit("Couldn't find knot.db. Run this in your knot folder, or pass the path: python3 export_knotdb.py /path/to/knot.db")


def main():
    path = find_db()
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    q = lambda sql: [dict(r) for r in con.execute(sql).fetchall()]
    has = lambda t: bool(q(f"SELECT name FROM sqlite_master WHERE type='table' AND name='{t}'"))
    cols = lambda t: [r["name"] for r in q(f"PRAGMA table_info({t})")]
    kv = {r["k"]: json.loads(r["v"]) for r in q("SELECT k, v FROM kv")}

    items = {r["id"]: r for r in q("SELECT * FROM items")}

    def compact(iid):
        it = items.get(iid)
        if not it:
            return None
        return {"t": it["title"] or "", "c": it["creator"] or "", "r": it["ref"] or "",
                "g": json.loads(it["tags"] or "[]"), "p": it["published"] or 0}

    st = {"knots": {}, "ties": {}, "avoid": {}, "sources": {}, "creators": {}, "boards": {}, "pins": {},
          "items": {}, "events": [], "settings": {}}
    need = set()
    for k in q("SELECT * FROM knots"):
        st["knots"][str(k["id"])] = {"id": k["id"], "name": k["name"], "keywords": json.loads(k["keywords"] or "[]"),
                                     "created": k["created"] or 0}
    for t in q("SELECT * FROM ties"):
        st["ties"][f"{t['item_id']}|{t['knot_id']}"] = t["ts"]
        need.add(t["item_id"])
    knot_col = "knot_id" in cols("events")
    for e in q("SELECT * FROM events ORDER BY ts"):
        if e["type"] not in ("like", "dislike", "view", "skip", "untie"):
            continue
        st["events"].append({"id": f"imp{e['id']}", "item_id": e["item_id"], "type": e["type"], "ms": e["ms"] or 0,
                             "ts": e["ts"], "knot_id": e["knot_id"] if knot_col else None})
        need.add(e["item_id"])
    for a in q("SELECT * FROM avoid"):
        st["avoid"][a["tag"]] = {"ts": a["ts"], "item_id": a["item_id"]}
    for s in q("SELECT * FROM sources WHERE kind='yt'"):
        st["sources"][str(s["id"])] = {"id": s["id"], "kind": "yt", "value": s["value"], "label": s["label"], "added": s["added"]}
    if has("creators"):
        for c in q("SELECT * FROM creators"):
            st["creators"][c["cid"]] = {"name": c["name"] or "", "tags": json.loads(c["tags"] or "[]"), "added": c["added"] or 0}
    if has("boards"):
        for b in q("SELECT * FROM boards"):
            st["boards"][str(b["id"])] = {"id": b["id"], "name": b["name"], "color": b["color"], "created": b["created"]}
        for p in q("SELECT * FROM pins"):
            st["pins"][f"{p['item_id']}|{p['board_id']}"] = p["ts"]
            need.add(p["item_id"])
    for iid in need:
        c = compact(iid)
        if c:
            st["items"][iid] = c
    for k in ("interests", "onboarded", "mix", "focus", "yt_api_key"):
        if kv.get(k) not in (None, "", []):
            st["settings"][k] = kv[k]

    out = Path.cwd() / "knot-export.json"
    out.write_text(json.dumps({"kind": "knot-export", "version": 1, "state": st}))
    print(f"Wrote {out}")
    print(f"  {len(st['knots'])} knots, {len(st['ties'])} ties, {len(st['events'])} likes/views, "
          f"{len(st['creators'])} creators, {len(st['boards'])} boards, {len(st['pins'])} saved clips")
    if "yt_api_key" in st["settings"]:
        print("  plus your YouTube API key (keep this file private, don't upload it to GitHub)")
    print("Now open knot on the web: Settings -> Bring in your laptop knot -> choose this file.")


if __name__ == "__main__":
    main()
