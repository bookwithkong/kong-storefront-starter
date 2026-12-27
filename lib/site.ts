/**
 * Your site's identity and front-page copy.
 *
 * THIS IS THE FILE TO EDIT FIRST. Everything here is words and nothing
 * here is wiring — the name in the header, the browser title, and the
 * sentences on the hero. Change them and the site is yours.
 *
 * The name, description and location are OVERRIDES. Leave them null and
 * the site uses your organization's own, from Kong, at runtime (see
 * lib/organization.ts), so a new operator's site is right with no edits.
 * Set one here, or with its environment variable, to say something else.
 */
export const site = {
  /** Header, footer and browser tab. null: your organization's name in Kong. */
  name: (process.env.NEXT_PUBLIC_SITE_NAME || null) as string | null,

  /** The <meta name="description">. null: your organization's description in Kong. */
  description: (process.env.NEXT_PUBLIC_SITE_DESCRIPTION || null) as string | null,

  /** Where you are, shown in the footer. null: the city and country in Kong. */
  location: (process.env.NEXT_PUBLIC_SITE_LOCATION || null) as string | null,

  /**
   * The hero.
   *
   * Deliberately specific rather than "Book your adventure today". A
   * headline that could sit on any booking site is the one thing
   * guaranteed not to sell yours — say the thing only you can say.
   */
  hero: {
    eyebrow: 'Langkawi · Andaman Sea',
    headline: 'The sea turns gold for about forty minutes.',
    subhead:
      'We sail out to meet it. Private yachts, a professional crew, and the limestone karsts on the way back in.',
    cta: 'See the fleet',
  },

  /** The band above the footer. */
  closing: {
    headline: 'The light does not wait. Neither should the booking.',
    cta: 'Check dates',
  },

  /** The label over the product list. */
  catalogueEyebrow: 'Two ways to sail',

  /**
   * Product codes to leave off this site, though they stay bookable in
   * Kong: a private charter you sell by message, a product only partners
   * sell. Hidden products are missing from the catalogue and the sitemap,
   * and their pages answer 404.
   */
  hiddenProducts: [] as ReadonlyArray<string>,
} as const

/** Whether a product belongs on this site (see `site.hiddenProducts`). */
export function isListed(productCode: string): boolean {
  return !site.hiddenProducts.includes(productCode)
}
