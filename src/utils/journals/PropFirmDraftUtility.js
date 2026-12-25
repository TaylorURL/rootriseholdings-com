export function emptyFirm() {
  return {
    id: `firm-${Date.now().toString(36)}`,
    firmName: '',
    programName: '',
    startingBalance: '',
    profitTarget: '',
    maxDrawdown: '',
    drawdownType: 'trailing',
    startedAt: '',
    dailyLossLimit: '',
    consistencyCapPct: '30',
    minTradingDays: '',
  }
}

/** The firm form's own checks: field to what is wrong and how to fix it. */
export function firmFaults(draft) {
  const faults = {}
  if (!draft.firmName.trim()) faults.firmName = 'Enter the firm name.'
  const balance = Number(draft.startingBalance)
  if (draft.startingBalance === '' || !Number.isFinite(balance) || balance <= 0) {
    faults.startingBalance = 'Enter a starting balance above zero.'
  }
  if (draft.profitTarget === '' || !Number.isFinite(Number(draft.profitTarget))) {
    faults.profitTarget = 'Enter the profit target in dollars.'
  }
  if (draft.maxDrawdown === '' || !Number.isFinite(Number(draft.maxDrawdown))) {
    faults.maxDrawdown = 'Enter the max drawdown in dollars.'
  }
  for (const optional of ['dailyLossLimit', 'consistencyCapPct', 'minTradingDays']) {
    if (draft[optional] !== '' && !Number.isFinite(Number(draft[optional]))) {
      faults[optional] = 'Enter a number, or clear the field.'
    }
  }
  if (draft.startedAt !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(draft.startedAt)) {
    faults.startedAt = 'Pick a date, or clear the field.'
  }
  return faults
}

export const FIRM_FIELD_LABELS = {
  firmName: 'Firm',
  startingBalance: 'Starting Balance',
  profitTarget: 'Profit Target ($)',
  maxDrawdown: 'Max Drawdown ($)',
  startedAt: 'Evaluation Start',
  dailyLossLimit: 'Daily Loss Limit',
  consistencyCapPct: 'Consistency Cap',
  minTradingDays: 'Min Trading Days',
}
