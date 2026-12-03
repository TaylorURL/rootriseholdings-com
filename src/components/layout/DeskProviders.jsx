import { JournalProvider } from '../../context/journals/JournalContext'
import { SignalsProvider } from '../../context/signals/SignalsContext'

/**
 * The journal and signal stores, which only the signed-in desk uses. Kept in the desk's own
 * chunk so public pages don't download the structure engine, rule book and journal store.
 *
 * @param {object} props
 * @param {React.ReactNode} props.children
 */
export default function DeskProviders({ children }) {
  return (
    <JournalProvider>
      <SignalsProvider>{children}</SignalsProvider>
    </JournalProvider>
  )
}
