import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

export const Input = forwardRef(({ className, icon: Icon, ...props }, ref) => {
  return (
    <div className="relative">
      {Icon && (
        <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400 pointer-events-none" />
      )}
      <input
        ref={ref}
        className={cn(
          'flex h-12 w-full rounded-xl border border-neutral-200/80 bg-white/60 backdrop-blur-sm',
          'px-4 py-2 text-sm text-neutral-900 transition-all duration-200',
          'placeholder:text-neutral-400',
          'hover:border-neutral-300 hover:bg-white/70',
          'focus:outline-none focus:ring-2 focus:ring-neutral-200 focus:border-transparent focus:bg-white/80',
          Icon && 'pl-10',
          className
        )}
        {...props}
      />
    </div>
  )
})

Input.displayName = 'Input'
