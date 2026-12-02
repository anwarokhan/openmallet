# Orders and payment (parked)

The site is download-only for now. The cart and checkout pages live in `future/`. Everything below is how they worked and how payment could be added back later.

## What the site does today

1. The creator builds the splint in the browser and saves the order (parameters, choices, units) to `sessionStorage`.
2. `cart.html` shows the line items, prices from `web/assets/js/config.js`, the fit summary, and collects contact details plus the experimental-use acknowledgement.
3. `checkout.html` collects the shipping address. Payment isn't connected yet. The page says so, and nothing is sent anywhere.

The prices in `config.js` are placeholders. Set real ones before going live.

## Making the parts for an order

Every order contains the exact generator parameters. To make the print files:

```bash
python -m openmallet --params order_params.json --3mf --out orders/<order-id>
```

## Hooking up payment

The simplest route that keeps the site static is Stripe Checkout through a small serverless function (Cloudflare Workers, Netlify Functions or Vercel):

1. The checkout page POSTs the order JSON to the function.
2. The function stores the order, creates a Checkout Session with the line items, and returns the session URL.
3. The page redirects to Stripe. Stripe collects payment and can also collect the shipping address.
4. A webhook marks the order as paid, and you run the generator command above.

The hook point is marked in `web/assets/js/checkout.js`.
