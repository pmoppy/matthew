"""Build the SAMPLE rankings file for Top sellers / Top NPD (mock data until real sales arrive).

Writes public/starter/insights/rankings.csv and 200px pack thumbnails in public/starter/insights/img/.
Columns: week_ending, product, brand, category, npd_launch, units_ytd, units_12w, units_4w, prev_rank, stores, image,
         product_id, case_size, case_cost
  product_id : 6-digit wholesale product code (sample)
  case_size  : wholesale pack, e.g. "Case of 24 × 250ml"
  case_cost  : wholesale cost of one case in £ (from the offers feed where the product has an offer)
  barcode    : EAN-13 of the single unit (sample numbers with valid check digits)
  units_*   : units sold, all stores, in that period
  prev_rank : rank in its category (year to date) a month ago; blank = was not ranked
  stores    : number of stores selling it (used for NPD rate of sale)
Run: python3 scripts/insights/make_mock_rankings.py
"""
import csv, json, os, random, re
from datetime import date
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LIB = os.path.join(ROOT, 'library/starter/file')
OUT = os.path.join(ROOT, 'public/starter/insights')
AS_OF = date(2026, 12, 6)
STORES = 1000
random.seed(7)

# (display name, library name or None if same, brand, units YTD in thousands, npd launch)
SOFT = [
    ('Red Bull Energy Drink 250ml', None, 'Red Bull', 214.6, ''),
    ('Coca-Cola Original Taste 500ml', None, 'Coca-Cola', 198.3, ''),
    ('Monster Energy Original 500ml', None, 'Monster', 151.9, ''),
    ('Coca-Cola Zero Sugar 500ml', None, 'Coca-Cola', 148.2, ''),
    ('Diet Coke 500ml', None, 'Coca-Cola', 131.7, ''),
    ('Red Bull Sugarfree 250ml', None, 'Red Bull', 104.5, ''),
    ('Pepsi Max 500ml', None, 'Pepsi', 99.8, ''),
    ('Monster Mango Loco 500ml', None, 'Monster', 88.4, ''),
    ('Lucozade Energy Original 380ml', None, 'Lucozade', 79.1, ''),
    ('Fanta Orange 500ml', None, 'Fanta', 76.5, ''),
    ('Lucozade Sport Orange 500ml', None, 'Lucozade', 61.2, ''),
    ('Irn-Bru 500ml', None, 'Irn-Bru', 55.9, ''),
    ('Dr Pepper 500ml', None, 'Dr Pepper', 52.3, ''),
    ('Monster Lando Norris Zero Sugar 500ml', None, 'Monster', 21.8, '2026-10-05'),
    ('Boost Energy Original 250ml', None, 'Boost', 39.6, ''),
    ('Oasis Citrus Punch 500ml', None, 'Oasis', 35.1, ''),
    ('Fanta Fruit Twist 500ml', None, 'Fanta', 31.4, ''),
    ('Volvic Natural Mineral Water 1.5L', None, 'Volvic', 28.7, ''),
    ('Pepsi Max Tropical 500ml', None, 'Pepsi', 15.6, '2026-10-26'),
    ('Vimto No Added Sugar 500ml', None, 'Vimto', 22.3, ''),
    ('Smartwater 600ml', None, 'Smartwater', 19.8, ''),
    ('Red Bull Winter Edition Pistachio & Berries 250ml', None, 'Red Bull', 13.6, '2026-11-09'),
    ('Monster Juiced Ripper 500ml', None, 'Monster', 8.7, '2026-11-16'),
    ('Milkis Strawberry 250ml', None, 'Milkis', 7.2, '2026-11-02'),
    ('Celsius Strawberry Watermelon 355ml', None, 'Celsius', 9.6, '2026-10-12'),
]
CRISPS = [
    ('Walkers Cheese & Onion 45g', None, 'Walkers', 168.2, ''),
    ('Walkers Ready Salted 45g', 'Walkers Ready Salted 45g Grab Bag', 'Walkers', 142.7, ''),
    ('Walkers Salt & Vinegar 45g', 'Walkers Salt & Vinegar 45g Grab Bag', 'Walkers', 121.4, ''),
    ('Doritos Cool Original Grab Bag 44g', None, 'Doritos', 109.8, ''),
    ('Walkers Prawn Cocktail 45g', None, 'Walkers', 92.3, ''),
    ('Doritos Tangy Cheese 44g', 'Doritos Tangy Cheese Grab Bag 44g', 'Doritos', 88.1, ''),
    ("McCoy's Cheddar & Onion 45g", "McCoy's Cheddar And Onion Crisps 45g", "McCoy's", 74.6, ''),
    ('Walkers Wotsits 36g', None, 'Walkers', 71.9, ''),
    ('Pringles Original 200g', None, 'Pringles', 66.4, ''),
    ('Walkers Quavers Cheese 34g', None, 'Walkers', 63.0, ''),
    ('Hula Hoops Big Hoops Original 45g', 'Hula Hoops Big Hoops Original 45g Grab Bag', 'Hula Hoops', 58.7, ''),
    ('Doritos Chilli Heatwave 40g', 'Doritos Chilli Heatwave Grab Bag 40g', 'Doritos', 55.2, ''),
    ('Pringles Sour Cream & Onion 200g', 'Pringles Sourcream&Onion 200g', 'Pringles', 51.8, ''),
    ('Monster Munch Pickled Onion 72g', None, 'Monster Munch', 47.5, ''),
    ('Walkers Max Paprika 70g', 'Walkers Max Paprika Crisps 70g', 'Walkers', 43.2, ''),
    ('Skips Prawn Cocktail 45g', None, 'Skips', 39.9, ''),
    ('Walkers Sensations Thai Sweet Chilli 65g', None, 'Walkers', 36.4, ''),
    ('Kettle Chips Sea Salt & Black Pepper 130g', 'Kettle Chips Sea Salt & Crushed Black Peppercorns 130g', 'Kettle', 33.8, ''),
    ('Smiths Frazzles Bacon 90g', None, 'Smiths', 29.7, ''),
    ('Walkers Max KFC Zinger 70g', None, 'Walkers', 17.9, '2026-10-19'),
    ('Pringles Salt & Vinegar 165g', None, 'Pringles', 26.1, ''),
    ('Doritos Protein Sizzling Steak 48g', 'Doritos Protein Sizzling Steak Grab Bag 48g', 'Doritos', 9.4, '2026-11-02'),
    ("Tyrrell's Black Truffle & Sea Salt 150g", "Tyrrell's Limited Edition Black Truffle & Sea Salt 150g", "Tyrrell's", 4.1, '2026-11-16'),
]
CONF = [
    ('Cadbury Dairy Milk 45g', None, 'Cadbury', 187.4, ''),
    ('Mars Bar 51g', None, 'Mars', 143.9, ''),
    ('Snickers 48g', None, 'Snickers', 139.2, ''),
    ('KitKat Chunky Milk Chocolate 40g', None, 'KitKat', 118.6, ''),
    ('Twix 50g', 'Mars Twix 50g', 'Twix', 109.3, ''),
    ('Cadbury Twirl 43g', None, 'Cadbury', 97.7, ''),
    ('Haribo Starmix 140g', None, 'Haribo', 92.1, ''),
    ('Cadbury Wispa 36g', None, 'Cadbury', 81.5, ''),
    ('Cadbury Crunchie 40g', None, 'Cadbury', 76.0, ''),
    ('Galaxy Caramel 48g', None, 'Galaxy', 71.4, ''),
    ('Cadbury Double Decker 54.5g', None, 'Cadbury', 64.8, ''),
    ('Haribo Tangfastics 140g', None, 'Haribo', 61.3, ''),
    ('Maltesers Pouch 102g', 'Maltesers Pouch Bag 102g', 'Maltesers', 57.9, ''),
    ('Skittles 45g', None, 'Skittles', 52.6, ''),
    ("Reese's Peanut Butter Cups 42g", None, "Reese's", 48.2, ''),
    ('Cadbury Boost 48.5g', 'Cadbury Boost Chocolate Bar 48.5g', 'Cadbury', 44.7, ''),
    ('Aero 90g', None, 'Aero', 39.3, ''),
    ('Rowntrees Fruit Pastilles Pouch 143g', None, 'Rowntrees', 36.8, ''),
    ('Galaxy Smooth Milk 110g', 'Galaxy Smooth Milk Chocolate Bar 110g', 'Galaxy', 33.1, ''),
    ('Starburst Original 138g', None, 'Starburst', 30.6, ''),
    ('Twix Xtra Salted Caramel 75g', 'Mars Twix Xtra Salted Caramel 75g', 'Twix', 16.8, '2026-10-12'),
    ('Cadbury Twirl Golden Dipped 43g', None, 'Cadbury', 12.9, '2026-10-26'),
    ('Haribo Balla Bites Zing 140g', None, 'Haribo', 8.1, '2026-11-09'),
    ('Nestle Milkybar Speculoos 100g', None, 'Milkybar', 4.6, '2026-11-23'),
    ('Cadbury Biscoff Bauble 33.5g', None, 'Cadbury', 7.7, '2026-11-02'),
]

