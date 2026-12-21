import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, Icon, Pill, cx, toneClass, styles as s, type IconName } from '../workspace/ui.tsx';
import {
  EXPIRY_WARNING_DAYS,
  PRIORITY_META,
  PRIORITY_RANK,
  STAGE_META,
  compactMoney,
  daysToExpiry,
  daysWaiting,
  listNames,
  plural,
  relativeTime,
  stockLevel,
  type Purchase,
  departmentKey,
  needsDepartment,
  type PurchaseStage,
} from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

const QUICK_ACTIONS: { icon: IconName; label: string; to: string; primary?: boolean }[] = [
  { icon: 'checkCircle', label: 'Review approvals', to: `${BASE}/approvals`, primary: true },
  { icon: 'plus', label: 'Add stock item', to: `${BASE}/inventory?new=1` },
  { icon: 'user', label: 'Add a staff member', to: `${BASE}/staff?add=1` },
  { icon: 'chart', label: 'Reports', to: `${BASE}/reports` },
];

/** Stages a purchase moves through after you approve it, in order. */
const IN_PROGRESS: PurchaseStage[] = ['quoting', 'quoted', 'invoicing', 'payment'];

/** A purchase that has not moved for this many days is flagged as stuck. */
const STUCK_AFTER_DAYS = 7;

