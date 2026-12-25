import { ShieldAlert } from 'lucide-react'
import PageHeader from '../../components/ui/PageHeader'
import { RuleLabel } from '../../components/ui/RuleLabel'
import { useAuth } from '../../hooks/auth/useAuth'
import { RISK_RULES_DESCRIPTIONS } from '../../constants/risk/RiskRuleConstants'
import EquityCard from './parts/EquityCard'
import PointValuesCard from './parts/PointValuesCard'
import PropFirmsCard from './parts/PropFirmsCard'
import DataCard from './parts/DataCard'
import BackupCard from './parts/BackupCard'

const SECTIONS = [
  { id: 'equity', label: 'Equity and Feeds' },
  { id: 'points', label: 'Point Values' },
  { id: 'firms', label: 'Prop Firms' },
  { id: 'backup', label: 'Backup' },
  { id: 'rules', label: 'Risk Rules' },
  { id: 'session', label: 'Session' },
]

// Settings: the section index stays in the left column while the sections scroll on the right.
export default function AccountView() {
  const { email, signOut } = useAuth()

  return (
    <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="lg:col-span-2">
        <PageHeader title="Account" subtitle={email ?? ''} />
      </div>

      <nav aria-label="Account sections" className="hidden lg:block">
        <ol className="sticky top-4 space-y-0.5 border-l border-border">
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="focus-ring -ml-px block border-l border-transparent py-1.5 pl-4 text-[13px] text-text-muted transition-colors duration-200 ease-out [@media(hover:hover)]:hover:border-[color:var(--ds-accent-fill)] [@media(hover:hover)]:hover:text-text"
              >
                {section.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="min-w-0 space-y-6">
        <section id="equity" className="grid scroll-mt-6 gap-5 xl:grid-cols-2">
          <EquityCard />
          <DataCard />
        </section>

        <section id="points" className="scroll-mt-6">
          <PointValuesCard />
        </section>

        <section id="firms" className="scroll-mt-6">
          <PropFirmsCard />
        </section>

        <section id="backup" className="scroll-mt-6">
          <BackupCard />
        </section>

        <section id="rules" className="panel-static scroll-mt-6 overflow-hidden">
          <header className="flex items-center gap-3 px-5 pb-2 pt-5">
            <RuleLabel as="h2">Risk Rules</RuleLabel>
            <div className="min-w-2 flex-1" />
            <span className="text-xs text-text-faint">Non-negotiable</span>
          </header>
          <ul>
            {RISK_RULES_DESCRIPTIONS.map((rule) => (
              <li
                key={rule.id}
                className="flex items-start gap-3 border-b border-border px-5 py-3.5 last:border-b-0"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div className="max-w-[70ch]">
                  <p className="text-[13px] font-medium text-text">{rule.label}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                    {rule.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="border-t border-border px-5 py-3 text-xs text-text-faint">
            Enforced at trade entry: the journal refuses tickets that break them.
          </p>
        </section>

        <section id="session" className="panel-static scroll-mt-6 overflow-hidden">
          <header className="px-5 pb-2 pt-5">
            <RuleLabel as="h2">Session</RuleLabel>
          </header>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-[13px] text-text-muted">Signed in as {email}.</p>
            <button
              type="button"
              onClick={signOut}
              className="press focus-ring rounded-control bg-surface-2 px-3 py-2 text-[13px] font-medium text-text-muted shadow-[var(--ds-edge)] transition-colors duration-200 ease-out [@media(hover:hover)]:hover:text-danger"
            >
              Sign Out
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
