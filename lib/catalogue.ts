import { kong, PRODUCTS_QUERY, type ProductSummary } from '@/lib/kong'
import { isListed } from '@/lib/site'

/**
 * The products this site sells: the operator's published Kong products,
 * minus any in `site.hiddenProducts`.
 *
 * One function, so the catalogue, the sitemap, `/llms.txt` and the list
 * of product pages cannot disagree about what is on the site.
 */
export async function listProducts(): Promise<{
  products: ProductSummary[]
  totalCount: number
}> {
  const data = await kong.request<{
    publicProductsByOrganization: {
      totalCount: number
      edges: { node: ProductSummary }[]
    }
  }>(PRODUCTS_QUERY, { organizationSlug: kong.organizationSlug })

  const products = data.publicProductsByOrganization.edges
    .map(e => e.node)
    .filter(p => isListed(p.productCode))
  return { products, totalCount: products.length }
}
