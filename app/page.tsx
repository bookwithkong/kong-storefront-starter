import { Suspense } from 'react'
import { connection } from 'next/server'
import Link from 'next/link'
import {
  describeDuration,
  kong,
  PRODUCT_CARD_QUERY,
  type ProductCardExtras,
} from '@/lib/kong'
import { listProducts } from '@/lib/catalogue'
import { SiteFooter, SiteHeader } from '@/components/site-chrome'
import { site } from '@/lib/site'
import { getOrganization, getSiteOrigin, type Organization } from '@/lib/organization'
import { JsonLd } from '@/components/json-ld'
import { buttonClass } from '@/components/ui/button'
import { Reveal } from '@/components/ui/reveal'
import { Price } from '@/components/ui/price'

/**
 * The catalogue, rendered on the server.
 *
 * Server-side is the default here on purpose: a server sends no Origin
 * header, so CORS never applies and you need to declare nothing with Kong
 * to make this work. The trade is that every guest reaches Kong from THIS
 * server's address, so they share one rate-limit bucket. Fetch from the
 * browser instead when you outgrow that, and declare your origin in Kong
 * under Website -> Custom site.
 */
async function Fleet() {
  // Per request. While the shell is prerendered this waits, rather than
  // starting reads the build would abandon and the catch below would
  // report as a Kong outage.
  await connection()
  const [catalogue, organization, origin] = await Promise.all([
    // A failed read is NOT an empty catalogue. Told apart here so a Kong
    // outage says so, rather than telling guests there is nothing to book.
    listProducts().catch(error => {
      console.error('[home] could not list products', error)
      return null
    }),
    getOrganization(),
    getSiteOrigin(),
  ])

  const agency = (
    // Who runs the site, for search engines and AI assistants.
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'TravelAgency',
        name: organization.name,
        ...(organization.description ? { description: organization.description } : {}),
        url: `${origin}/`,
        ...(organization.location
          ? { address: { '@type': 'PostalAddress', addressLocality: organization.location } }
          : {}),
      }}
    />
  )

  if (!catalogue || catalogue.products.length === 0) {
    return (
      <>
        {agency}
        <NothingToBook organization={organization} failed={!catalogue} />
      </>
    )
  }
  const { products } = catalogue

  /*
   * The tagline and inclusions live on the DETAILS type, not the listing,
   * so each card needs a second read. In parallel, not in sequence — and
   * see PRODUCT_CARD_QUERY for when this pattern stops being appropriate.
   */
  const extrasList = await Promise.all(
    products.map(p =>
      kong
        .request<{ publicProductDetails: ProductCardExtras | null }>(
          PRODUCT_CARD_QUERY,
          { organizationSlug: kong.organizationSlug, productCode: p.productCode }
        )
        .then(r => r.publicProductDetails)
        // One card losing its tagline must not take down the home page.
        .catch(() => null)
    )
  )
  const extras = new Map(
    extrasList.filter(e => e !== null).map(e => [e.productCode, e])
  )
  // The hero borrows the first product's photograph rather than shipping
  // its own asset, so the site has a hero on day one with nothing to
  // upload. Replace it with your own when you have one.
  const hero = products.find(p => p.heroImageUrl)

  return (
    <>
      {agency}
      <section className="relative isolate flex min-h-[32rem] items-end overflow-hidden bg-deep lg:min-h-[40rem]">
        {hero?.heroImageUrl && (
          <img
            src={hero.heroImageUrl}
            alt=""
            // A 20s, 4% drift. Slow enough to be felt rather than seen.
            className="drift absolute inset-0 -z-10 size-full object-cover"
          />
        )}
        {/*
          Two stacked scrims, not one. A flat overlay dulls the whole
          photograph to lift text that only sits at the bottom; a gradient
          keeps the sky intact and darkens only where the words are.
        */}
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-gradient-to-t from-deep via-deep/70 to-deep/10"
        />

        <div className="mx-auto w-full max-w-6xl px-6 pb-16 pt-32 lg:pb-24">
          <p className="eyebrow rise text-on-deep-muted">{site.hero.eyebrow}</p>
          <h1
            className="rise mt-4 max-w-2xl font-display text-[clamp(2.5rem,7vw,4.5rem)] leading-[1.02] tracking-tight text-balance text-on-deep"
            style={{ animationDelay: '80ms' }}
          >
            {site.hero.headline}
          </h1>
          <p
            className="rise mt-5 max-w-md text-base leading-relaxed text-on-deep-muted"
            style={{ animationDelay: '160ms' }}
          >
            {site.hero.subhead}
          </p>
          <a
            href="#fleet"
            className={buttonClass({ size: 'lg', className: 'rise mt-8' })}
            style={{ animationDelay: '240ms' }}
          >
            {site.hero.cta}
          </a>
        </div>
      </section>

      <main id="fleet" className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
        <p className="eyebrow text-accent">{site.catalogueEyebrow}</p>

        <div className="mt-12 space-y-20 lg:space-y-28">
          {products.map((product, i) => (
            // Revealed on scroll, staggered a little so the two blocks do
            // not arrive in lockstep. The hidden state lives in CSS so a
            // reduced-motion preference shows them immediately rather
            // than leaving them invisible.
            <Reveal key={product.productCode} delay={i * 90}>
            <article
              className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14"
            >
              {/*
                Alternate which side the photograph sits on. With only two
                products a repeated layout reads as a template; alternating
                reads as a composition.

                `lg:order-last` on odd rows rather than reordering the DOM,
                so the reading order stays image-then-copy for a screen
                reader regardless of which side it is painted on.
              */}
              <div className={i % 2 === 1 ? 'lg:order-last' : undefined}>
                {/*
                  A plain <img>, not next/image. next/image would need every
                  Kong storage host in next.config, and it rewrites the url —
                  which breaks the signed-token images Kong returns for
                  private media. Swap it in once you know your own media is
                  public and you have listed the host.
                */}
                {product.heroImageUrl ? (
                  <div className="overflow-hidden rounded-panel shadow-raised">
                    <img
                      src={product.heroImageUrl}
                      alt=""
                      className="aspect-[4/3] w-full object-cover transition-transform duration-700 ease-out hover:scale-[1.03]"
                      loading={i === 0 ? undefined : 'lazy'}
                    />
                  </div>
                ) : (
                  <div className="aspect-[4/3] w-full rounded-panel bg-line" />
                )}
              </div>

              <div className="min-w-0">
                <h2 className="font-display text-[clamp(1.75rem,3.5vw,2.75rem)] leading-tight tracking-tight text-balance">
                  {product.name}
                </h2>
                {extras.get(product.productCode)?.tagline && (
                  <p className="mt-3 font-display text-lg italic text-accent">
                    {extras.get(product.productCode)!.tagline}
                  </p>
                )}
                {product.shortDescription && (
                  <p className="mt-5 max-w-prose text-base leading-relaxed text-muted">
                    {product.shortDescription}
                  </p>
                )}

                {/*
                  Facts, not adjectives. Everything on this line is a value
                  Kong returned; a card that promises "unforgettable" says
                  less than one that says how long the boat is out.
                */}
                {(() => {
                  const extra = extras.get(product.productCode)
                  const facts = [
                    describeDuration(extra?.scheduledActivityConfig ?? null),
                    extra?.inclusions?.length
                      ? `${extra.inclusions.length} things included`
                      : null,
                  ].filter(Boolean)
                  if (facts.length === 0) return null
                  return (
                    <ul className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.8125rem] text-muted">
                      {facts.map((fact, j) => (
                        <li key={j} className="flex items-center gap-3">
                          {j > 0 && (
                            <span aria-hidden className="size-1 rounded-full bg-line" />
                          )}
                          <span>{fact}</span>
                        </li>
                      ))}
                    </ul>
                  )
                })()}

                <div className="mt-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 border-t border-line pt-6">
                  {/*
                    cheapestBookableTotalCents, not a tier price: the cheapest
                    total a guest can actually be charged, mandatory fees and
                    tax included. A tier price understates anything with a
                    minimum party size or a per-booking fee, and "from 20" that
                    becomes 35 at checkout is the complaint that causes.

                    Drawn by the shared <Price>, which is the same lockup the
                    booking panel uses — the figure a guest reads here and the
                    one they read on the next screen should not change voice.
                  */}
                  <Price cents={product.cheapestBookableTotalCents} currency={organization.currency} />
                  <Link
                    href={`/products/${product.productCode}`}
                    className="group inline-flex items-center gap-2 pb-1 text-[0.9375rem] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Check dates
                    <span
                      aria-hidden
                      className="transition-transform group-hover:translate-x-0.5"
                    >
                      &rarr;
                    </span>
                  </Link>
                </div>
              </div>
            </article>
            </Reveal>
          ))}
        </div>
      </main>

      {/*
        A page needs an ending. Without this the last product block simply
        stops and leaves a band of dead space above the footer.

        The copy here is copy — it makes no claim about the boats, the
        crew or the schedule, because anything factual belongs in Kong
        where the operator maintains it, not hardcoded in a template.
      */}
      <section className="bg-deep">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-6 py-20 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-md font-display text-[clamp(1.5rem,3vw,2.25rem)] leading-tight text-balance text-on-deep">
            {site.closing.headline}
          </p>
          <a
            href="#fleet"
            className={buttonClass({ size: 'lg', className: 'shrink-0' })}
          >
            {site.closing.cta}
          </a>
        </div>
      </section>
    </>
  )
}

