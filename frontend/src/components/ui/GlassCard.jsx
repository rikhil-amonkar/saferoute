import { cn } from '@/lib/utils'
import { motion } from 'framer-motion'

export function GlassCard({ children, className, hover = false, ...props }) {
  if (hover) {
    return (
      <motion.div
        whileHover={{ y: -2, boxShadow: '0 20px 60px rgba(0,0,0,0.1)' }}
        transition={{ duration: 0.2 }}
        className={cn('glass rounded-2xl p-6', className)}
        {...props}
      >
        {children}
      </motion.div>
    )
  }

  return (
    <div className={cn('glass rounded-2xl p-6', className)} {...props}>
      {children}
    </div>
  )
}
