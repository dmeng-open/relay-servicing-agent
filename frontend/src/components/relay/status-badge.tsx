import { BadgeWithDot } from '@/components/base/badges/badges'
import type { StatusLook } from './status'

export function StatusBadge({ look, size = 'sm' }: { look: StatusLook; size?: 'sm' | 'md' }) {
  return (
    <BadgeWithDot type="pill-color" color={look.color} size={size}>
      {look.label}
    </BadgeWithDot>
  )
}
