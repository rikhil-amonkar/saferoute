import { cn } from '@/lib/utils'
import { motion } from 'framer-motion'

const variants = {
  default: 'bg-neutral-900 text-white hover:bg-neutral-800 active:bg-neutral-950',
  outline: 'border border-neutral-200 bg-white/60 backdrop-blur-sm text-neutral-900 hover:bg-neutral-50',
  ghost: 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900',
}

const sizes = {
  sm: 'h-9 px-4 text-sm rounded-lg',
  default: 'h-11 px-6 text-sm rounded-xl',
  lg: 'h-12 px-8 text-base rounded-xl',
}

export function Button({
  children,
  className,
  variant = 'default',
  size = 'default',
  disabled,
  ...props
}) {
  return (
    <motion.button
      whileHover={disabled ? {} : { scale: 1.01 }}
      whileTap={disabled ? {} : { scale: 0.98 }}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2',
        'disabled:pointer-events-none disabled:opacity-40',
        variants[variant],
        sizes[size],
        className
      )}
      disabled={disabled}
      {...props}
    >
      {children}
    </motion.button>
  )
}
