import { motion } from 'framer-motion'
import { Route, PieChart } from 'lucide-react'
import { cn } from '@/lib/utils'

const tabs = [
  { id: 'routes', label: 'Routes', icon: Route },
  { id: 'safety', label: 'Safety breakdown', icon: PieChart },
]

export function TabBar({ activeTab, onTabChange }) {
  return (
    <div className="sticky top-[60px] z-40 glass-subtle border-b border-neutral-200/30">
      <div className="max-w-[1400px] mx-auto px-4">
        <div className="flex items-center gap-1 py-1.5">
          {tabs.map(tab => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  'relative flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors duration-200',
                  isActive
                    ? 'text-neutral-900'
                    : 'text-neutral-500 hover:text-neutral-700 hover:bg-neutral-100/50'
                )}
              >
                {isActive && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-white rounded-lg shadow-sm border border-neutral-200/60"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
                <span className="relative flex items-center gap-2">
                  <Icon className={cn('h-4 w-4', isActive ? 'text-neutral-900' : 'text-neutral-400')} />
                  {tab.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
