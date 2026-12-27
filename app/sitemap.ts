import type { MetadataRoute } from 'next'
import { connection } from 'next/server'
import { listProducts } from '@/lib/catalogue'
import { getSiteOrigin } from '@/lib/organization'

/**
 * /sitemap.xml: the home page and one page per product on the site.
 *
 * Checkout and the guest area are left out: they are per-guest pages with
 * nothing for a search engine. Built on each request, so a product the
 * operator publishes in Kong appears here without a deploy. Add your own
 * pages (an about page, guides) to the list as you write them.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection()
  const [{ products }, siteOrigin] = await Promise.all([
    listProducts().catch(() => ({ products: [] })),
    getSiteOrigin(),
  ])

  return [
    { url: `${siteOrigin}/`, changeFrequency: 'weekly', priority: 1 },
    ...products.map(p => ({
      url: `${siteOrigin}/products/${p.productCode}`,
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    })),
  ]
}
