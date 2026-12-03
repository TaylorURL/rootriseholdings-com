import { useContext } from 'react'
import { SignalsContext } from '../../context/signals/SignalsContext'

export function useSignals() {
  const context = useContext(SignalsContext)
  if (!context) throw new Error('useSignals must be used within a SignalsProvider')
  return context
}
