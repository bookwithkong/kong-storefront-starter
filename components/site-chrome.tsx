import { Suspense } from 'react'
import Link from 'next/link'
import { getOrganization } from '@/lib/organization'
import { site } from '@/lib/site'

/*
 * The site's name, which is the operator's name in Kong unless lib/site.ts
 * overrides it.
 *
 * The header and footer sit in every page's static shell, and Kong's name
 * is an uncached read, so it streams into a small boundary of its own
 * rather than holding the whole shell. An override needs no request and
 * renders straight away.
 */
async function OrganizationName() {
  return <>{(await getOrganization()).name}</>
}

function SiteName() {
  if (site.name) return <>{site.name}</>
  return (
    <Suspense fallback={<span className="inline-block w-32" aria-hidden>&nbsp;</span>}>
      <OrganizationName />
    </Suspense>
  )
}

async function FooterLine() {
  const organization = await getOrganization()
  return (
    <>
      {organization.name}
      {organization.location ? ` · ${organization.location}` : ''}
    </>
  )
}

export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  /*
   * Over a hero photograph the header has to read on the scrim, not on
   * the page background — so it takes the fixed `--on-deep` tokens rather
   * than `--foreground`, which flips with the theme.
   */
  const tone = overlay
    ? 'text-on-deep border-transparent'
    : 'text-foreground border-line'

  return (
    <header
      className={`${overlay ? 'absolute inset-x-0 top-0 z-20' : 'border-b'} ${tone}`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="font-display text-lg tracking-tight">
          <SiteName />
        </Link>
        <Link
          href="/#fleet"
          className={`eyebrow transition-opacity hover:opacity-70 ${
            overlay ? 'text-on-deep' : 'text-muted'
          }`}
        >
          Book a cruise
        </Link>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-10 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          <Suspense fallback={<span aria-hidden>&nbsp;</span>}>
            <FooterLine />
          </Suspense>
        </p>
        <p>
          <Link href="/manage" className="underline underline-offset-4 hover:text-accent">
            Manage a booking
          </Link>
        </p>
        <p>
          Booking powered by{' '}
          <a
            href="https://bookwithkong.com"
            className="text-foreground underline underline-offset-4 hover:text-accent"
          >
            Kong
          </a>
        </p>
      </div>
    </footer>
  )
}
