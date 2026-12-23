/**
 * Structured data for search engines and AI assistants.
 *
 * `<` is escaped so a value containing "</script>" (a product name typed
 * into Kong, say) cannot close the tag early. Everything else is plain
 * JSON.stringify of data the page already shows.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  )
}
