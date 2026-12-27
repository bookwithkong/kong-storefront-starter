import { KONG_API_ORIGIN } from '@bookwithkong/storefront'

/**
 * The code defaults, in one place.
 *
 * A build needs no environment at all: Kong's shared deploy builds with
 * none. At runtime the real values come from, in order:
 *
 * 1. an override you set (the env vars in .env.example, or the words in
 *    lib/site.ts),
 * 2. Kong itself: the organization's name, timezone and currency from
 *    `publicOrganizationDetails` (lib/organization.ts), and on Kong
 *    hosting KONG_API_ORIGIN and KONG_ORGANIZATION_SLUG on the server,
 * 3. these defaults, used only when Kong cannot be asked or does not say.
 *
 * Change them freely. Nothing else in the site has a fallback of its own.
 */
export const DEFAULTS = {
  /** Whose catalogue to sell when KONG_ORGANIZATION_SLUG is not set. */
  organizationSlug: 'your-slug',
  /** Which Kong to ask when KONG_API_ORIGIN is not set. */
  apiOrigin: KONG_API_ORIGIN.production,
  /** The site's name when Kong cannot be reached. */
  siteName: 'Kong Sunset Cruise',
  /** Departure times are shown in this zone when Kong does not give one. */
  timezone: 'UTC',
  /** Prices are formatted in this currency when Kong does not give one. */
  currency: 'USD',
  /** The language dates, times and prices are written in. */
  locale: 'en-GB',
} as const
