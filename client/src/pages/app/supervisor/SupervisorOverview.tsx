import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, Icon, Pill, cx, styles as s, type IconName } from '../workspace/ui.tsx';
import {
  PRIORITY_META,
  PRIORITY_RANK,
  STAGE_META,
  compactMoney,
  daysWaiting,
  departmentKey,
  needsDepartment,
  plural,
  stockLevel,
  type PurchaseStage,
} from './supervisorModel.ts';
import { usePurchaseWindow } from './usePurchaseWindow.tsx';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

/** The places a supervisor goes most, one click from the dashboard. */
const SHORTCUTS: { icon: IconName; label: string; to: string }[] = [
  { icon: 'chart', label: 'Stock movement', to: `${BASE}/reports` },
  { icon: 'box', label: 'Inventory', to: `${BASE}/inventory` },
  { icon: 'truck', label: 'Suppliers', to: `${BASE}/suppliers` },
  { icon: 'user', label: 'Staff', to: `${BASE}/staff` },
];

/** Stages a purchase moves through after you approve it, in order. */
const IN_PROGRESS: PurchaseStage[] = ['quoting', 'quoted', 'invoicing', 'payment'];

/** How many waiting requests the dashboard lists before pointing to Approvals. */
const LIST_LIMIT = 8;

export default function SupervisorOverview() {
  const { purchases, editRequests, stock, currency, companyName, staff, departments } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const { openPurchase, purchaseWindow } = usePurchaseWindow();
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const d = useMemo(() => {
    const toApprove = purchases
      .filter((p) => p.stage === 'review')
      .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2) || a.requestedAt.localeCompare(b.requestedAt));
    const inProgress = purchases.filter((p) => IN_PROGRESS.includes(p.stage));
    const owed = purchases.filter((p) => p.stage === 'payment');
    const low = stock.filter((i) => stockLevel(i) !== 'ok');
    return {
      toApprove,
      inProgress,
      byStage: IN_PROGRESS.map((stage) => ({ stage, count: inProgress.filter((p) => p.stage === stage).length })),
      owedTotal: owed.reduce((sum, p) => sum + p.balance, 0),
      owedCount: owed.length,
      low: low.length,
      out: low.filter((i) => stockLevel(i) === 'out').length,
    };
  }, [purchases, stock]);

  const waiting = d.toApprove.length + editRequests.length;
  const oldest = d.toApprove.reduce((max, p) => Math.max(max, daysWaiting(p)), 0);
  const team = useMemo(() => {
    const known = new Set(departments.map((x) => departmentKey(x.name)));
    return {
      active: staff.filter((u) => u.isActive).length,
      unassigned: staff.filter((u) => needsDepartment(u) && !known.has(departmentKey(u.department))).length,
    };
  }, [staff, departments]);

  return (
    <div className={s.page}>
      <header className={s.ovHero}>
        <div className={s.ovHeroText}>
          <h1 className={s.ovGreeting}>{companyName || 'Dashboard'}</h1>
          <p className={s.ovEyebrow}>
            <Icon name="calendar" size={15} />
            <span>{today}</span>
          </p>
        </div>
        <nav className={s.dashShortcuts} aria-label="Shortcuts">
          {SHORTCUTS.map((a) => (
            <button key={a.label} type="button" className={s.btn} onClick={() => navigate(a.to)}>
              <Icon name={a.icon} size={17} /> {a.label}
            </button>
          ))}
        </nav>
      </header>

      <section className={s.figRow} aria-label="Key figures">
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(`${BASE}/approvals`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Waiting for you</span>
          </span>
          <span className={s.figValue}>{waiting}</span>
          <span className={s.figSub}>
            {editRequests.length
              ? `${plural(d.toApprove.length, 'request')} · ${plural(editRequests.length, 'stock change')}`
              : oldest
                ? `Oldest waiting ${plural(oldest, 'day')}`
                : 'Nothing waiting'}
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/staff`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Your team</span>
          </span>
          <span className={s.figValue}>{team.active}</span>
          <span className={s.figSub}>
            {plural(departments.length, 'department')}
            {team.unassigned ? ` · ${team.unassigned} without one` : ''}
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/purchases?stage=payment`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Owed to suppliers</span>
          </span>
          <span className={s.figValue}>{compactMoney(d.owedTotal, currency)}</span>
          <span className={s.figSub}>{plural(d.owedCount, 'invoice')}</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/inventory?level=low`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Low or out of stock</span>
          </span>
          <span className={s.figValue}>{d.low}</span>
          <span className={s.figSub}>{d.out ? `${d.out} out` : 'None out'}</span>
        </button>
      </section>

      <section className={s.ordPanel} aria-labelledby="ov-approve">
        <div className={s.prdPanelHead}>
          <h2 id="ov-approve" className={s.panelTitle}>
            Waiting for your approval
          </h2>
        </div>

        {d.toApprove.length ? (
          <div className={s.apList} role="table" aria-label="Requests waiting for your approval">
            <div className={cx(s.apRow, s.apHead)} role="row">
              <span role="columnheader">Request</span>
              <span role="columnheader">From</span>
              <span role="columnheader">Items</span>
              <span role="columnheader" className={s.apRight}>
                Cost
              </span>
              <span role="columnheader" className={s.apRight}>
                Waiting
              </span>
              <span role="columnheader" className={s.apRight}>
                <span className={s.invSr}>Action</span>
              </span>
            </div>
            {d.toApprove.slice(0, LIST_LIMIT).map((p) => {
              const pr = PRIORITY_META[p.priority] || PRIORITY_META.normal;
              const urgent = p.priority === 'critical' || p.priority === 'high';
              const days = daysWaiting(p);
              return (
                <div key={p.id} className={s.apRow} role="row">
                  <span className={s.apReq} role="cell">
                    <button type="button" className={s.apRef} onClick={() => openPurchase(p)}>
                      {p.ref}
                    </button>
                    <span className={s.apTitle}>{p.title}</span>
                    {urgent ? (
                      <span className={s.apTag}>
                        <Pill tone={pr.tone}>{pr.label}</Pill>
                      </span>
                    ) : null}
                  </span>
                  <span className={s.apWho} role="cell">
                    <Avatar name={p.clerkName} className={s.apAvatar} />
                    <span className={s.apWhoText}>
                      <span className={s.apName}>{p.clerkName}</span>
                      <span className={s.apSub}>{p.department || 'No department'}</span>
                    </span>
                  </span>
                  <span className={s.apItems} role="cell">
                    <span className={s.apName}>{plural(p.itemCount, 'item')}</span>
                    <span className={s.apSub} title={p.itemSummary}>
                      {p.itemSummary}
                    </span>
                  </span>
                  <span className={cx(s.apRight, s.apNum)} role="cell">
                    {p.amount ? compactMoney(p.amount, p.currency) : <span className={s.apSub}>Not given</span>}
                  </span>
                  <span className={cx(s.apRight, s.apNum, days >= 7 && s.apLate)} role="cell">
                    {days ? plural(days, 'day') : 'Today'}
                  </span>
                  <span className={s.apRight} role="cell">
                    <button type="button" className={s.btnSm} onClick={() => openPurchase(p)}>
                      Review
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

        {editRequests.length ? (
          <button type="button" className={s.apChanges} onClick={() => navigate(`${BASE}/approvals?tab=stock`)}>
            <Icon name="edit" size={17} />
            <span>
              {plural(editRequests.length, 'stock change')} to check
              {editRequests[0]?.stockItemName ? ` · ${editRequests[0].stockItemName}${editRequests.length > 1 ? ' and more' : ''}` : ''}
            </span>
            <Icon name="chevronRight" size={16} />
          </button>
        ) : null}

        {!waiting ? (
          <div className={s.apEmpty}>
            <Icon name="checkCircle" size={20} />
            <span>Nothing is waiting for you</span>
          </div>
        ) : null}

        {d.toApprove.length > LIST_LIMIT ? (
          <button type="button" className={s.ovPanelLink} onClick={() => navigate(`${BASE}/approvals`)}>
            See all {d.toApprove.length} <Icon name="chevronRight" size={16} />
          </button>
        ) : null}
      </section>

      <section className={s.panel} aria-labelledby="ov-progress">
        <div className={s.spread}>
          <h2 id="ov-progress" className={s.panelTitle}>
            Purchases in progress
          </h2>
          <button type="button" className={s.rvLink} onClick={() => navigate(`${BASE}/purchases`)}>
            All purchases
          </button>
        </div>
        {d.inProgress.length ? (
          <StageDonut stages={d.byStage} total={d.inProgress.length} onOpen={(stage) => navigate(`${BASE}/purchases?stage=${stage}`)} />
        ) : (
          <p className={s.muted}>Nothing in progress</p>
        )}
      </section>

      {purchaseWindow}
    </div>
  );
}

/** Plum steps, darkest first (see .donutTone0–3): the biggest stage takes the darkest one. */
const DONUT_TONES = [s.donutTone0, s.donutTone1, s.donutTone2, s.donutTone3];

/**
 * Where approved purchases are right now, as one ring split by stage.
 * Each legend row opens the purchases in that stage.
 */
function StageDonut({ stages, total, onOpen }: { stages: { stage: PurchaseStage; count: number }[]; total: number; onOpen: (stage: PurchaseStage) => void }) {
  const R = 42;
  const C = 2 * Math.PI * R;
  const GAP = stages.filter((x) => x.count).length > 1 ? 1.5 : 0;
  const ranked = [...stages].sort((a, b) => b.count - a.count).map((x) => x.stage);
  const toneOf = (stage: PurchaseStage) => DONUT_TONES[ranked.indexOf(stage)] || DONUT_TONES[DONUT_TONES.length - 1];
  let offset = 0;
  return (
    <div className={cx(s.donutWrap, s.dashDonut)}>
      <div className={s.donut}>
        <svg viewBox="0 0 100 100" role="img" aria-label={stages.map((x) => `${STAGE_META[x.stage].label}: ${x.count}`).join(', ')}>
          <circle cx="50" cy="50" r={R} className={s.donutTrack} />
          {stages.map((x) => {
            if (!x.count) return null;
            const len = (x.count / total) * C;
            const seg = (
              <circle
                key={x.stage}
                cx="50"
                cy="50"
                r={R}
                className={cx(s.donutSeg, toneOf(x.stage))}
                strokeDasharray={`${Math.max(len - GAP, 0.5)} ${C}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return seg;
          })}
        </svg>
        <span className={s.donutCenter}>
          <span className={s.donutTotal}>{total}</span>
          <span className={s.donutCaption}>in progress</span>
        </span>
      </div>
      <ul className={s.donutLegend}>
        {stages.map((x) => (
          <li key={x.stage}>
            <button type="button" className={s.donutRow} onClick={() => onOpen(x.stage)}>
              <span className={cx(s.donutDot, toneOf(x.stage))} aria-hidden="true" />
              <span className={s.donutLabel}>{STAGE_META[x.stage].label}</span>
              <span className={s.donutCount}>{x.count}</span>
              <span className={s.donutPct}>{Math.round((x.count / total) * 100)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
