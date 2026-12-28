# Working on this storefront

A booking site built on [`@bookwithkong/storefront`](https://www.npmjs.com/package/@bookwithkong/storefront),
talking to Kong's Storefront API. Clone-and-customise is the intended use,
and changing it with an agent's help is expected — this file is what makes
that safe.

Read this before changing anything. The rules below are not style
preferences; each one is a bug that has already happened.

## Verify your work

```bash
npm run verify     # typecheck, lint and a production build
npm run build:kong # the build Kong hosting deploys; run it too when you
                   # change dependencies, config or anything server-side
```

Run them before you claim to be finished. `typecheck` runs `next typegen`
first: Next's route types (`LayoutProps`, `PageProps`) do not exist until
it has, and a fresh clone fails `tsc` without them. Kong's shared deploy
runs `npm run typecheck && npm run lint`, then `npm run build:kong`, so a
site that fails either does not deploy. A dev server that renders is not
evidence: several of the rules below fail only in a production build, only
on a second visitor, or only in another timezone.

There are no unit tests. The build and the typechecker are the safety net,
so **do not weaken types to make something compile** — a cast past an
error is how the one bug this template documents most loudly got in.

## Where things go

| Want to change | Edit |
|---|---|
| Wording, hero copy, a name that differs from Kong's | `lib/site.ts` — words only, no wiring |
| Fallbacks used when Kong cannot be reached | `lib/config.ts` |
| Colour, type, spacing tokens | `app/globals.css` |
| Buttons, inputs, callouts | `components/ui/` |
| Favicon | `app/icon.svg` |
| What the catalogue queries | `lib/kong.ts` |

Prefer editing `lib/site.ts` over editing JSX. Most "change the copy"
requests are satisfied there, and a change there cannot break a query.

## Rules that must not be broken

**Never re-add the price rows.** `priceBreakdown` is composed by the
server and already accounts for the operator's tax regime. Render the rows
in order. Summing `amountCents + taxCents` yourself double-charges tax for
every tax-inclusive operator — this has shipped three times on other
surfaces.

**Never cache a guest's own data.** `lib/kong.ts` exports two clients and
NEITHER is cached today — `kong` (catalogue) and `kongLive` (anything
belonging to one guest) both set `no-store`. The split survives as a guard
rail: if you reintroduce caching, it goes on `kong` and never on
`kongLive`. A cached read of a booking shows stale state at best and, on a
shared server, serves one guest's order to the next person who asks.

Uncached reads cannot be prerendered under `cacheComponents` unless they
sit inside a `<Suspense>` boundary — the BUILD fails, which is where you
want to find out. Keep the Kong reads on `app/page.tsx` and
`app/products/[code]` inside theirs.

**Never put the guest token in `localStorage` or a URL.** It can cancel
and reschedule. It lives in an httpOnly cookie (`lib/guest-session.ts`),
which is also why nothing sensitive rides the post-payment redirect.

`lib/recent-bookings.ts` does use localStorage, and does not break this
rule — it stores the order REFERENCE and a product name, never the token
and never the surname. A reference alone opens nothing, because
`guest.login` wants a surname with it. Keep it that way: storing both
halves would turn a convenience into a credential pair sitting in plain
text on a possibly shared computer.

**Never run a slot time through `new Date(dateString)`.** Kong returns
`startDate` and `startTime` already in the OPERATOR's timezone. Format the
parts. Parsing them as an instant reinterprets them in the server's zone
and silently moves the departure — the site will look right to you and be
wrong for everyone elsewhere.

**Never render a control without asking the booking first.**
`cancellationInfo.canCancel` and `canReschedule` are false when the
operator has self-management switched off, and when the booking is
cancelled, completed or inside its cutoff. A button that invites a click
the server will refuse is worse than no button.

**Never treat `success: false` as an error.** `cancelBooking` and
`rescheduleBooking` return `{ success, message }`. A `false` is the
operator's rules answering, with a message written for the guest. Show it
verbatim.

**Honour `suppressPriceDisplay`.** It is the operator saying "do not show
this guest a price".

**Use `cheapestBookableTotalCents` for any "from" figure.** A tier price
excludes mandatory charges and tax, so "from 20" becomes 35 at checkout.

**Reduced motion must not hide content.** Animations that start at
`opacity: 0` need their hidden state reset in the
`prefers-reduced-motion` block too — see `.reveal` in `app/globals.css`.
An element parked at `opacity: 0` whose animation is disabled is not
unanimated, it is invisible.

**Never read `localStorage` during render.** It does not exist on the
server, so the server's HTML and the browser's first render disagree —
a hydration mismatch. Start empty and fill in from an effect, and defer
the `setState` (see `lib/recent-bookings.ts` and
`components/ui/reveal.tsx`): a synchronous `setState` inside an effect
re-renders before paint and the linter will reject it.

## One thing that fails outside this repo

**`NEXT_PUBLIC_SITE_ORIGIN` must be declared in Kong exactly**
(Website → Custom site). It is the post-payment return destination, and an
undeclared one **fails the booking** rather than being ignored, because a
redirect target that silently did not apply would be an open redirect.

If a booking fails at checkout, check this before reading any code.

## The operator's details come from Kong at runtime

**Never read the operator's timezone, currency, name or slug from a
`NEXT_PUBLIC_` variable in new code.** Those are fixed at build time, and
Kong's shared deploy builds with no environment, so they would be the code
defaults on every site. Server code awaits `getOrganization()`
(`lib/organization.ts`); browser code gets the values as props from the
server, as the booking panel does. `money()` takes the currency as an
argument for the same reason.

**`getOrganization()` is an uncached read.** A component that awaits it
must sit inside a `<Suspense>` boundary, or the build fails. The header
streams the name into a small boundary of its own for this reason.

**Never let the build depend on Kong.** `generateStaticParams` must return
at least one entry under Cache Components, so it falls back to a
placeholder code when Kong has no products, no slug or no answer. Keep that
fallback, and call `connection()` before any Kong read whose error you
catch in prerendered code, so the build's abandoned fetches are not caught
and baked in as "Kong failed".

## The browser talks to Kong only through `/kong/graphql`

**Never point a browser client straight at Kong.** The booking panel's
client uses `endpoint: '/kong/graphql'`, and `app/kong/graphql/route.ts`
passes the query to `KONG_ORIGIN`, the server's own config. A direct call
would need its own API origin baked into the bundle, which can disagree
with the server's, and this site's exact origin declared for CORS on every
address it answers on. Both have already broken the panel.

**The relay passes queries only.** It refuses any document containing
`mutation` or `subscription`, caps the body at 64 KB and never caches.
Orders, sign-in and anything with a guest token stay in server actions.

**Never import `@/lib/kong` from a `'use client'` file**, except
`import type`. It ships the server's clients to the browser. Prices come
from `@/lib/money`.

**An availability error is not a sold-out month.** `useBooking` swallows a
failed read and clears the slots. The panel wraps `fetchAvailability` to
notice, and shows an error. Keep that wrapper.

## Three ways a product is booked

`components/booking-panel.tsx` picks one from the product's `template`:

- **Tours and events** (`SCHEDULED_ACTIVITY`, `EVENT`): a date, then one of Kong's departures.
- **Stays** (`ACCOMMODATION`): a check-in day, then how many nights.
- **Everything else** (rentals, appointments, admission): a date, a start time, then how long.

For stays and the rest, every start Kong returns carries `availableEndDateTimesUtc`: the ends Kong will accept, already cut to closing time and the operator's minimum, maximum and step. Offer exactly those. Do not build ends from the product's settings yourself. Send the range's real length as the duration: `useBooking` defaults it to the product's minimum in the product's own unit, so a "1" meaning one hour would be stored as one minute.

## Changing the Kong queries

`lib/kong.ts` holds the GraphQL this site sends. The package ships
documents for the things whose shape is not negotiable — availability,
quotes, order creation, and everything under `kong.guest` — so you rarely
need to write GraphQL at all.

If you do add a field, add it to the query AND to the TypeScript type in
the same change. A type claiming a field the query does not select is
worse than no type: it turns something the caller would have guarded into
something the compiler promised was safe.

The full contract is published at
`docs/storefront/schema.graphql` in Kong's own repository, and the package
exports typed results for everything it wraps.

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
