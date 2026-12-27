import type { MetadataRoute } from 'next'
import { getSiteOrigin } from '@/lib/organization'

/**
 * Who may read the site.
 *
 * Everyone, search engines and AI assistants alike, apart from checkout
 * and the guest's booking pages, which hold nothing for a crawler. The AI
 * crawlers are named one by one on purpose: it says plainly that being
 * read and quoted by AI assistants is wanted, and it stays true if a host
 * later adds a blanket block for bots.
 */
const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
]

export default async function robots(): Promise<MetadataRoute.Robots> {
  const siteOrigin = await getSiteOrigin()
  const closed = ['/checkout', '/manage']
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: closed },
      { userAgent: AI_CRAWLERS, allow: '/', disallow: closed },
    ],
    sitemap: `${siteOrigin}/sitemap.xml`,
  }
}
