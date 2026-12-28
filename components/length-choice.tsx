'use client'

import { Button } from '@/components/ui/button'

/**
 * One way a guest can end their booking: a rental's return time, or a
 * stay's check-out. `value` is Kong's end instant, exactly as availability
 * listed it, so what the guest picks is what Kong offered and nothing is
 * worked out here.
 */
export interface LengthOption {
  value: string
  /** "2 hours", "3 nights" */
  label: string
  /** "until 17:00", "check out Wed 30 Dec, 10:00" */
  detail: string
}

/*
  Chips while they fit, a native <select> past that. A rental offers a
  handful of lengths; a stay can offer every night for two months, which
  no row of buttons should try to show. The native control also gives a
  phone its own full-height picker for free.
*/
const CHIP_LIMIT = 8

export function LengthChoice({
  heading,
  placeholder,
  options,
  selected,
  onSelect,
}: {
  heading: string
  placeholder: string
  options: ReadonlyArray<LengthOption>
  selected: string | undefined
  onSelect: (value: string) => void
}) {
  if (options.length === 0) return null

  return (
    <div className="fade-in mt-6 border-t border-line pt-6">
      <span className="eyebrow text-muted">{heading}</span>
      {options.length <= CHIP_LIMIT ? (
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {options.map(option => {
            const active = option.value === selected
            return (
              <li key={option.value}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  block
                  aria-pressed={active}
                  data-length={option.label}
                  onClick={() => onSelect(option.value)}
                  className={
                    active
                      ? 'gap-0.5 flex-col items-start border-accent bg-accent/10 py-2 text-left text-foreground'
                      : 'gap-0.5 flex-col items-start py-2 text-left'
                  }
                >
                  <span className="tabular">{option.label}</span>
                  <span className="tabular text-xs font-normal text-muted">
                    {option.detail}
                  </span>
                </Button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="relative mt-3">
          <select
            aria-label={heading}
            className="tabular w-full appearance-none rounded-control border border-line bg-background py-3 pl-4 pr-10 text-base transition-[border-color,box-shadow] duration-200 hover:border-muted/40 focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_18%,transparent)] focus:outline-none"
            value={selected ?? ''}
            onChange={e => e.target.value && onSelect(e.target.value)}
          >
            {!selected && <option value="">{placeholder}</option>}
            {options.map(option => (
              <option key={option.value} value={option.value}>
                {option.label} — {option.detail}
              </option>
            ))}
          </select>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted"
          >
            <svg width="11" height="7" viewBox="0 0 11 7" fill="none">
              <path
                d="M1 1l4.5 4.5L10 1"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </div>
      )}
    </div>
  )
}

/** "45 min", "1 hour", "1.5 hours", "2 days" */
export function timeLengthLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  if (minutes % 1440 === 0) {
    const days = minutes / 1440
    return `${days} ${days === 1 ? 'day' : 'days'}`
  }
  const hours = minutes / 60
  const shown = Number.isInteger(hours) ? String(hours) : hours.toFixed(1)
  return `${shown} ${hours === 1 ? 'hour' : 'hours'}`
}
