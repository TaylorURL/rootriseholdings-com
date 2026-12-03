import { Section } from '../Section'
import Eyebrow from '../Eyebrow'
import Reveal from '../../motion/Reveal'
import { COMPLIANCE } from '../../../constants/brand/BrandConstants'
import { TRUST_PILLARS } from '../../../constants/marketing/MarketingContentConstants'
import { StaggerGroup, StaggerItem } from '../../motion/Stagger'

/**
 * Where the desk stands: the statement on the left, its three supports as ruled rows on the
 * right, so they read as supporting text and not a feature grid. Each row is the staggered item
 * itself, because a term nested two divs deep in a description list is no longer a term.
 */
export default function TrustSection({ ground = 'band' }) {
  return (
    <Section ground={ground}>
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Reveal>
          <div className="lg:sticky lg:top-32">
            <Eyebrow accent>Where the Desk Stands</Eyebrow>
            <h2 className="t-h2 mt-5 max-w-[15ch] text-balance text-text">
              An edge is a rule, not a prediction.
            </h2>
            <p className="t-meta mt-6 max-w-[42ch] text-text-faint">{COMPLIANCE.long}</p>
          </div>
        </Reveal>

        <StaggerGroup as="dl" className="border-t border-border">
          {TRUST_PILLARS.map((pillar) => {
            const Icon = pillar.icon
            return (
              <StaggerItem
                key={pillar.title}
                className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-border py-6"
              >
                <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 text-accent" />
                <dt className="t-h4 text-text">{pillar.title}</dt>
                <dd className="t-body col-start-2 text-text-muted">{pillar.body}</dd>
              </StaggerItem>
            )
          })}
        </StaggerGroup>
      </div>
    </Section>
  )
}
