import { createStorefrontClient } from '@bookwithkong/storefront'
import { DEFAULTS } from '@/lib/config'

/**
 * The one Kong this site talks to, read on the server only.
 *
 * Kong hosting sets KONG_API_ORIGIN; a local `.env` can point it at
 * staging. The browser never sees it: the booking panel reaches Kong
 * through this site's own /kong/graphql relay, which uses this same value,
 * so the page and the panel cannot end up on different Kongs.
 */
export const KONG_ORIGIN = (process.env.KONG_API_ORIGIN || DEFAULTS.apiOrigin).replace(/\/+$/, '')

/** Whose catalogue this site sells. Kong hosting sets it on the server. */
export const ORGANIZATION_SLUG = process.env.KONG_ORGANIZATION_SLUG || DEFAULTS.organizationSlug

/**
 * One client for the whole site.
 *
 * Module scope, not per request: it holds no state, so a second one buys
 * nothing. The env vars live here, in your config — the package reads no
 * environment itself, because `process.env` does not exist in a browser
 * and no variable name is portable across bundlers.
 */
export const kong = createStorefrontClient({
  organizationSlug: ORGANIZATION_SLUG,
  origin: KONG_ORIGIN,

  /**
   * Catalogue reads, and NOT cached.
   *
   * This client used to opt into `force-cache` with a five-minute
   * revalidate, which let the catalogue pages serve statically. That is
   * gone: every read now goes to Kong, so a price change or a newly
   * published product appears on the next request rather than up to five
   * minutes later.
   *
   * Two consequences, both handled rather than discovered:
   *
   * 1. `cacheComponents` refuses to prerender a route that reads uncached
   *    data outside a `<Suspense>` boundary — it fails the BUILD, which is
   *    the right place to find out. `app/page.tsx` and `app/products/[code]`
   *    put their Kong reads inside one, so the shell is still static and
   *    only the data streams.
   * 2. Every visitor's page view now reaches Kong from THIS server, so
   *    they share one rate-limit bucket. Fine for an operator's own
   *    storefront; watch it if you put a large catalogue behind this.
   */
  fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
})

/**
 * A SECOND client, for anything belonging to one guest.
 *
 * Identical to `kong` today, because nothing is cached any more. Kept
 * separate on purpose, as a guard rail rather than a behaviour: the two
 * names are the only thing stopping someone reintroducing a cache on the
 * catalogue and silently catching guest reads in it.
 *
 * If you ever put caching back, put it on `kong` and leave this one
 * alone. A cached read of someone's booking shows stale state at best
 * and, on a shared server, can serve one guest's order to the next person
 * who asks. Caching is a per-QUERY decision; there is no safe global
 * answer, which is why there are two of these and not one.
 */
export const kongLive = createStorefrontClient({
  organizationSlug: ORGANIZATION_SLUG,
  origin: KONG_ORIGIN,
  fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
})

/**
 * The operator as Kong describes it: what the site is called, and the
 * timezone and currency every time and price is shown in. Read per request
 * by lib/organization.ts, so a change in Kong shows on the next page view.
 */
export const ORGANIZATION_QUERY = `
  query Organization($organizationSlug: String!) {
    publicOrganizationDetails(organizationSlug: $organizationSlug) {
      name description timezone currencyCode city countryCode
    }
  }
`

export interface KongOrganization {
  name: string
  description: string | null
  timezone: string | null
  currencyCode: string | null
  city: string | null
  countryCode: string | null
}

/** Only the fields these pages render. Add what you need; nothing is fixed. */
export const PRODUCTS_QUERY = `
  query Products($organizationSlug: String!) {
    publicProductsByOrganization(organizationSlug: $organizationSlug) {
      totalCount
      edges {
        node {
          productCode
          name
          shortDescription
          heroImageUrl
          cheapestBookableTotalCents
          # Listing-only facts worth putting on a card. There is no
          # tagline on PublicProductListing -- that lives on
          # PublicProductDetails, and asking for it here is a 400.
          nextAvailableDate
          availableSlots7d
        }
      }
    }
  }
`

export const PRODUCT_QUERY = `
  query Product($organizationSlug: String!, $productCode: String!) {
    publicProductDetails(organizationSlug: $organizationSlug, productCode: $productCode) {
      productCode organizationSlug name description template
      tagline shortDescription
      heroImageUrl
      galleryImages { url alt role sortOrder }
      inclusions exclusions whatToBring
      itinerary { itemName description durationMinutes location }
      faqs { question answer }
      reviewSummary { averageRating totalReviews }
      minBookingCapacity maxBookingCapacity
      rentalConfig { durationUnit }
      appointmentConfig { durationUnit durationMode }
      accommodationConfig { endTimeConstraint }
      scheduledActivityConfig { durationUnit fixedDurationValue }
      eventConfig { fixedDurationValue }
      generalAdmissionConfig { fixedDurationValue }
      pricingTiers { pricingTierId name isActive priceCents defaultQuantity minQuantity maxQuantity }
      options {
        id optionName sortOrder description
        minBookingCapacity maxBookingCapacity
        rentalConfig { durationUnit }
        appointmentConfig { durationUnit durationMode }
        accommodationConfig { endTimeConstraint }
        scheduledActivityConfig { durationUnit fixedDurationValue }
        eventConfig { fixedDurationValue }
        generalAdmissionConfig { fixedDurationValue }
        pricingTiers { pricingTierId name isActive priceCents defaultQuantity minQuantity maxQuantity }
        addOns {
          addOnId name description priceCents constraintType maxQuantity
          heroImageUrl effectiveAmountThresholdCents quantityPerUnit
          displaySurfaces sortOrder
        }
      }
    }
  }
`

