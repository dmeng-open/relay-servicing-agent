export function formatCents(cents: number, currency = 'USD') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
}

export function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

export function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

type Tone = 'neutral' | 'teal' | 'amber' | 'rose' | 'emerald' | 'indigo'
export type { Tone }

export function statusTone(status: string): Tone {
  switch (status.toUpperCase()) {
    case 'OK':
    case 'SETTLED':
    case 'POSTED':
    case 'COMPLETED':
    case 'CREATED':
    case 'PAID':
      return 'emerald'
    case 'PENDING':
    case 'DUE':
    case 'RUNNING':
    case 'QUEUED':
    case 'PROPOSED':
      return 'amber'
    case 'ERROR':
    case 'TIMEOUT':
    case 'DENIED':
    case 'FAILED':
    case 'EXPIRED':
      return 'rose'
    default:
      return 'neutral'
  }
}
