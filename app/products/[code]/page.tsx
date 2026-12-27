import { Suspense } from 'react'
import { connection } from 'next/server'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { kong, PRODUCT_QUERY } from '@/lib/kong'
import { listProducts } from '@/lib/catalogue'
import { isListed } from '@/lib/site'
import { getOrganization, getSiteOrigin } from '@/lib/organization'
import { JsonLd } from '@/components/json-ld'
import { BookingPanelClient } from '@/components/booking-panel-client'
import type { StarterProduct } from '@/components/booking-panel'
import { SiteFooter, SiteHeader } from '@/components/site-chrome'
import { Itinerary } from '@/components/itinerary'
import { Faqs } from '@/components/faqs'
import { Prose } from '@/components/prose'
import { Gallery } from '@/components/gallery'

/**
 * Build a shell per product, at build time.
 *
 * Only the SHELL is prerendered now — the product itself is an uncached
 * read that streams in behind the Suspense boundary below. What this
 * still buys is a known list of codes, so each product gets its own
 * static chrome to paint immediately instead of waiting on Kong for the
 * whole page.
 *
 * A code that is not in this list still works; it renders on demand.
 *
 * It must never fail the build, and must never return an empty list:
 * under cacheComponents an empty list is a build error. A new operator
 * has no published products yet, Kong's shared deploy builds with no
 * environment (so no slug), and Kong may simply be unreachable from the
 * build machine. In all three the build gets one placeholder code. Its
 * shell is built like any other, and a request for it answers 404 because
 * Kong has no such product.
 */
const PLACEHOLDER_CODE = '__no-products-at-build'

export async function generateStaticParams() {
  try {
    const { products } = await listProducts()
    if (products.length > 0) return products.map(p => ({ code: p.productCode }))
  } catch (error) {
    console.warn('[build] could not list products; building a placeholder product page', error)
  }
  return [{ code: PLACEHOLDER_CODE }]
}