/**
 * A product image as Kong returns it.
 *
 * NOTE the lifetime. Media that lives in a private bucket comes back as a
 * SIGNED url that expires one hour after the query — the token carries its
 * own `exp`. Media in a public bucket comes back unsigned and permanent.
 * Kong returns both shapes from the same field, so you cannot tell which
 * you have without decoding the url.
 *
 * This used to be a hazard here: the product pages were prerendered with a
 * five-minute revalidate, and a signed url baked into static HTML renders
 * fine at build time and 404s an hour later. Dropping the cache removes
 * the problem rather than managing it — the urls are now fetched on the
 * request that renders them, so they are always minutes old at most.
 *
 * It comes back the moment anything caches these pages again. If you
 * reintroduce caching, either revalidate well inside the hour, or proxy
 * images through your own route and re-fetch the url per request — which
 * also stops the token appearing in your HTML. A fully static export
 * breaks either way. That is a property of the API, not of Next.
 */
export interface ProductImage {
  url: string
  alt: string | null
  role: string | null
  sortOrder: number | null
}

export interface ProductSummary {
  productCode: string
  name: string
  shortDescription: string | null
  heroImageUrl: string | null
  cheapestBookableTotalCents: number | null
  /** ISO datetime of the next bookable departure, or null if nothing is. */
  nextAvailableDate: string | null
  /** How many departures exist in the next seven days. */
  availableSlots7d: number | null
}

/**
 * The extra fields a home-page card wants, which the LISTING does not carry.
 *
 * `tagline` and `inclusions` live only on PublicProductDetails. Fetching
 * details per product is an N+1, and that is a real cost — fine for the
 * handful of experiences a boutique operator sells, wrong for a catalogue
 * of fifty. If yours is large, drop this query and build cards from the
 * listing alone; every field on it is already enough for a grid.
 */
export const PRODUCT_CARD_QUERY = `
  query ProductCard($organizationSlug: String!, $productCode: String!) {
    publicProductDetails(organizationSlug: $organizationSlug, productCode: $productCode) {
      productCode
      tagline
      inclusions
      scheduledActivityConfig { durationUnit fixedDurationValue }
    }
  }
`

export interface ProductCardExtras {
  productCode: string
  tagline: string | null
  inclusions: ReadonlyArray<string> | null
  scheduledActivityConfig: {
    durationUnit: string | null
    fixedDurationValue: number | null
  } | null
}

/**
 * A fixed duration, as a guest would say it.
 *
 * Kong reports the unit alongside the number, so this converts rather than
 * assuming minutes — a value of 2 means two HOURS or two MINUTES depending
 * on the unit, and guessing produces a "2 minute cruise".
 */
export function describeDuration(
  config: ProductCardExtras['scheduledActivityConfig']
): string | null {
  const value = config?.fixedDurationValue
  if (value == null || value <= 0) return null
  const minutes =
    config?.durationUnit === 'HOURS'
      ? value * 60
      : config?.durationUnit === 'MINUTES'
        ? value
        : null
  if (minutes == null) return null
  if (minutes % 60 === 0) {
    const h = minutes / 60
    return `${h} hour${h === 1 ? '' : 's'}`
  }
  return `${minutes} min`
}

/**
 * What the checkout page shows alongside the form.
 *
 * The photograph matters: a guest about to hand over money should see
 * the thing they are buying, not a grey form. The option name matters
 * because a product with several options sells very different
 * experiences under one title.
 */
export const CHECKOUT_SUMMARY_QUERY = `
  query CheckoutSummary($organizationSlug: String!, $productCode: String!) {
    publicProductDetails(organizationSlug: $organizationSlug, productCode: $productCode) {
      name
      tagline
      heroImageUrl
      options { id optionName customFields { ...BookingQuestion } }
    }
  }

  fragment BookingQuestion on RenderableCustomField {
    id label description fieldType isRequired scope placeholder sortOrder
    fieldOptions {
      ... on SelectFieldOptions { options { label value } }
      ... on RadioFieldOptions { options { label value } }
      ... on CheckboxFieldOptions { options { label value } }
    }
  }
`

/**
 * A question the operator asks at booking: pick up point, weight,
 * dietary needs. Set per product in Kong, so each product can ask for
 * different things. A required one left unanswered makes Kong refuse the
 * order, so checkout asks every one of them.
 */
export interface BookingQuestion {
  id: string
  label: string
  description: string | null
  /** text, number, date, select, radio, checkbox and so on. */
  fieldType: string
  isRequired: boolean
  /** PER_BOOKING is asked once. Anything else is asked per guest. */
  scope: string | null
  placeholder: string | null
  sortOrder: number | null
  fieldOptions: { options?: Array<{ label: string; value: string }> } | null
}

export interface CheckoutSummary {
  name: string
  tagline: string | null
  heroImageUrl: string | null
  options: Array<{
    id: string
    optionName: string
    customFields: BookingQuestion[] | null
  }>
}

/**
 * Prices are formatted by `lib/money.ts`. Re-exported here for the server
 * files that already import it from this module. Browser code must import
 * it from `@/lib/money` instead: importing anything from this file puts
 * the server's Kong clients in the browser bundle.
 */
export { money } from '@/lib/money'
