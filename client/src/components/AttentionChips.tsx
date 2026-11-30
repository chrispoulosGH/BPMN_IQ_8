import type { ReactNode } from 'react';
import { Tooltip } from 'antd';
import { BugOutlined, CloudServerOutlined, LockOutlined, SafetyCertificateOutlined, ScheduleOutlined } from '@ant-design/icons';
import type { ApplicationSupport } from '../api';
import type { FlowHealth, Level } from '../utils/flowHealth';

/**
 * Attention chips: one per measure that needs attention (red / amber), with
 * an icon and a value so identity is never colour alone. Used on the
 * Business Processes search tiles and next to flows/applications cited in
 * Ask BIQ answers. Ratings come from utils/flowHealth.ts (the Dashboard rules).
 *
 * compact: icon + value only (for inline use in prose); the tooltip names
 * the measure and gives the detail.
 */

const CHIP_STYLE: Record<'red' | 'amber', { bg: string; border: string; text: string }> = {
  red: { bg: '#fff1f0', border: '#ffa39e', text: '#a8071a' },
  amber: { bg: '#fffbe6', border: '#ffd666', text: '#874d00' },
};
const pct = (n?: number | null) => `${Math.round(n || 0)}%`;

export function AttentionChip({ level, icon, label, short, tip, compact = false }: {
  level: Level; icon: ReactNode; label: string; short?: string; tip: ReactNode; compact?: boolean;
}) {
  if (level !== 'red' && level !== 'amber') return null;
  const c = CHIP_STYLE[level];
  return (
    <Tooltip title={tip} mouseEnterDelay={0.2}>
      <span
        className={`attention-chip inline-flex items-center gap-1 whitespace-nowrap rounded font-medium ${compact ? 'px-1 text-[10px] leading-4' : 'px-1.5 text-[11px] leading-5'}`}
        style={{ background: c.bg, border: `1px solid ${c.border}`, color: c.text, verticalAlign: compact ? 'baseline' : undefined }}
      >
        {icon}{compact ? (short ?? label) : label}
      </span>
    </Tooltip>
  );
}

/** Chips for every measure of a flow that needs attention; null when none does. */
export function FlowAttention({ health, compact = false, className }: { health: FlowHealth; compact?: boolean; className?: string }) {
  const { levels, scorecard, jira, support } = health;
  const sox = scorecard?.sox;
  const now = support?.checkpoints?.[0];
  const in1y = support?.checkpoints?.[1];
  const chips = [
    sox && (
      <AttentionChip key="sox" compact={compact} level={levels.sox} icon={<SafetyCertificateOutlined />}
        label={sox.openDeviations ? `SOX ⚠${sox.openDeviations}` : `SOX ${pct(sox.compliancePct)}`}
        short={sox.openDeviations ? `⚠${sox.openDeviations}` : pct(sox.compliancePct)}
        tip={<div className="text-xs leading-5"><b>SOX</b>: {sox.compliancePct}% of {sox.controlCount} controls free of open deviations · {sox.openDeviations} open (High {sox.bySeverity.High}, Medium {sox.bySeverity.Medium}, Low {sox.bySeverity.Low}){sox.overdueDeviations ? ` · ${sox.overdueDeviations} past remediation date` : ''}</div>} />
    ),
    jira && (
      <AttentionChip key="jira" compact={compact} level={levels.jira} icon={<ScheduleOutlined />}
        label={jira.late.issues ? `Jira ${jira.late.issues} late` : `Jira ${jira.dueSoon7.issues} due soon`}
        short={jira.late.issues ? `${jira.late.issues} late` : `${jira.dueSoon7.issues} due`}
        tip={<div className="text-xs leading-5"><b>Jira</b>: {jira.issueCount} open issues, {jira.storyPoints.total} story points · {jira.late.issues} late ({jira.late.points} pts, up to {jira.late.maxDaysOverdue} days overdue) · {jira.dueSoon7.issues} due within 7 days</div>} />
    ),
    scorecard?.security && (
      <AttentionChip key="security" compact={compact} level={levels.security} icon={<LockOutlined />}
        label={`Security ${pct(scorecard.security.probability)}`} short={pct(scorecard.security.probability)}
        tip={<div className="text-xs leading-5"><b>Security risk</b>: {scorecard.security.probability}% estimated breach probability ({scorecard.security.severity}) · {scorecard.security.atRiskAssets} of {scorecard.security.assets} servers/software at risk</div>} />
    ),
    scorecard?.defect && (
      <AttentionChip key="defect" compact={compact} level={levels.defect} icon={<BugOutlined />}
        label={`Defect ${pct(scorecard.defect.probability)}`} short={pct(scorecard.defect.probability)}
        tip={<div className="text-xs leading-5"><b>Defect risk</b>: {scorecard.defect.probability}% estimated failure probability ({scorecard.defect.criticality}) · {scorecard.defect.atRiskAssets} of {scorecard.defect.assets} servers/software at risk</div>} />
    ),
    now && (
      <AttentionChip key="support" compact={compact} level={levels.support} icon={<CloudServerOutlined />}
        label={now.serversAffected || now.software ? `Support ${pct(now.serversPct)}` : `Support ${pct(in1y?.serversPct)} in 1y`}
        short={now.serversAffected || now.software ? pct(now.serversPct) : `${pct(in1y?.serversPct)} 1y`}
        tip={<div className="text-xs leading-5"><b>Vendor support</b>: {now.serversAffected} of {support!.totals.servers} servers ({pct(now.serversPct)}) and {now.software} software installs unsupported now{in1y ? ` · in 1 year ${pct(in1y.serversPct)} of servers, ${pct(in1y.softwarePct)} of software` : ''}{support!.nextLoss ? ` · next: ${support!.nextLoss.product} ${support!.nextLoss.version} on ${support!.nextLoss.date}` : ''}. Hardware dates are estimates.</div>} />
    ),
  ].filter(Boolean);
  if (!chips.length) return null;
  return <span className={className ?? (compact ? 'ml-1 inline-flex flex-wrap gap-0.5 align-baseline' : 'mt-2 flex flex-wrap gap-1')}>{chips}</span>;
}

/** Vendor support chip for one application; null unless it needs attention. */
export function ApplicationSupportChip({ app, compact = false }: { app: ApplicationSupport | undefined; compact?: boolean }) {
  if (!app?.now || (app.rating !== 'red' && app.rating !== 'amber')) return null;
  const hasNow = app.now.serversAffected || app.now.software;
  return (
    <span className={compact ? 'ml-1 inline-flex align-baseline' : 'inline-flex'}>
      <AttentionChip compact={compact} level={app.rating} icon={<CloudServerOutlined />}
        label={hasNow ? `Support ${pct(app.now.serversPct)}` : `Support ${pct(app.in1y?.serversPct)} in 1y`}
        short={hasNow ? pct(app.now.serversPct) : `${pct(app.in1y?.serversPct)} 1y`}
        tip={<div className="text-xs leading-5"><b>Vendor support · {app.acronym}</b>: {app.now.serversAffected} of {app.servers} servers ({pct(app.now.serversPct)}) and {app.now.software} of {app.software} software installs unsupported now{app.in1y ? ` · in 1 year ${pct(app.in1y.serversPct)} of servers, ${pct(app.in1y.softwarePct)} of software` : ''}{app.nextLoss ? ` · next: ${app.nextLoss.product} ${app.nextLoss.version} on ${app.nextLoss.date}` : ''}. Hardware dates are estimates.</div>} />
    </span>
  );
}