/** Real per-page titles, rather than one title for the whole site. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  if (!isListed(code) || code === PLACEHOLDER_CODE) return {}
  // Per request, like the page. Without this, the build's abandoned fetch
  // would land in the catch below and bake an empty title into the page.
  await connection()
  // A title is not worth an error page: if Kong fails here, the page
  // itself reports it, and the title falls back to the site's name.
  const product = await kong
    .request<{ publicProductDetails: StarterProduct | null }>(PRODUCT_QUERY, {
      organizationSlug: kong.organizationSlug,
      productCode: code,
    })
    .then(data => data.publicProductDetails)
    .catch(() => null)
  if (!product) return {}
  const description = product.shortDescription ?? product.tagline ?? undefined
  return {
    title: product.name,
    description,
    alternates: { canonical: `/products/${code}` },
    openGraph: {
      title: product.name,
      description,
      url: `/products/${code}`,
      ...(product.heroImageUrl ? { images: [{ url: product.heroImageUrl }] } : {}),
    },
  }
}

/** A list Kong returns as plain strings, rendered as a checked/crossed column. */
function Included({
  title,
  items,
  included,
}: {
  title: string
  items: ReadonlyArray<string>
  included: boolean
}) {
  if (items.length === 0) return null
  return (
    <div>
      <h3 className="eyebrow text-muted">{title}</h3>
      <ul className="mt-4 space-y-3">
        {items.map(item => (
          <li key={item} className="flex gap-3 text-base leading-relaxed">
            <span
              aria-hidden
              className={`mt-[0.3125rem] shrink-0 ${included ? 'text-accent' : 'text-muted'}`}
            >
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                {included ? (
                  <path
                    d="M1.5 7l3.5 3.5L11.5 3"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : (
                  <path
                    d="M2.5 2.5l8 8m0-8l-8 8"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                )}
              </svg>
            </span>
            <span className={included ? 'text-foreground' : 'text-muted'}>
              {item}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * One product, with the booking panel beside it.
 *
 * The product is fetched on the SERVER and handed to a Client Component
 * as a prop. That matters for more than performance: `useBooking` needs a
 * referentially stable `product`, and a prop from a server render is
 * stable by construction. Building the object inside the client render
 * would make the hook spin.
 */
async function Product({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  // Left off this site in lib/site.ts, though still bookable in Kong.
  if (!isListed(code)) notFound()

  const [data, organization, origin] = await Promise.all([
    kong.request<{ publicProductDetails: StarterProduct | null }>(PRODUCT_QUERY, {
      organizationSlug: kong.organizationSlug,
      productCode: code,
    }),
    getOrganization(),
    getSiteOrigin(),
  ])

  const product = data.publicProductDetails
  // Null covers "no such code" AND "not published" — Kong deliberately
  // does not distinguish, so a guest cannot probe for hidden products.
  if (!product) notFound()

  // The gallery usually repeats the hero as its first entry, so the hero
  // is filtered out rather than shown twice.
  const gallery = (product.galleryImages ?? []).filter(
    img => img.url !== product.heroImageUrl
  )
  const inclusions = product.inclusions ?? []
  const exclusions = product.exclusions ?? []
  const itinerary = product.itinerary ?? []
  const faqs = product.faqs ?? []

  return (
    <>
      {/* What the page shows, for search engines and AI assistants. */}
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'TouristTrip',
          name: product.name,
          description:
            product.shortDescription ?? product.tagline ?? product.description ?? undefined,
          url: `${origin}/products/${code}`,
          ...(product.heroImageUrl ? { image: product.heroImageUrl } : {}),
          provider: { '@type': 'Organization', name: organization.name, url: `${origin}/` },
        }}
      />
      <section className="relative isolate flex min-h-[26rem] items-end overflow-hidden bg-deep lg:min-h-[34rem]">
        {product.heroImageUrl && (
          <img
            src={product.heroImageUrl}
            alt=""
            // The same 20s, 4% drift the home hero uses. It was missing
            // here, which made the two pages feel like different sites.
            className="drift absolute inset-0 -z-10 size-full object-cover"
          />
        )}
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-gradient-to-t from-deep via-deep/65 to-deep/10"
        />
        <div className="mx-auto w-full max-w-6xl px-6 pb-14 pt-32">
          <Link
            href="/"
            className="eyebrow text-on-deep-muted transition-opacity hover:opacity-70"
          >
            &larr; All cruises
          </Link>
          <h1 className="mt-5 max-w-3xl font-display text-[clamp(2rem,5.5vw,3.75rem)] leading-[1.05] tracking-tight text-balance text-on-deep">
            {product.name}
          </h1>
          {product.tagline && (
            <p className="mt-4 max-w-xl font-display text-lg italic text-on-deep-muted">
              {product.tagline}
            </p>
          )}
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-6 py-16 lg:py-20">
        <div className="grid gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="min-w-0 space-y-14">
            {product.description && (
              <section>
                <Prose text={product.description} />
              </section>
            )}

            <Itinerary items={itinerary} />

            {(inclusions.length > 0 || exclusions.length > 0) && (
              <section className="grid gap-10 border-t border-line pt-10 sm:grid-cols-2">
                <Included title="What's included" items={inclusions} included />
                <Included title="Not included" items={exclusions} included={false} />
              </section>
            )}

            {gallery.length > 0 && (
              /*
                `pt-12` on top of the container's rhythm, so this section
                arrives with more room than the ones around it. A page
                where every block is spaced identically has no peaks, and
                the photographs are the thing worth stopping on.
              */
              <section className="pt-12">
                <h2 className="font-display text-[clamp(1.75rem,3vw,2.375rem)] tracking-tight">
                  On board
                </h2>
                {/*
                  The grid and its lightbox live together in <Gallery>.
                  It is a Client Component, so the thumbnails are still
                  server-rendered into the HTML — only the opening is
                  hydrated.
                */}
                <Gallery images={gallery} />
              </section>
            )}

            <Faqs items={faqs} />
          </div>

          {/*
            Sticky on desktop only. On a phone the panel follows the copy
            in normal flow — a pinned booking box on a small screen eats
            the viewport the guest is trying to read with.
          */}
          <div className="lg:sticky lg:top-8">
            <BookingPanelClient
              product={product}
              organization={{
                slug: organization.slug,
                timezone: organization.timezone,
                currency: organization.currency,
              }}
            />
          </div>
        </div>
      </main>
    </>
  )
}

/**
 * Chrome immediately, product when Kong answers.
 *
 * `params` is passed down as a promise rather than awaited here, so this
 * component reads nothing at all and the shell stays fully static. The
 * product — which is now an uncached read — resolves inside the boundary.
 */
export default function BookPage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  return (
    <>
      <SiteHeader overlay />
      <Suspense fallback={<ProductFallback />}>
        <Product params={params} />
      </Suspense>
      <SiteFooter />
    </>
  )
}

/** The product page's silhouette: hero band, copy column, booking panel. */
function ProductFallback() {
  return (
    <>
      <div className="min-h-[26rem] bg-deep lg:min-h-[34rem]" />
      <div className="mx-auto max-w-6xl px-6 py-16 lg:py-20">
        <div className="grid gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="space-y-4">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-11/12" />
            <div className="skeleton h-4 w-4/5" />
            <div className="skeleton mt-10 h-8 w-48" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-3/4" />
          </div>
          <div className="skeleton h-80 w-full rounded-panel" />
        </div>
      </div>
    </>
  )
}