export default function SupervisorOverview() {
  const { purchases, editRequests, stock, currency, companyName, staff, departments } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const d = useMemo(() => {
    const toApprove = purchases
      .filter((p) => p.stage === 'review')
      .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2) || a.requestedAt.localeCompare(b.requestedAt));
    const inProgress = purchases.filter((p) => IN_PROGRESS.includes(p.stage));
    const owed = purchases.filter((p) => p.stage === 'payment');
    const low = stock.filter((i) => stockLevel(i) !== 'ok');
    const out = low.filter((i) => stockLevel(i) === 'out');
    const expiring = stock.filter((i) => {
      const days = daysToExpiry(i);
      return days != null && days <= EXPIRY_WARNING_DAYS;
    });
    const stuck = inProgress.filter((p) => daysWaiting(p) >= STUCK_AFTER_DAYS).sort((a, b) => daysWaiting(b) - daysWaiting(a));
    return {
      toApprove,
      inProgress,
      byStage: IN_PROGRESS.map((stage) => ({ stage, count: inProgress.filter((p) => p.stage === stage).length })),
      owedTotal: owed.reduce((sum, p) => sum + p.balance, 0),
      owedCount: owed.length,
      low,
      out,
      expiring,
      stuck,
    };
  }, [purchases, stock]);

  const waiting = d.toApprove.length + editRequests.length;
  const team = useMemo(() => {
    const known = new Set(departments.map((x) => departmentKey(x.name)));
    return {
      active: staff.filter((u) => u.isActive).length,
      unassigned: staff.filter((u) => needsDepartment(u) && !known.has(departmentKey(u.department))).length,
    };
  }, [staff, departments]);
  const attentionCount = (d.low.length ? 1 : 0) + (d.expiring.length ? 1 : 0) + (d.stuck.length ? 1 : 0);
  const open = (p: Purchase) => navigate(`${BASE}/${p.stage === 'review' ? 'approvals' : 'purchases'}?request=${encodeURIComponent(p.id)}`);

  return (
    <div className={s.page}>
      <header className={s.ovHero}>
        <div className={s.ovHeroText}>
          <h1 className={s.ovGreeting}>{companyName || 'Overview'}</h1>
          <p className={s.ovEyebrow}>
            <Icon name="calendar" size={15} />
            <span>{today}</span>
          </p>
        </div>
        <div className={s.ovHeroActions}>
          <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/inventory`)}>
            <Icon name="box" size={17} /> Inventory
          </button>
          <button type="button" className={s.btnPrimary} onClick={() => navigate(`${BASE}/approvals`)}>
            <Icon name="checkCircle" size={17} /> Review approvals
          </button>
        </div>
      </header>

      <section className={s.figRow} aria-label="Key figures">
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(`${BASE}/approvals`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Waiting for your approval</span>
          </span>
          <span className={s.figValue}>{waiting}</span>
          <span className={s.figSub}>
            {plural(d.toApprove.length, 'request')} · {plural(editRequests.length, 'stock edit')}
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/departments`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Your team</span>
          </span>
          <span className={s.figValue}>{team.active}</span>
          <span className={s.figSub}>
            {plural(team.active, 'active member')} in {plural(departments.length, 'department')}
            {team.unassigned ? ` · ${team.unassigned} without one` : ''}
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/purchases?stage=payment`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Owed to suppliers</span>
          </span>
          <span className={s.figValue}>{compactMoney(d.owedTotal, currency)}</span>
          <span className={s.figSub}>{plural(d.owedCount, 'invoice')} waiting for payment</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/inventory?level=low`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Low or out of stock</span>
          </span>
          <span className={s.figValue}>{d.low.length}</span>
          <span className={s.figSub}>{d.out.length ? `${d.out.length} completely out` : 'None completely out'}</span>
        </button>
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          <section className={s.panel} aria-labelledby="ov-approve">
            <div className={s.spread}>
              <div>
                <h2 id="ov-approve" className={s.panelTitle}>
                  Waiting for your approval
                </h2>
                <p className={s.panelSub}>Requests from your clerks, most urgent first</p>
              </div>
              {waiting ? <span className={s.ovCountBadge}>{waiting} waiting</span> : null}
            </div>
            {waiting ? (
              <div className={s.waitList}>
                {d.toApprove.slice(0, 5).map((p) => {
                  const pr = PRIORITY_META[p.priority] || PRIORITY_META.normal;
                  const urgent = p.priority === 'critical' || p.priority === 'high';
                  return (
                    <button key={p.id} type="button" className={s.waitRow} onClick={() => open(p)}>
                      <span className={s.waitAvatarWrap}>
                        <Avatar name={p.clerkName} className={s.waitAvatar} />
                      </span>
                      <span className={s.waitMain}>
                        <span className={s.waitFacility}>{p.title}</span>
                        <span className={s.waitItems}>
                          <span className={s.ref}>{p.ref}</span> · {p.clerkName}
                          {p.department ? ` · ${p.department}` : ''}
                        </span>
                      </span>
                      <span className={s.waitTags}>{urgent ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}</span>
                      <span className={s.waitWhen}>{relativeTime(p.requestedAt)}</span>
                      <Icon name="chevronRight" size={18} className={s.waitChevron} />
                    </button>
                  );
                })}
                {editRequests.slice(0, Math.max(0, 5 - d.toApprove.length)).map((r) => (
                  <button key={r.id} type="button" className={s.waitRow} onClick={() => navigate(`${BASE}/approvals?tab=stock`)}>
                    <span className={s.waitAvatarWrap}>
                      <Avatar name={r.requestedByName || 'Clerk'} className={s.waitAvatar} />
                    </span>
                    <span className={s.waitMain}>
                      <span className={s.waitFacility}>Stock change · {r.stockItemName}</span>
                      <span className={s.waitItems}>
                        {r.requestedByName || 'A clerk'} asked to change {plural(Object.keys(r.changedFields || {}).length, 'field')}
                      </span>
                    </span>
                    <span className={s.waitTags} />
                    <span className={s.waitWhen}>{relativeTime(r.createdAt)}</span>
                    <Icon name="chevronRight" size={18} className={s.waitChevron} />
                  </button>
                ))}
              </div>
            ) : (
              <div className={s.ovEmpty}>
                <span className={cx(s.ovEmptyIcon, toneClass.ok)}>
                  <Icon name="checkCircle" size={22} />
                </span>
                <div>
                  <p className={s.ovEmptyTitle}>Nothing is waiting for you</p>
                  <p className={s.panelSub}>New requests from your clerks will appear here.</p>
                </div>
              </div>
            )}
            <button type="button" className={s.ovPanelLink} onClick={() => navigate(`${BASE}/approvals`)}>
              All approvals <Icon name="chevronRight" size={16} />
            </button>
          </section>

          <section className={s.panel} aria-labelledby="ov-progress">
            <div className={s.spread}>
              <div>
                <h2 id="ov-progress" className={s.panelTitle}>
                  Purchases in progress
                </h2>
                <p className={s.panelSub}>Approved requests on their way to being paid</p>
              </div>
              <span className={s.ovPanelMeta}>{plural(d.inProgress.length, 'purchase')}</span>
            </div>
            {d.inProgress.length ? (
              <StageDonut stages={d.byStage} total={d.inProgress.length} onOpen={(stage) => navigate(`${BASE}/purchases?stage=${stage}`)} />
            ) : (
              <p className={s.muted}>Requests you approve show here until they are paid.</p>
            )}
            <button type="button" className={s.ovPanelLink} onClick={() => navigate(`${BASE}/purchases`)}>
              All purchases <Icon name="chevronRight" size={16} />
            </button>
          </section>
        </div>

        <div className={s.stack}>
          <section className={s.panel} aria-labelledby="ov-attention">
            <div className={s.spread}>
              <h2 id="ov-attention" className={s.panelTitle}>
                Needs your attention
              </h2>
              {attentionCount ? <span className={cx(s.ovCountBadge, s.ovCountWarn)}>{plural(attentionCount, 'item')}</span> : null}
            </div>
            <div className={s.attnList}>
              <div className={cx(s.attn, toneClass[d.low.length ? 'bad' : 'ok'])}>
                <span className={s.attnIcon}>
                  <Icon name={d.low.length ? 'box' : 'check'} size={18} />
                </span>
                <div className={s.attnBody}>
                  <span className={s.attnTitle}>
                    {d.low.length ? `${plural(d.low.length, 'item')} low or out of stock` : 'Stock levels are healthy'}
                  </span>
                  <span className={s.attnText}>
                    {d.low.length ? listNames(d.low.map((i) => i.name)) : 'Every item is above its minimum level.'}
                  </span>
                  {d.low.length ? (
                    <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/inventory?level=low`)}>
                      Review stock
                    </button>
                  ) : null}
                </div>
              </div>
              {d.stuck.length ? (
                <div className={cx(s.attn, toneClass.warn)}>
                  <span className={s.attnIcon}>
                    <Icon name="clock" size={18} />
                  </span>
                  <div className={s.attnBody}>
                    <span className={s.attnTitle}>
                      {plural(d.stuck.length, 'purchase')} not moving for {STUCK_AFTER_DAYS}+ days
                    </span>
                    <span className={s.attnText}>
                      {d.stuck[0].title} has been {STAGE_META[d.stuck[0].stage].label.toLowerCase()} for {plural(daysWaiting(d.stuck[0]), 'day')}.
                    </span>
                    <button type="button" className={s.btn} onClick={() => open(d.stuck[0])}>
                      Open purchase
                    </button>
                  </div>
                </div>
              ) : null}
              <div className={cx(s.attn, toneClass[d.expiring.length ? 'warn' : 'ok'])}>
                <span className={s.attnIcon}>
                  <Icon name={d.expiring.length ? 'calendar' : 'check'} size={18} />
                </span>
                <div className={s.attnBody}>
                  <span className={s.attnTitle}>
                    {d.expiring.length
                      ? `${plural(d.expiring.length, 'item')} expiring within ${EXPIRY_WARNING_DAYS} days`
                      : 'Nothing close to expiry'}
                  </span>
                  <span className={s.attnText}>
                    {d.expiring.length
                      ? listNames(d.expiring.map((i) => i.name))
                      : `No stock expires in the next ${EXPIRY_WARNING_DAYS} days.`}
                  </span>
                  {d.expiring.length ? (
                    <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/inventory?level=expiring`)}>
                      See expiry dates
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <section className={s.panel} aria-labelledby="ov-quick">
            <h2 id="ov-quick" className={s.panelTitle}>
              Quick actions
            </h2>
            <div className={s.quickList}>
              {QUICK_ACTIONS.map((a) => (
                <button key={a.label} type="button" className={cx(s.quickItem, a.primary && s.quickPrimary)} onClick={() => navigate(a.to)}>
                  <Icon name={a.icon} size={17} />
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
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
    <div className={s.donutWrap}>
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
