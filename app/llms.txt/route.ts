import { connection } from 'next/server'
import { describeDuration, kong, money, PRODUCT_CARD_QUERY, type ProductCardExtras } from '@/lib/kong'
import { listProducts } from '@/lib/catalogue'
import { getOrganization, getSiteOrigin } from '@/lib/organization'

/**
 * /llms.txt: a plain summary of the site for AI assistants.
 *
 * Who runs it, what each product is, what it costs and where to book it,
 * in a form an assistant can read in one go. Built from Kong (and any
 * overrides in lib/site.ts) on each request, so it never drifts from the pages themselves.
 *
 * Worth extending: a line on who the operator is and what kind of
 * traveller each product suits ("good for families", "one for a first
 * evening in town") is what an assistant quotes when it recommends one.
 */
export async function GET() {
  await connection()
  const [{ products }, organization, siteOrigin] = await Promise.all([
    listProducts().catch(() => ({ products: [] })),
    getOrganization(),
    getSiteOrigin(),
  ])
  const extras = await Promise.all(
    products.map(p =>
      kong
        .request<{ publicProductDetails: ProductCardExtras | null }>(
          PRODUCT_CARD_QUERY,
          { organizationSlug: kong.organizationSlug, productCode: p.productCode }
        )
        .then(r => r.publicProductDetails)
        .catch(() => null)
    )
  )

  const lines = [
    `# ${organization.name}`,
    '',
    ...(organization.description ? [`> ${organization.description}`, ''] : []),
    `${organization.location ? `Based in ${organization.location}. ` : ''}Book online at ${siteOrigin}/: pick a product, a date and a time, then pay by card. Bookings are handled by Kong (bookwithkong.com).`,
    '',
    '## What you can book',
    '',
    ...products.map((p, i) => {
      const facts = [
        p.cheapestBookableTotalCents != null
          ? `from ${money(p.cheapestBookableTotalCents, organization.currency)}`
          : null,
        describeDuration(extras[i]?.scheduledActivityConfig ?? null),
      ].filter(Boolean)
      const about = p.shortDescription ?? extras[i]?.tagline ?? ''
      return `- [${p.name}](${siteOrigin}/products/${p.productCode})${facts.length ? ` (${facts.join(', ')})` : ''}${about ? `: ${about}` : ''}`
    }),
    '',
    '## Manage a booking',
    '',
    `Guests find, move or cancel a booking at ${siteOrigin}/manage with the reference from their confirmation email.`,
    '',
  ]

  return new Response(lines.join('\n'), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })
}
