# Kong storefront starter

A complete booking site on [`@bookwithkong/storefront`](https://www.npmjs.com/package/@bookwithkong/storefront).
It sells and it services: catalogue, product pages, checkout, and a guest
area where someone can find, move and cancel what they booked.

Clone it, point it at your organization, and change the parts you want.

```bash
npm install
cp .env.example .env.local   # then edit it
npm run dev                  # http://localhost:3100
```

## See it running

**[kong-storefront-starter.onrender.com](https://kong-storefront-starter.onrender.com)**

This repository, unmodified, pointed at a real operator's catalogue. Open a
cruise from the front page and pick a date: the booking panel fetches live
availability and a real quote as you click, which is the part a
screenshot cannot show you. The photographs open in a lightbox, and on a
phone the price follows you down the page.

Two things to know before you judge it:

- **It is a live storefront for a real operator.** Browse it freely, but do
  not complete a checkout — the booking would be genuine.
- **It sleeps.** The demo runs on Render's free instance type, so the first
  request after a quiet spell can take up to a minute to wake. That is the
  host, not the template.

Kong hosts it for you: see [Hosting it on Kong](#hosting-it-on-kong). It
is also an ordinary Next.js app, so it runs anywhere Next runs. See the
[appendix](#appendix-hosting-it-yourself).

## Point it at your organization

Two variables point it at an operator. Locally they go in `.env.local`;
on Kong hosting, Kong sets them for you.

| Variable | What it does |
|---|---|
| `KONG_ORGANIZATION_SLUG` | whose catalogue this site sells |
| `KONG_API_ORIGIN` | omit for production; set it to target staging |

Everything else comes from Kong at runtime: the site's name, description
and location, and the timezone and currency every departure and price is
shown in (`lib/organization.ts`). A new operator's site is right with no
other setting, and a change made in Kong shows on the next page view.
When Kong cannot be reached, the defaults in `lib/config.ts` apply.

These are optional overrides. Each one wins over Kong's value:

| Variable | What it overrides |
|---|---|
| `NEXT_PUBLIC_SITE_NAME`, `_DESCRIPTION`, `_LOCATION` | the name, description and location (or set them in `lib/site.ts`) |
| `NEXT_PUBLIC_KONG_TIMEZONE` | the timezone departures are shown in |
| `NEXT_PUBLIC_KONG_CURRENCY` | the currency prices are shown in |
| `NEXT_PUBLIC_SITE_LOCALE` | the language dates, times and prices are written in (default `en-GB`) |
| `NEXT_PUBLIC_SITE_ORIGIN` | this site's address. Without it, canonical links and the sitemap use the address the request came in on, and checkout sends no post-payment return |
| `NEXT_PUBLIC_KONG_STOREFRONT_ORIGIN` | where the chat assistant is served from. Leave unset to drop it |

`NEXT_PUBLIC_` values are fixed when the site is built, so a change to one
needs a new build.

### What you must declare in Kong

Under **Website → Custom site**, add the address in `NEXT_PUBLIC_SITE_ORIGIN`
(e.g. `https://tours.example.com`, or `http://localhost:3100` in
development). It is **the post-payment return**: an undeclared `returnUrl`
**fails the booking** rather than being ignored, because a redirect target
that silently did not apply is an open redirect.

The booking panel needs nothing declared. It asks for availability and
prices at this site's own `/kong/graphql`
(`app/kong/graphql/route.ts`), which passes the query to the same Kong the
server uses. So the panel works on every address the site answers on, and
cannot quote from a different Kong than the one checkout orders on.

Under **Settings → Organization settings → Advanced → Features**, turn on
**Guest Self-Management** if you want guests to cancel and move their own
bookings. With it off, `/manage` still shows the booking but the controls
are correctly disabled.

## Before you launch

Kong's site base, the copy live operator sites are built from, was proven
on real operators with real payments. This is the order that worked:

1. **Declare `http://localhost:3100` in Kong** (Website → Custom site)
   before running the site locally against a real account. Without it
   checkout fails with "returnUrl origin … is not declared". The calendar
   works either way.
2. **Prove booking before designing.** On a phone, book one product with
   a real card and check the booking appears in the operator's Kong
   account and the payment in their payment account. Do one product of
   each booking type the operator sells, and any product with booking
   questions. Design work on a site that cannot take a booking is wasted.
3. **Set `NEXT_PUBLIC_SITE_ORIGIN` to the deployed address exactly** as
   the browser shows it, no trailing slash, and declare that same address
   in Kong. **Any change to a `NEXT_PUBLIC_` variable needs a new
   deploy**: they are written into the build.
4. **Book once more on the live address**, on a phone.
5. **Moving a domain across:** add the domain at your host, change
   `NEXT_PUBLIC_SITE_ORIGIN` and declare it in Kong, redeploy, redirect
   the old site's page addresses to the new ones in `next.config.ts`, and
   submit `https://<domain>/sitemap.xml` to Google Search Console.

### Testing bookings: things to know

- **Every test order is a real order** in the operator's account. Cancel
  it afterwards, and refund it if it was paid.
- **Repeating an identical booking replays the first order** instead of
  making a new one: the idempotency key is product + start time + email +
  party + discount code. Change the date or the email for each test.
- **A deploy that lands while a checkout page is open** makes the next
  submit fail with "This page couldn't load". Reload and try again.
- **Booking questions asked per guest are not handled yet.** Questions
  asked once per booking are.

## Make it yours

Start with **`lib/site.ts`**. It holds the name, the description, the
location, every sentence on the front page, and `hiddenProducts`, the
Kong products to leave off this site — words only, no wiring.
Change them and the site is yours. Each one also reads an environment
variable first, so one deployment can be rebranded without a code change.

Then `app/globals.css` for colour and type, and `app/icon.svg` for the
favicon. See *Restyling it* below.

## Hosting it on Kong

Kong hosts custom sites itself, on the same addresses as its own sites:
the live address, a preview link, and a custom domain when one is
connected. This repository is ready for it as it is. Kong's shared deploy,
[kong-site-deploy](https://github.com/bookwithkong/kong-site-deploy),
uses this repository's defaults:

| Step | Command |
|---|---|
| install | `npm ci` |
| check | `npm run typecheck && npm run lint` |
| build | `npm run build:kong` (OpenNext, then `wrangler deploy --dry-run` into `.kong/worker`) |

`.github/workflows/deploy-to-kong.yml` runs it on every push to `main`.
To turn it on, in your GitHub repository's settings:

1. **Make a deploy token.** In the Kong dashboard, signed in to the
   operator's organization: **Website → Site**, custom site settings,
   **Deploy tokens**. It is shown once.
2. **Store it** as the Actions secret `KONG_DEPLOY_TOKEN`. The token
   decides which organization's site the deploy reaches.
3. **Set the Actions variable `KONG_ENVIRONMENT`** to `production`, or to
   `staging` for a token from Kong's staging dashboard. Until it is set
   the job is skipped, so a fresh clone does not fail its first push.
4. **Push to `main`**, or run the workflow by hand from the Actions tab.
   The run's summary shows the deploy's status and address.

A deploy reaches guests only once the operator's live site is set to the
custom site in Kong. Until then it is on the preview link.

**What Kong provides at runtime:** `KONG_API_ORIGIN` and
`KONG_ORGANIZATION_SLUG`, to the server only. That is all the site needs:
the name, timezone and currency are read from Kong per request. The shared
deploy builds with no environment, and the build never needs Kong: with no
slug, no products or no answer from Kong, the product page builds a
placeholder and the home page says there is nothing to book yet.

`open-next.config.ts` and `wrangler.jsonc` are build configuration only.
Kong decides the Worker's bindings, variables and routes, and ignores
anything else set there. Check a build locally before pushing:

```bash
npm run typecheck && npm run lint && npm run build:kong
```

## Remembering past bookings

A returning guest sees their previous references on the sign-in form and
fills one in with a tap, instead of hunting for a confirmation email.

Stored in `localStorage`: the **reference and the product name only** —
never the guest token, never the surname. The token can cancel and
reschedule, so it stays in an httpOnly cookie that scripts cannot read. A
reference on its own opens nothing, because signing in also needs the
surname. There is a "Forget these" control for shared computers.

See `lib/recent-bookings.ts`.

## Changing it with an AI agent

Expected, and the repo is set up for it. **`AGENTS.md` is the brief** —
Claude Code, Cursor and the rest read it automatically. It records the
rules that are expensive to rediscover: never re-add the server's price
rows, never cache a guest's own data, never parse a slot time as an
instant, never render a control without asking the booking first.

Point your agent at it and ask for what you want. Then:

```bash
npm run verify     # typecheck, lint, production build
```

Treat that as the bar, not a rendering dev server. Several of the rules
in `AGENTS.md` fail only in a production build, only for a second
visitor, or only in another timezone — a page that looks right on your
machine is not evidence.

## How it is laid out

```
app/
  page.tsx                    catalogue — server-rendered, streamed, uncached
  products/[code]/page.tsx    one product; the booking panel is the only client part
  checkout/                   guest details -> createOrder (a Server Action), then payment
  kong/graphql/route.ts       the booking panel's relay to Kong: queries only, no-store
  manage/                     find a booking, see it, cancel it
  manage/[token]/             the link in Kong's emails: signs the guest in, then /manage
  manage/reschedule/[ref]/    pick a new departure
components/
  ui/                         button, field, callout, reveal, sticky bar
  booking-panel.tsx           the only component that asks Kong anything from the browser, through /kong/graphql
  gallery.tsx                 the photographs, and the lightbox they open in
  itinerary.tsx faqs.tsx prose.tsx
lib/
  site.ts                     your copy, hidden products, and optional name overrides
  config.ts                   the code defaults, used only when Kong cannot say
  organization.ts             the operator's name, timezone and currency, from Kong per request
  catalogue.ts                the products this site sells
  selection.ts                reads a checkout link, yours or Kong's
  locale.ts                   the one locale dates and prices use
  kong.ts                     TWO clients — see below. Server only
  money.ts                    prices with their currency, for server and browser
  guest-session.ts            the guest's token, in an httpOnly cookie
open-next.config.ts           Kong hosting build (OpenNext); build config only
wrangler.jsonc                Kong hosting build (Worker bundle); build config only
.github/workflows/
  deploy-to-kong.yml          Kong's shared deploy, on every push to main
```

### What is yours and what is the package's

Everything above is yours to change. The parts whose shape is **not**
negotiable — talking to Kong, and the booking state machine — come from
[`@bookwithkong/storefront`](https://www.npmjs.com/package/@bookwithkong/storefront),
and this repository is mostly a demonstration of how to hold it.

| From the package | Used here |
|---|---|
| `createStorefrontClient` | `lib/kong.ts`, and again in `components/booking-panel.tsx` for the browser, pointed at `/kong/graphql` |
| `useBooking` (from `@bookwithkong/storefront/react`) | the whole booking panel — availability, quotes, the Book Now label |
| `resolveBookingSelection` | narrowing a product to the selected option's tiers, with your own fields still typed |
| `getCalendarDate`, `getCurrentYearMonthInTimezone`, `isViewingCurrentMonth` | the calendar, so dates stay in the operator's timezone |
| `guest.login`, `guest.session(token)` | `app/manage/` — lookup, cancel, reschedule. Always reached through `kongLive`, never the cached client |
| `createOrder` | `app/checkout/actions.ts` — on the server, through `kongLive`, with an idempotency key; redirects to `order.checkoutUrl` when there is something to pay |

**Read the package's own README on npm.** It is the reference for this
template and it is long on purpose — the client and its errors,
idempotency on order creation, finishing on your own site, `kong.guest`,
`useBooking`, and why you render the price rows rather than rebuilding
them. Nothing in that contract is restated here, because a second copy of
an API reference is a copy that goes out of date.

Two consequences worth knowing before you reach for something else:

- **You rarely need to write GraphQL.** The package ships documents for
  availability, quotes, order creation and everything under `kong.guest`.
  The queries in `lib/kong.ts` exist only because the *catalogue* is yours
  to shape — which fields a card shows is a design decision, not a
  protocol one.
- **The version is pinned in `package.json`.** Check its changelog before
  bumping; `useBooking` returns the state this panel is built around.

### Two clients, on purpose

`lib/kong.ts` exports `kong` and `kongLive`. **Nothing is cached** — both
set `cache: 'no-store'`, so every read reaches Kong and a price change or
a newly published product shows up on the next request.

They are still two clients, as a guard rail rather than a behaviour. If
you ever want the catalogue cached again, put it on `kong` and leave
`kongLive` alone — the two names are the only thing stopping a cache
added for the catalogue from quietly catching guest reads too. A cached
read of somebody's booking shows stale state at best and, on a shared
server, can serve one guest's order to the next person who asks.
**Caching is a per-query decision — there is no safe global answer.**

Because the reads are uncached, `cacheComponents` will not prerender a
route that makes one outside a `<Suspense>` boundary; it fails the build
rather than shipping a slow page. The catalogue and product pages put
their Kong reads inside one, so the shell is still static and only the
data streams in. The trade is that every visitor's page view now reaches
Kong from your server, sharing one rate-limit bucket.

### The guest's session

`createOrder` returns a `guestToken`. Checkout stores it in an **httpOnly**
cookie, which is why a guest returning from the payment processor is
already signed in and why nothing sensitive travels in the return URL.

Not `localStorage`: the token can cancel a booking, so one readable by
page scripts is one XSS away from a stranger cancelling someone's holiday.

## Restyling it

- **Colour and type**: `app/globals.css`. Every colour is a token on
  `:root`, redefined once for dark mode. Fonts are two `next/font` imports
  in `app/layout.tsx`.
- **Buttons, fields, callouts**: `components/ui/`. Variants describe
  intent (`primary`, `secondary`, `ghost`), not colour, so renaming the
  palette does not strand them.
- **Motion**: the keyframes live in `globals.css` and are switched off
  under `prefers-reduced-motion`. If you add a reveal animation, reset the
  hidden state there too — an element parked at `opacity: 0` whose
  animation is disabled is not unanimated, it is invisible.
- **Favicon**: replace `app/icon.svg`.

## Things worth keeping

A few behaviours look like details and are not:

- **Render the price rows the server composed**, in order, and never add
  them up yourself. `priceBreakdown` already accounts for the operator's
  tax regime; recombining the parts is the bug it exists to prevent.
- **Honour `suppressPriceDisplay`** — it is the operator saying "do not
  show this guest a price".
- **Use `cancellationInfo.canCancel` and `canReschedule`** to decide
  whether to render a control. They are false when the operator does not
  allow self-service, and when the booking is cancelled, completed or
  inside its cutoff — so the button disappears for the same reasons the
  server would refuse.
- **Slot times arrive as `startDate` + `startTime` in the operator's
  timezone.** Format the parts. Passing them through `new Date()`
  reinterprets them in the server's zone and moves the departure.
- **`cheapestBookableTotalCents`, not a tier price**, for any "from"
  figure — it includes mandatory charges and tax.
- **A refusal is not an error.** `cancelBooking` and `rescheduleBooking`
  answer `{ success, message }`; a `false` with a message is the
  operator's rules, written for the guest. Show it.

## Kong's links land here

Kong links guests to an operator's product pages and checkout: in
emails, and from its assistant Nora on WhatsApp and in chat. When this
site is served at the operator's own address, those links reach it, so
it answers them in Kong's format:

- **`/products/<code>`** is the product page, with `?option=<option name
  slug>` choosing an option. (`/book/<code>`, the old address, redirects
  here.)
- **`/checkout?d=…`** reads `d` as plain JSON (this site's own booking
  panel) or as URL-safe base64 JSON (Kong's links). See
  `lib/selection.ts`. A selection for another organization is refused.

Keep both if you restyle. A product page at another address still works
for your own visitors, but a guest following Kong's link gets Kong's
page instead of yours.

## Payment

Checkout creates the order on the server, then sends the guest to Kong's
own payment page: `createOrder` answers with `order.checkoutUrl` whenever
the order still needs paying, and `app/checkout/actions.ts` redirects
there. After paying, Kong brings the guest back to `returnUrl` (this
site's `/manage`), already signed in. An order with nothing to pay now,
because it is free or waits for the operator's approval, comes back with
no `checkoutUrl` and checkout shows Kong's own status instead.

Never drop that redirect. Without it the guest reads a confirmation, the
order sits unpaid, and the operator sees nothing confirmed.

## Not included

A payment form of your own (Kong's payment page takes the card), liability
waivers, booking questions asked per guest (questions asked once per
booking are), and review collection. Everything else a guest-facing
booking site needs is here.

## Appendix: hosting it yourself

Kong hosting (above) is the supported path. The site is also an ordinary
Next.js app, so anywhere that runs Next will do, with `npm run build` and
`npm run start` and the environment variables from the table at the top.
Two things narrow the field, and they are worth knowing before you pick:

**It needs a real Node runtime, not static file hosting.** Checkout creates
the order through a Server Action, the guest area is rendered per request,
and the catalogue is fetched live on every request. A static export breaks
all three — and would also break the photographs, because Kong's signed
image urls expire an hour after the build. Any plan advertised as "static
site hosting" is the wrong one.

**Host near Kong.** The Storefront API runs in **Singapore**. Every
server-rendered page and every checkout makes its Kong calls from your
server, so a host in Virginia adds a Pacific round trip to the one request
a guest is waiting on. Pick the closest region your provider offers.

| Host | Free tier | Pros | Cons |
|---|---|---|---|
| **Vercel** | Hobby — **non-commercial only** | Next.js is their own framework, so nothing needs configuring. Partial prerendering, ISR and Server Actions are all first-class. Fastest path from repo to url. | Selling tours is commercial use, so a real storefront needs Pro — see below. Functions default to US East, away from Kong. |
| **Render** | Yes, and no commercial restriction | A plain Node web service, set up in a few clicks. Singapore region available. The free tier is genuinely usable for showing people. | Free instances sleep after about 15 minutes idle and take a while to wake. Render's own docs say the free tier is not for production. |
| **Hostinger** | None — 30-day money-back instead | Cheap, predictable monthly cost. Full control of the box, Singapore datacentre, and a managed Node option if you would rather not run one. | Shared plans cannot run this at all; you need VPS or Node.js hosting. On a plain VPS you own the updates, the process manager and the certificates. Introductory prices renew higher. |

**If you are only showing it to someone, Render's free tier is the one.**
It is the only one of the three that is both free and unrestricted, which is
why the [demo above](#see-it-running) runs there. **If you are actually
selling, pick on region and operating cost** — Vercel Pro for the least
work, Hostinger for the lowest predictable bill.

Netlify, Railway, Fly and your own box are equally fine; they are just not
documented here.

### Render

1. Push this to your own GitHub repository.
2. In Render, **New → Web Service**, point it at the repo, runtime Node,
   region Singapore, build command `npm ci && npm run build`, start
   command `npm run start`.
3. Set the environment variables from the table at the top.

Render builds with `npm run build` and serves with `npm run start`. The
free instance type sleeps after about fifteen minutes of inactivity and can
take up to a minute to wake, which is fine for showing someone and not for
a real storefront — move to a paid instance before you advertise it.

The [demo above](#see-it-running) is this repository deployed exactly this
way, on the free plan, so what you get from these three steps is what you
are looking at. It does not use Kong hosting.

### Vercel

`npx vercel` from this directory, or import the repository at
vercel.com/new. Next.js is Vercel's own framework, so nothing needs
configuring; add the environment variables and deploy. Partial prerendering
and streaming are native there.

**The free Hobby plan does not cover this.** Vercel's
[fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)
restrict Hobby to non-commercial personal use, and taking payment from
visitors is their own example of commercial use — which is the entire point
of this template. Commercial deployments need Pro, and Vercel reserves the
right to remove a Hobby deployment without notice. Use Hobby to try it;
upgrade before you take a booking.

One thing is worth configuring. Vercel runs functions in **Washington DC**
by default, and Kong is in Singapore — so checkout, the guest area and every
catalogue regeneration would cross the Pacific. Add a `vercel.json`:

```json
{ "regions": ["sin1"] }
```

Use whichever region is nearest you if your operator is elsewhere.

### Hostinger

Hostinger runs this on its
[VPS or Node.js](https://www.hostinger.com/nodejs-hosting) plans, which give
you a real Node runtime, SSR, ISR and API routes. Point the plan at your
repository, set Node 20+, build with `npm run build` and serve with
`npm run start`. Choose the Singapore datacentre if Kong is your backend.

There is no free tier — the trial is a 30-day money-back guarantee rather
than a free plan, so budget for it from day one. The advertised price is
also an introductory rate on a long commitment and renews higher; check the
renewal figure, not the headline, before comparing it with Render or Vercel.

**Not on shared hosting.** Hostinger's shared plans do not run a persistent
Node process — they can host a static export, which this app cannot produce
for the reasons above. If you are on a shared plan today, this needs an
upgrade rather than a workaround.

### Netlify, Railway, Fly, your own box

All fine. The only requirements are Node 20+, `npm run build`, and
`npm run start`.

### After it is up: two things, in this order

**1. Declare the deployed origin in Kong.** Website → Custom site, exactly
as it appears in the browser (`https://tours.example.com`, no trailing
slash). Until you do, availability and prices work but checkout refuses
the booking's return address.

**2. Set `NEXT_PUBLIC_SITE_ORIGIN` to the same value.** It is the
post-payment return destination, and a mismatch does not degrade quietly
— the booking fails.

A useful order of operations: deploy, copy the real URL, declare it in
Kong, set the variable, redeploy.

### Your own domain

Point a CNAME at your host and add the domain there — all three above
issue certificates automatically. Then **redo both steps above with the
new origin**, because `https://tours.example.com` and
`https://my-site.onrender.com` are different origins and Kong knows the
difference.
