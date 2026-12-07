"""Idempotent Stripe catalog setup (GestorBarber).
Creates products & prices for subscription plans AND one-off services.
Run manually with: python setup_stripe.py
"""
import os
import stripe
from dotenv import load_dotenv
from pathlib import Path

load_dotenv(Path(__file__).parent / ".env")
stripe.api_key = os.environ["STRIPE_SECRET_KEY"]

# ---- Catalog ----
# Prices in cents (BRL). lookup_key is stable; always query by it, never hardcode price_xxx IDs.
CATALOG = [
    # Subscription plans
    {
        "emergent_product_id": "plan_essencial",
        "name": "Plano Essencial",
        "description": "2 cortes/mês + 10% off produtos",
        "prices": [{"lookup_key": "plan_essencial_monthly", "amount": 9900, "currency": "brl", "interval": "month"}],
    },
    {
        "emergent_product_id": "plan_premium",
        "name": "Plano Premium",
        "description": "4 cortes + 1 barba por mês + 15% off",
        "prices": [{"lookup_key": "plan_premium_monthly", "amount": 16900, "currency": "brl", "interval": "month"}],
    },
    {
        "emergent_product_id": "plan_vip",
        "name": "Plano VIP",
        "description": "Cortes & barbas ilimitados + prioridade na fila",
        "prices": [{"lookup_key": "plan_vip_monthly", "amount": 26900, "currency": "brl", "interval": "month"}],
    },
    # One-off services
    {
        "emergent_product_id": "svc_corte_classico",
        "name": "Corte Clássico (avulso)",
        "description": "Pagamento antecipado — Corte Clássico",
        "prices": [{"lookup_key": "svc_corte_classico", "amount": 6000, "currency": "brl"}],
    },
    {
        "emergent_product_id": "svc_barba_premium",
        "name": "Barba Premium (avulso)",
        "description": "Pagamento antecipado — Barba Premium",
        "prices": [{"lookup_key": "svc_barba_premium", "amount": 5500, "currency": "brl"}],
    },
    {
        "emergent_product_id": "svc_combo",
        "name": "Combo Corte + Barba (avulso)",
        "description": "Pagamento antecipado — Combo",
        "prices": [{"lookup_key": "svc_combo", "amount": 10000, "currency": "brl"}],
    },
    {
        "emergent_product_id": "svc_pigmentacao",
        "name": "Pigmentação de Barba (avulso)",
        "description": "Pagamento antecipado — Pigmentação",
        "prices": [{"lookup_key": "svc_pigmentacao", "amount": 9000, "currency": "brl"}],
    },
]


def get_or_create_product(entry):
    for p in stripe.Product.list(active=True, limit=100).auto_paging_iter():
        if p.get("metadata", {}).get("emergent_product_id") == entry["emergent_product_id"]:
            return p
    return stripe.Product.create(
        name=entry["name"],
        description=entry.get("description"),
        metadata={"managed_by": "emergent", "emergent_product_id": entry["emergent_product_id"]},
    )


def ensure_price(product, p):
    existing = stripe.Price.list(lookup_keys=[p["lookup_key"]], active=True, limit=1).data
    if existing:
        e = existing[0]
        if e.unit_amount != p["amount"] or e.currency != p["currency"]:
            stripe.Price.modify(e.id, active=False)
            existing = []
        else:
            return e
    if not existing:
        kwargs = dict(product=product.id, unit_amount=p["amount"], currency=p["currency"],
                      lookup_key=p["lookup_key"], transfer_lookup_key=True)
        if p.get("interval"):
            kwargs["recurring"] = {"interval": p["interval"]}
        return stripe.Price.create(**kwargs)


def run():
    for entry in CATALOG:
        product = get_or_create_product(entry)
        for p in entry["prices"]:
            price = ensure_price(product, p)
            print(f"[ok] {entry['name']} :: {p['lookup_key']} -> {price.id if price else 'kept'}")


if __name__ == "__main__":
    run()