/**
 * The page itself: chrome now, catalogue when Kong answers.
 *
 * Nothing from Kong is cached any more, and `cacheComponents` will not
 * prerender a route that reads uncached data outside a Suspense boundary
 * — it fails the build rather than silently shipping a slow page. The
 * boundary is the fix that keeps both properties: the header, the footer
 * and the shell are still static and arrive immediately, and the live
 * catalogue streams in behind them.
 *
 * The alternative Next offers is `export const instant = false`, which
 * blocks the whole response on Kong. That would have made every visitor
 * wait on a Singapore round trip before seeing a single pixel.
 */
export const metadata = { alternates: { canonical: '/' } }

/**
 * The home page with nothing on it to book.
 *
 * A new operator, before they publish a product in Kong, or a catalogue
 * where every product is hidden. Also shown, with different words, when
 * Kong could not be asked at all: a guest should not be told there is
 * nothing to book when the truth is that the list did not load.
 */
function NothingToBook({
  organization,
  failed,
}: {
  organization: Organization
  failed: boolean
}) {
  return (
    <section className="bg-deep">
      <div className="mx-auto w-full max-w-6xl px-6 pb-20 pt-36 lg:pb-28">
        <h1 className="max-w-2xl font-display text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.05] text-balance text-on-deep">
          {organization.name}
        </h1>
        <p role={failed ? 'alert' : undefined} className="mt-6 max-w-xl text-lg text-on-deep-muted">
          {failed
            ? 'We couldn’t load what’s on offer just now. Please try again in a minute.'
            : 'Nothing is open for booking yet. Please check back soon.'}
        </p>
        <div className="mt-10 flex flex-wrap gap-4">
          {failed && (
            <Link href="/" className={buttonClass({ size: 'lg' })}>
              Try again
            </Link>
          )}
          <Link
            href="/manage"
            className="inline-flex items-center pb-1 text-[0.9375rem] font-medium text-on-deep underline underline-offset-4"
          >
            Manage a booking
          </Link>
        </div>
      </div>
    </section>
  )
}

export default function HomePage() {
  return (
    <>
      <SiteHeader overlay />
      <Suspense fallback={<FleetFallback />}>
        <Fleet />
      </Suspense>
      <SiteFooter />
    </>
  )
}

/**
 * The shape of the page, before the words arrive.
 *
 * Deliberately the same heights as the real thing — a hero band and two
 * product rows — so the content does not shove the page around when it
 * lands.
 */
function FleetFallback() {
  return (
    <>
      <div className="min-h-[32rem] bg-deep lg:min-h-[40rem]" />
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
        <div className="skeleton h-3 w-32" />
        <div className="mt-12 space-y-20 lg:space-y-28">
          {[0, 1].map(i => (
            <div key={i} className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
              <div className={`skeleton aspect-[4/3] w-full ${i % 2 === 1 ? 'lg:order-last' : ''}`} />
              <div className="space-y-4">
                <div className="skeleton h-9 w-3/4" />
                <div className="skeleton h-5 w-1/2" />
                <div className="skeleton h-4 w-full" />
                <div className="skeleton h-4 w-5/6" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
