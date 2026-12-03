import Hero from '../../components/marketing/home/Hero'
import FXTicker from '../../components/marketing/FXTicker'
import MethodSection from '../../components/marketing/home/MethodSection'
import PlatformSection from '../../components/marketing/home/PlatformSection'
import LiveMarketSection from '../../components/marketing/home/LiveMarketSection'
import TrustSection from '../../components/marketing/home/TrustSection'
import FAQSection from '../../components/marketing/home/FAQSection'
import ClosingCTA from '../../components/marketing/ClosingCTA'

/**
 * The ground each band sits on is decided here rather than inside the sections,
 * so the rhythm the page reads as - slab, sheet, slab, sheet - is visible in
 * one place and cannot drift as sections are moved.
 */
export default function HomeView() {
  return (
    <>
      <Hero />
      <FXTicker />
      <MethodSection ground="page" />
      <PlatformSection ground="band" />
      <LiveMarketSection ground="page" />
      <TrustSection ground="band" />
      <FAQSection ground="page" />
      <ClosingCTA />
    </>
  )
}
