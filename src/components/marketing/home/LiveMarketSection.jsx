import { Section, SectionHeading } from '../Section'
import ChartInViewport from '../../charts/ChartInViewport'
import LivePairChart from '../../charts/LivePairChartAsync'
import { PRIMARY_INSTRUMENTS } from '../../../constants/instruments/InstrumentConstants'
import { useInstrumentQuotes } from '../../../hooks/markets/useInstrumentQuotes'
import { StaggerGroup, StaggerItem } from '../../motion/Stagger'
import { useArrived } from '../../../hooks/motion/useArrived.js'

/**
 * The four charts the desk actually carries, priced live. The count in the
 * header reports the feed rather than decorating it: with nothing arriving
 * there is no count, and the header carries nothing in its place, so the
 * prerendered document holds no line a crawler would read as content.
 *
 * The stream is opened once the page is past its own arrival, which is what the
 * count already waited on: it reads the feed rather than the clock, and the feed
 * has never answered before then.
 */
export default function LiveMarketSection({ ground = 'page' }) {
  const arrived = useArrived()
  const { quotes } = useInstrumentQuotes({ enabled: arrived })
  const priced = quotes.length

  return (
    <Section id="live" ground={ground}>
      <SectionHeading
        title="Four charts carry the whole desk."
        description="XAUUSD on the 1H, NAS100 and SP500 on the 15m, US30 on the 1H, plus an FX watch list read for context and never traded."
        meta={
          priced > 0 ? (
            <p className="text-xs tabular-nums text-text-faint">
              {`Live · ${priced} ${priced === 1 ? 'instrument' : 'instruments'}`}
            </p>
          ) : null
        }
      />

      <StaggerGroup className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {PRIMARY_INSTRUMENTS.map((instrument) => (
          <StaggerItem key={instrument.symbol}>
            <div className="panel h-full p-4">
              <ChartInViewport height={150} label={`${instrument.displaySymbol} price`}>
                {() => <LivePairChart symbol={instrument.symbol} height={150} compact />}
              </ChartInViewport>
            </div>
          </StaggerItem>
        ))}
      </StaggerGroup>
    </Section>
  )
}