products = {p['name']: p for p in json.load(open(os.path.join(ROOT, 'public/starter/manifest.json')))['products']}


def slug(s):
    return re.sub(r'-+', '-', re.sub(r'[^A-Za-z0-9]+', '-', s.replace("'", ''))).strip('-')


# Clearer front-on photos for a few products (file name inside the product's library folder).
PICK = {
    'Cadbury Dairy Milk 45g': 'r2-4c87e0cd864b.jpg',
    'Cadbury Wispa 36g': 'r2-e765b0e4b42e.jpg',
    'Cadbury Twirl 43g': 'r2-1ea5911fdadd.jpg',
}


def thumb(display, libname):
    path = os.path.join(OUT, 'img', slug(display) + '.jpg')
    rel = 'img/' + slug(display) + '.jpg'
    # Thumbnails already made (e.g. for Ask) are reused.
    if os.path.exists(path) and display not in PICK:
        return rel
    p = products[libname]
    pick = [i for i in p['images'] if PICK.get(display) and i.endswith(PICK[display])]
    src = os.path.join(LIB, (pick or p['images'])[0])
    im = Image.open(src).convert('RGB')
    im.thumbnail((200, 200))
    im.save(path, quality=82)
    return rel


def existing_soft_image(name):
    # The Ask sales file already names the soft drinks images.
    for r in csv.DictReader(open(os.path.join(OUT, 'sales-weekly.csv'))):
        if r['product'] == name:
            return r['image']
    return None


