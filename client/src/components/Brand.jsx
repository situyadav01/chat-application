import { MessageCircle } from 'lucide-react'

export default function Brand({ compact = false }) {
  return (
    <div className={`brand ${compact ? 'brand-compact' : ''}`}>
      <div className="brand-mark"><MessageCircle size={21} strokeWidth={2.5} /></div>
      <span>hushnest</span>
    </div>
  )
}
