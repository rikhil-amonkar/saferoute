import { motion } from 'framer-motion'
import { Shield } from 'lucide-react'

export function Header() {
  return (
    <motion.header
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="text-center pt-16 pb-10"
    >
      <motion.div
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.5, delay: 0.1 }}
        className="inline-flex items-center gap-2.5 mb-6"
      >
        <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-neutral-900 text-white shadow-lg shadow-neutral-900/20">
          <Shield className="h-5 w-5" />
        </div>
        <span className="text-xl font-bold tracking-tight text-neutral-900">SafeRoute</span>
      </motion.div>

      <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-neutral-900 mb-3 leading-tight">
        Navigate Philadelphia
        <br />
        <span className="text-neutral-300">Safely</span>
      </h1>

      <p className="text-neutral-500 max-w-md mx-auto text-base leading-relaxed">
        Real-time safety scoring for walking routes and transit options across the city.
      </p>
    </motion.header>
  )
}
