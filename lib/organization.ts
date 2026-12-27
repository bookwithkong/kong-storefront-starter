import { cache } from 'react'
import { headers } from 'next/headers'
import { connection } from 'next/server'
import { DEFAULTS } from '@/lib/config'
import { kong, ORGANIZATION_QUERY, type KongOrganization } from '@/lib/kong'
import { site } from '@/lib/site'

/**
 * The operator this site sells for, as the pages need it. Server only.
 *
 * Read from Kong per request, not fixed at build time. Kong's shared
 * deploy builds with no environment, so anything baked into the build
 * would be the code defaults: every operator's site would say "UTC", "USD"
 * and someone else's name. Asked at runtime, a new operator's site shows
 * their own name, timezone and currency, and a change made in Kong shows
 * on the next page view.
 *
 * Each value is: your override (lib/site.ts or its env var), else Kong's,
 * else DEFAULTS in lib/config.ts. It never throws. A Kong outage or an
 * unknown slug falls back to the defaults rather than taking the page
 * down, and is logged.
 *
 * `cache` makes it one Kong call per request however many components ask.
 * It is an UNCACHED read across requests, so under cacheComponents a
 * component that awaits it must sit inside a <Suspense> boundary.
 */
export interface Organization {
  slug: string
  name: string
  description: string | null
  location: string | null
  timezone: string
  currency: string
}

const validTimezone = (zone: string | null | undefined): zone is string => {
  if (!zone) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

const validCurrency = (code: string | null | undefined): code is string => {
  if (!code || !/^[A-Za-z]{3}$/.test(code)) return false
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: code })
    return true
  } catch {
    return false
  }
}

export const getOrganization = cache(async (): Promise<Organization> => {
  // Per request by design. While a page's static shell is being
  // prerendered this waits rather than starting a fetch that the build
  // would abandon (and that the catch below would log as a Kong error).
  await connection()
  let fromKong: KongOrganization | null = null
  try {
    const data = await kong.request<{ publicOrganizationDetails: KongOrganization | null }>(
      ORGANIZATION_QUERY,
      { organizationSlug: kong.organizationSlug }
    )
    fromKong = data.publicOrganizationDetails
    if (!fromKong) {
      console.error(`[organization] Kong has no organization "${kong.organizationSlug}"`)
    }
  } catch (error) {
    console.error('[organization] could not read the organization from Kong', error)
  }

  const timezoneOverride = process.env.NEXT_PUBLIC_KONG_TIMEZONE
  const currencyOverride = process.env.NEXT_PUBLIC_KONG_CURRENCY
  const kongLocation = [fromKong?.city, fromKong?.countryCode].filter(Boolean).join(', ')

  return {
    slug: kong.organizationSlug,
    name: site.name ?? fromKong?.name ?? DEFAULTS.siteName,
    description: site.description ?? fromKong?.description ?? null,
    location: site.location ?? (kongLocation || null),
    timezone: [timezoneOverride, fromKong?.timezone].find(validTimezone) ?? DEFAULTS.timezone,
    currency: ([currencyOverride, fromKong?.currencyCode].find(validCurrency) ?? DEFAULTS.currency).toUpperCase(),
  }
})

/**
 * This site's own address, e.g. "https://tours.example.com", with no
 * trailing slash, for canonical links, the sitemap and structured data.
 *
 * NEXT_PUBLIC_SITE_ORIGIN when you set it. Otherwise the address this
 * request came in on, so a Kong-hosted site is right on its live address,
 * its preview link and a custom domain without being told any of them.
 *
 * Not used for the post-payment return: that must be an origin declared
 * in Kong, so checkout sends one only when NEXT_PUBLIC_SITE_ORIGIN is set
 * (app/checkout/actions.ts).
 */
export async function getSiteOrigin(): Promise<string> {
  const declared = process.env.NEXT_PUBLIC_SITE_ORIGIN
  if (declared) return declared.replace(/\/+$/, '')
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  if (!host) return 'http://localhost:3100'
  const proto =
    h.get('x-forwarded-proto')?.split(',')[0]?.trim() ??
    (/^(localhost|127\.|\[::1\])/.test(host) ? 'http' : 'https')
  return `${proto}://${host}`
}