rows = []
for cat, items in (('Soft drinks', SOFT), ('Crisps', CRISPS), ('Confectionery', CONF)):
    # rank a month ago: today's YTD order with some shuffling; recent NPD were not ranked yet
    order = sorted(items, key=lambda x: -x[3])
    jitter = sorted(order, key=lambda x: -(x[3] * random.uniform(0.94, 1.06)))
    prev = {x[0]: i + 1 for i, x in enumerate(jitter)}
    for display, libname, brand, ytd_k, launch in items:
        ytd = int(round(ytd_k * 1000, -2))
        if launch:
            weeks = max(1, (AS_OF - date.fromisoformat(launch)).days // 7)
            u12 = ytd  # launched inside the 12-week window, so 12-week sales = sales since launch
            # last 4 weeks a bit stronger than earlier weeks for most launches
            share4 = min(1.0, 4 / weeks * random.uniform(1.0, 1.35)) if weeks > 4 else 1.0
            u4 = int(round(ytd * share4, -1))
            pr = '' if weeks < 6 else prev[display]
        else:
            u12 = int(round(ytd * random.uniform(0.25, 0.29), -1))
            u4 = int(round(u12 * random.uniform(0.31, 0.37), -1))
            pr = prev[display]
        img = existing_soft_image(display) if cat == 'Soft drinks' else None
        if not img:
            img = thumb(display, libname or display)
        rows.append([AS_OF.isoformat(), display, brand, cat, launch, ytd, u12, u4, pr, STORES if not launch else random.choice([640, 720, 810, 870, 930]), img])

# --- Wholesale detail (sample). Hash-based so it never disturbs the random draws above. ---
import hashlib

OFFERS = {}
for c in json.load(open(os.path.join(ROOT, 'public/starter/media/coupons.json')))['coupons']:
    OFFERS[c['product'].replace(' and ', ' & ').lower()] = (c['pack'], c['casePrice'])


def h(name, n):
    return int(hashlib.sha1(name.encode()).hexdigest(), 16) % n


def size_of(name):
    m = re.search(r'(\d+(?:\.\d+)?)(ml|L|g)\b', name)
    return (float(m.group(1)) * (1000 if m.group(2) == 'L' else 1), m.group(0)) if m else (0, '')


def case_for(display, cat, brand):
    hit = OFFERS.get(display.lower())
    if hit:
        return hit
    qty, label = size_of(display)
    if cat == 'Soft drinks':
        if qty >= 1000:
            n, unit, kind = 6, 0.62, 'Case'
        elif brand in ('Monster', 'Celsius') or 'Sport' in display:
            n, unit, kind = 12, 1.22 if brand != 'Lucozade' else 0.9, 'Case'
        elif qty <= 250:
            n, unit, kind = 24, 1.12 if brand == 'Red Bull' else 0.55, 'Case'
        else:
            n, unit, kind = 24, 0.76, 'Case'
    elif cat == 'Crisps':
        if brand == 'Pringles':
            n, unit, kind = 6, 3.2, 'Outer'
        elif qty >= 100:
            n, unit, kind = 12, 1.6, 'Case'
        elif qty >= 60:
            n, unit, kind = 15, 0.95, 'Box'
        else:
            n, unit, kind = 32, 0.48, 'Box'
    else:
        if qty >= 100:
            n, unit, kind = 12, 1.2, 'Case'
        elif qty >= 70:
            n, unit, kind = 24, 0.85, 'Outer'
        else:
            n, unit, kind = 48 if qty >= 40 else 36, 0.52, 'Outer'
    cost = round(n * unit * (0.96 + h(display + 'c', 9) / 100), 1) - 0.01
    return f'{kind} of {n} × {label}', round(cost, 2)


ids = set()
for r in rows:
    pid = 100000 + h(r[1], 900000)
    while pid in ids:
        pid += 1
    ids.add(pid)
    pack, cost = case_for(r[1], r[3], r[2])
    body = '50' + str(h(r[1] + 'ean', 10**10)).zfill(10)
    check = (10 - sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(body)) % 10) % 10
    r += [pid, pack, f'{cost:.2f}', body + str(check)]

with open(os.path.join(OUT, 'rankings.csv'), 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['week_ending', 'product', 'brand', 'category', 'npd_launch', 'units_ytd', 'units_12w', 'units_4w', 'prev_rank', 'stores', 'image', 'product_id', 'case_size', 'case_cost', 'barcode'])
    w.writerows(rows)
print(len(rows), 'rows')
