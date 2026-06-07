"""
Market Watch — Local Grocery Price Tracker
Run with: python app.py
Then open: http://127.0.0.1:5050
"""

import sqlite3
import json
import csv
import os
import webbrowser
import threading
from datetime import datetime
from flask import Flask, jsonify, request, render_template, send_file
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "marketwatch.db"
EXPORT_DIR = BASE_DIR / "exports"
EXPORT_DIR.mkdir(exist_ok=True)

app = Flask(
    __name__,
    static_folder=str(BASE_DIR / "static"),
    template_folder=str(BASE_DIR / "templates"),
)

# ── Database ──────────────────────────────────────────────────────────────────

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")  # safer writes
    return conn


def init_db():
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS items (
                id          TEXT PRIMARY KEY,
                name        TEXT NOT NULL,
                category    TEXT NOT NULL,
                sort_order  INTEGER DEFAULT 0,
                active      INTEGER DEFAULT 1,
                created_at  TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS reference_prices (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                item_id     TEXT NOT NULL REFERENCES items(id),
                store_id    TEXT NOT NULL,  -- 'costco' | 'tjs' | 'regular'
                is_sale     INTEGER DEFAULT 0,
                price       REAL NOT NULL,
                qty         REAL,
                unit        TEXT,
                note        TEXT,
                store_name  TEXT,           -- for 'regular': which specific store
                updated_at  TEXT DEFAULT (datetime('now')),
                UNIQUE(item_id, store_id, is_sale)
            );

            CREATE TABLE IF NOT EXISTS price_log (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                item_id     TEXT NOT NULL REFERENCES items(id),
                store_id    TEXT NOT NULL,
                store_name  TEXT,
                price       REAL NOT NULL,
                qty         REAL,
                unit        TEXT,
                is_sale     INTEGER DEFAULT 0,
                note        TEXT,
                month       TEXT NOT NULL,  -- 'YYYY-MM'
                logged_at   TEXT DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_log_item  ON price_log(item_id);
            CREATE INDEX IF NOT EXISTS idx_log_month ON price_log(month);
        """)
        _seed_items(conn)


def _seed_items(conn):
    existing = conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]
    if existing > 0:
        return
    starter = [
        ("eggs",           "Eggs",                   "Dairy & Eggs"),
        ("milk",           "Milk (whole)",            "Dairy & Eggs"),
        ("butter",         "Butter",                  "Dairy & Eggs"),
        ("cheddar",        "Cheddar Cheese",          "Dairy & Eggs"),
        ("ground_beef",    "Ground Beef 80/20",       "Meat"),
        ("chicken_breast", "Chicken Breast",          "Meat"),
        ("salmon",         "Salmon",                  "Meat"),
        ("bacon",          "Bacon",                   "Meat"),
        ("bread",          "Sandwich Bread",          "Bakery"),
        ("olive_oil",      "Olive Oil",               "Pantry"),
        ("coffee",         "Coffee",                  "Pantry"),
        ("pasta",          "Pasta",                   "Pantry"),
        ("rice",           "Rice",                    "Pantry"),
        ("canned_tomatoes","Canned Tomatoes",         "Pantry"),
        ("bell_pepper",    "Bell Pepper",             "Produce"),
        ("tomatoes",       "Tomatoes",                "Produce"),
        ("spinach",        "Spinach / Greens",        "Produce"),
        ("bananas",        "Bananas",                 "Produce"),
        ("apples",         "Apples",                  "Produce"),
        ("avocados",       "Avocados",                "Produce"),
        ("chips",          "Chips / Snacks",          "Snacks"),
        ("candy",          "Chocolate / Candy",       "Snacks"),
        ("soda",           "Soda / Sparkling Water",  "Beverages"),
        ("oj",             "Orange Juice",            "Beverages"),
        ("tp",             "Toilet Paper",            "Household"),
        ("dish_soap",      "Dish Soap",               "Household"),
    ]
    conn.executemany(
        "INSERT OR IGNORE INTO items (id, name, category, sort_order) VALUES (?, ?, ?, ?)",
        [(id_, name, cat, i) for i, (id_, name, cat) in enumerate(starter)]
    )


# ── API: Items ────────────────────────────────────────────────────────────────

@app.route("/api/items", methods=["GET"])
def get_items():
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM items WHERE active=1 ORDER BY category, sort_order, name"
        ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/items", methods=["POST"])
def add_item():
    data = request.json
    name = data.get("name", "").strip()
    category = data.get("category", "").strip()
    if not name or not category:
        return jsonify({"error": "name and category required"}), 400
    # generate id from name
    import re
    item_id = re.sub(r"[^a-z0-9]", "_", name.lower())[:40] + "_" + datetime.now().strftime("%f")[:4]
    with get_db() as conn:
        conn.execute(
            "INSERT INTO items (id, name, category) VALUES (?, ?, ?)",
            (item_id, name, category)
        )
    return jsonify({"id": item_id, "name": name, "category": category})


@app.route("/api/items/<item_id>", methods=["DELETE"])
def delete_item(item_id):
    with get_db() as conn:
        conn.execute("UPDATE items SET active=0 WHERE id=?", (item_id,))
    return jsonify({"ok": True})


@app.route("/api/items/<item_id>", methods=["PATCH"])
def update_item(item_id):
    data = request.json
    with get_db() as conn:
        if "name" in data:
            conn.execute("UPDATE items SET name=? WHERE id=?", (data["name"], item_id))
        if "category" in data:
            conn.execute("UPDATE items SET category=? WHERE id=?", (data["category"], item_id))
    return jsonify({"ok": True})


# ── API: Reference Prices ─────────────────────────────────────────────────────

@app.route("/api/reference", methods=["GET"])
def get_reference():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM reference_prices").fetchall()
    # reshape into { item_id: { store_id: {...}, sale_store_id: {...} } }
    result = {}
    for r in rows:
        d = dict(r)
        item_id = d.pop("item_id")
        store_id = d["store_id"]
        key = f"sale_{store_id}" if d["is_sale"] else store_id
        result.setdefault(item_id, {})[key] = d
    return jsonify(result)


@app.route("/api/reference", methods=["POST"])
def save_reference():
    data = request.json
    item_id  = data["item_id"]
    store_id = data["store_id"]
    is_sale  = int(data.get("is_sale", False))
    price    = float(data["price"])
    qty      = float(data["qty"]) if data.get("qty") else None
    unit     = data.get("unit")
    note     = data.get("note", "")
    store_name = data.get("store_name", "")

    with get_db() as conn:
        conn.execute("""
            INSERT INTO reference_prices
                (item_id, store_id, is_sale, price, qty, unit, note, store_name, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(item_id, store_id, is_sale) DO UPDATE SET
                price=excluded.price, qty=excluded.qty, unit=excluded.unit,
                note=excluded.note, store_name=excluded.store_name,
                updated_at=excluded.updated_at
        """, (item_id, store_id, is_sale, price, qty, unit, note, store_name))
    return jsonify({"ok": True})


@app.route("/api/reference/<int:ref_id>", methods=["DELETE"])
def delete_reference(ref_id):
    with get_db() as conn:
        conn.execute("DELETE FROM reference_prices WHERE id=?", (ref_id,))
    return jsonify({"ok": True})


# ── API: Price Log ────────────────────────────────────────────────────────────

@app.route("/api/log", methods=["GET"])
def get_log():
    limit = request.args.get("limit", 200, type=int)
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM price_log ORDER BY logged_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/log", methods=["POST"])
def add_log():
    data = request.json
    month = datetime.now().strftime("%Y-%m")
    with get_db() as conn:
        conn.execute("""
            INSERT INTO price_log
                (item_id, store_id, store_name, price, qty, unit, is_sale, note, month)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            data["item_id"],
            data["store_id"],
            data.get("store_name", ""),
            float(data["price"]),
            float(data["qty"]) if data.get("qty") else None,
            data.get("unit"),
            int(data.get("is_sale", False)),
            data.get("note", ""),
            month,
        ))
    return jsonify({"ok": True})


@app.route("/api/log/<int:log_id>", methods=["DELETE"])
def delete_log(log_id):
    with get_db() as conn:
        conn.execute("DELETE FROM price_log WHERE id=?", (log_id,))
    return jsonify({"ok": True})


# ── API: Dashboard data ───────────────────────────────────────────────────────

@app.route("/api/dashboard", methods=["GET"])
def get_dashboard():
    with get_db() as conn:
        months = conn.execute(
            "SELECT DISTINCT month FROM price_log WHERE is_sale=0 ORDER BY month DESC"
        ).fetchall()
        months = [r["month"] for r in months]

        log = conn.execute(
            "SELECT * FROM price_log WHERE is_sale=0 ORDER BY logged_at DESC"
        ).fetchall()
        log = [dict(r) for r in log]

    return jsonify({"months": months, "log": log})


# ── API: Export ───────────────────────────────────────────────────────────────

@app.route("/api/export", methods=["GET"])
def export_csv():
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    with get_db() as conn:
        # Export price log
        log_path = EXPORT_DIR / f"price_log_{timestamp}.csv"
        rows = conn.execute("""
            SELECT pl.*, i.name as item_name, i.category
            FROM price_log pl
            JOIN items i ON i.id = pl.item_id
            ORDER BY pl.logged_at DESC
        """).fetchall()
        with open(log_path, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=rows[0].keys() if rows else [])
            w.writeheader()
            w.writerows([dict(r) for r in rows])

        # Export reference prices
        ref_path = EXPORT_DIR / f"reference_prices_{timestamp}.csv"
        rows = conn.execute("""
            SELECT rp.*, i.name as item_name, i.category
            FROM reference_prices rp
            JOIN items i ON i.id = rp.item_id
            ORDER BY i.category, i.name
        """).fetchall()
        with open(ref_path, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=rows[0].keys() if rows else [])
            w.writeheader()
            w.writerows([dict(r) for r in rows])

    return jsonify({
        "ok": True,
        "files": [str(log_path), str(ref_path)],
        "message": f"Exported to {EXPORT_DIR}"
    })


# ── Main ──────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html")


def open_browser():
    import time
    time.sleep(1)
    webbrowser.open("http://127.0.0.1:5050")


if __name__ == "__main__":
    init_db()
    print("\n  Market Watch is starting…")
    print("  Open http://127.0.0.1:5050 in your browser")
    print("  Press Ctrl+C to stop\n")
    threading.Thread(target=open_browser, daemon=True).start()
    app.run(debug=False, port=5050)
