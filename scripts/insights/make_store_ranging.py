"""Build the SAMPLE store ranging file: which products each store currently sells.

Writes public/starter/insights/store-ranging.csv with columns:
  store      : store name, as in src/lib/stores.ts
  product    : product name, as in rankings.csv
  last_sold  : date of the store's last sale of it (sold in the last 4 weeks = currently selling)
Real data would come from wholesaler invoices or the store's till (EPOS). Until then this is
sample data: higher-ranked lines are more likely to be stocked, new launches less so.
Run: python3 scripts/insights/make_store_ranging.py
"""
import csv, hashlib, os
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public/starter/insights')
STORES = ["Bob's Minimart", 'Corner Shop Express', 'Patel News & Booze', 'Village Stores', 'Station Road Convenience']
# How well ranged each store is (share of products it stocks, roughly).
BREADTH = {"Bob's Minimart": 0.62, 'Corner Shop Express': 0.78, 'Patel News & Booze': 0.7, 'Village Stores': 0.52, 'Station Road Convenience': 0.85}


def h(s, n):
    return int(hashlib.sha1(s.encode()).hexdigest(), 16) % n


rows = list(csv.DictReader(open(os.path.join(OUT, 'rankings.csv'))))
as_of = date.fromisoformat(rows[0]['week_ending'])
by_cat = {}
for r in rows:
    by_cat.setdefault(r['category'], []).append(r)
for cat in by_cat.values():
    cat.sort(key=lambda r: -int(r['units_ytd']))

out = []
for store in STORES:
    for cat in by_cat.values():
        for i, r in enumerate(cat):
            # Top lines are usually stocked; the tail and new launches less often.
            pos = i / max(1, len(cat) - 1)
            p = BREADTH[store] + 0.3 * (0.5 - pos) - (0.18 if r['npd_launch'] else 0)
            if h(store + r['product'], 1000) / 1000 < p:
                out.append([store, r['product'], (as_of - timedelta(days=h(store + r['product'] + 'd', 20))).isoformat()])

with open(os.path.join(OUT, 'store-ranging.csv'), 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['store', 'product', 'last_sold'])
    w.writerows(out)
for s in STORES:
    print(s, sum(1 for o in out if o[0] == s), 'of', len(rows))
