import { AnimatePresence } from 'framer-motion'
import HomePage from './pages/HomePage'

export default function App() {
  return (
    <div className="min-h-screen">
      <AnimatePresence mode="wait">
        <HomePage />
      </AnimatePresence>
    </div>
  )
}
