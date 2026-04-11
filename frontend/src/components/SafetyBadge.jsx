import { ShieldCheck, Shield, ShieldAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

const config = {
  Green: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200/80',
    ring: 'ring-emerald-100',
    icon: ShieldCheck,
    label: 'Safe',
  },
  Yellow: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200/80',
    ring: 'ring-amber-100',
    icon: Shield,
    label: 'Moderate',
  },
  Red: {
    bg: 'bg-red-50',
    text: 'text-red-700',
    border: 'border-red-200/80',
    ring: 'ring-red-100',
    icon: ShieldAlert,
    label: 'Caution',
  },
}

export function SafetyBadge({ badge, score, size = 'default' }) {
  const c = config[badge] || config.Green
  const Icon = c.icon

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium ring-1',
        c.bg, c.text, c.border, c.ring,
        size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3.5 py-1.5 text-sm'
      )}
    >
      <Icon className={cn(size === 'sm' ? 'h-3 w-3' : 'h-4 w-4')} />
      <span>{c.label}</span>
      {score !== undefined && (
        <span className="opacity-50 font-normal">{score}</span>
      )}
    </div>
  )
}
