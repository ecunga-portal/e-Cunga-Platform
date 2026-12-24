import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, Icon, Pill, cx, styles as s, type IconName } from '../workspace/ui.tsx';
import { PRIORITY_META, compactMoney, stockLevel, ts, type SupplierOrder } from './supplierModel.ts';
import { useOrderWindow } from './SupplierOrders.tsx';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

const BASE = '/app/supplier';

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** The places a supplier goes most, one click from the dashboard. */
const SHORTCUTS: { icon: IconName; label: string; to: string }[] = [
  { icon: 'inbox', label: 'Orders', to: `${BASE}/orders` },
  { icon: 'box', label: 'Products & stock', to: `${BASE}/inventory` },
  { icon: 'chart', label: 'Reports', to: `${BASE}/reports` },
];

/** How many waiting orders the dashboard lists before pointing to Orders. */
const LIST_LIMIT = 8;

const DAY = 86_400_000;

function daysSince(iso: string) {
  const t = ts(iso);
  return t ? Math.max(0, Math.floor((Date.now() - t) / DAY)) : 0;
}

export default function SupplierOverview() {
  const { orders, catalog, currency, user, state } = useSupplierWorkspace();
  const navigate = useNavigate();
  const { openOrder, orderWindow } = useOrderWindow();
  const companyName = String(user?.companyName || state.company?.name || '');
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const d = useMemo(() => {
    const newOrders = orders.filter((o) => o.stage === 'new');
    const invoiceDue = orders.filter((o) => o.stage === 'approved');
    const underReview = orders.filter((o) => o.stage === 'quoted');
    const payable = orders.filter((o) => o.payment);
    const rank: Record<string, number> = { critical: 0, high: 1, normal: 2, low: 3 };
    /* Most urgent first, then the one waiting longest. */
    const waiting: SupplierOrder[] = [...invoiceDue, ...newOrders].sort(
      (a, b) => (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2) || ts(a.receivedAt) - ts(b.receivedAt)
    );
    const received = payable.reduce((a, o) => a + o.amountPaid, 0);
    const outstanding = payable.reduce((a, o) => a + o.balance, 0);
    return {
      newOrders,
      invoiceDue,
      underReview,
      waiting,
      received,
      outstanding,
      unpaidCount: payable.filter((o) => o.balance > 0).length,
      paidCount: payable.filter((o) => o.payment === 'paid').length,
      dueList: payable
        .filter((o) => o.balance > 0)
        .sort((a, b) => b.balance - a.balance)
        .slice(0, 4),
      lowStock: catalog.filter((c) => stockLevel(c) !== 'ok').length,
    };
  }, [orders, catalog]);

  const total = d.received + d.outstanding;
  const paidPct = total > 0 ? Math.round((d.received / total) * 100) : 0;
  const waitingCount = d.waiting.length;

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
          <button type="button" className={s.btnPrimary} onClick={() => navigate(`${BASE}/inventory?new=1`)}>
            <Icon name="plus" size={17} /> Add product
          </button>
        </nav>
      </header>

      <section className={s.figRow} aria-label="Key figures">
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(`${BASE}/orders?stage=active`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Waiting for you</span>
          </span>
          <span className={s.figValue}>{waitingCount}</span>
          <span className={s.figSub}>
            {d.newOrders.length} to quote · {d.invoiceDue.length} to invoice
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/orders?stage=quoted`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Quotations under review</span>
          </span>
          <span className={s.figValue}>{d.underReview.length}</span>
          <span className={s.figSub}>With health facilities</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/reports?tab=payments`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Still to collect</span>
          </span>
          <span className={s.figValue}>{compactMoney(d.outstanding, currency)}</span>
          <span className={s.figSub}>{plural(d.unpaidCount, 'quotation')}</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/inventory`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Low or out of stock</span>
          </span>
          <span className={s.figValue}>{d.lowStock}</span>
          <span className={s.figSub}>Of {plural(catalog.length, 'product')}</span>
        </button>
      </section>

      <section className={s.ordPanel} aria-labelledby="ov-waiting">
        <div className={s.prdPanelHead}>
          <h2 id="ov-waiting" className={s.panelTitle}>
            Orders waiting for you
          </h2>
        </div>

        {waitingCount ? (
          <div className={s.apList} role="table" aria-label="Orders waiting for you">
            <div className={cx(s.apRow, s.apRowSupplier, s.apHead)} role="row">
              <span role="columnheader">Order</span>
              <span role="columnheader">Health facility</span>
              <span role="columnheader">Items</span>
              <span role="columnheader" className={s.apRight}>
                Value
              </span>
              <span role="columnheader" className={s.apRight}>
                Waiting
              </span>
              <span role="columnheader" className={s.apRight}>
                <span className={s.invSr}>Action</span>
              </span>
            </div>
            {d.waiting.slice(0, LIST_LIMIT).map((o) => {
              const pr = PRIORITY_META[o.priority] || PRIORITY_META.normal;
              const urgent = o.priority === 'critical' || o.priority === 'high';
              const toQuote = o.stage === 'new';
              const days = daysSince(o.receivedAt);
              const count = o.lines.length;
              return (
                <div key={o.id} className={cx(s.apRow, s.apRowSupplier)} role="row">
                  <span className={s.apReq} role="cell">
                    <button type="button" className={s.apRef} onClick={() => openOrder(o.id)}>
                      {o.ref}
                    </button>
                    {urgent ? (
                      <span className={s.apTag}>
                        <Pill tone={pr.tone}>{pr.label}</Pill>
                      </span>
                    ) : null}
                  </span>
                  <span className={s.apWho} role="cell">
                    <Avatar name={o.facility} src={o.facilityLogo} className={s.apAvatar} />
                    <span className={s.apWhoText}>
                      <span className={s.apName}>{o.facility}</span>
                      <span className={s.apSub}>{o.department || o.location || 'No department'}</span>
                    </span>
                  </span>
                  <span className={s.apItems} role="cell">
                    <span className={s.apName}>{plural(count, 'item')}</span>
                    <span className={s.apSub} title={o.itemSummary}>
                      {o.itemSummary}
                    </span>
                  </span>
                  <span className={cx(s.apRight, s.apNum)} role="cell">
                    {o.invoice ? compactMoney(o.amount, o.currency) : <span className={s.apSub}>Not quoted</span>}
                  </span>
                  <span className={cx(s.apRight, s.apNum, days >= 7 && s.apLate)} role="cell">
                    {days ? plural(days, 'day') : 'Today'}
                  </span>
                  <span className={s.apRight} role="cell">
                    <button type="button" className={s.btnSm} onClick={() => openOrder(o.id)}>
                      {toQuote ? 'Write quote' : 'Add invoice'}
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={s.apEmpty}>
            <Icon name="checkCircle" size={20} />
            <span>Nothing is waiting for you</span>
          </div>
        )}

        {waitingCount > LIST_LIMIT ? (
          <button type="button" className={s.ovPanelLink} onClick={() => navigate(`${BASE}/orders?stage=active`)}>
            See all {waitingCount} <Icon name="chevronRight" size={16} />
          </button>
        ) : null}
      </section>

      <section className={s.panel} aria-labelledby="ov-payments">
        <div className={s.spread}>
          <h2 id="ov-payments" className={s.panelTitle}>
            Payments
          </h2>
          <button type="button" className={s.rvLink} onClick={() => navigate(`${BASE}/reports?tab=payments`)}>
            All payments
          </button>
        </div>
        {total > 0 ? (
          <div className={s.dashPay}>
            <div className={s.ovPayChart}>
              <PayRing pct={paidPct} />
              <div className={s.payLegend}>
                <div className={s.payLegendItem}>
                  <span className={s.payLegendLabel}>
                    <span className={cx(s.swatch, s.swatchPaid)} /> Received
                  </span>
                  <span className={s.payLegendValue}>{compactMoney(d.received, currency)}</span>
                  <span className={s.payLegendSub}>{plural(d.paidCount, 'quotation')} paid in full</span>
                </div>
                <div className={s.payLegendItem}>
                  <span className={s.payLegendLabel}>
                    <span className={cx(s.swatch, s.swatchDue)} /> Still to collect
                  </span>
                  <span className={s.payLegendValue}>{compactMoney(d.outstanding, currency)}</span>
                  <span className={s.payLegendSub}>of {compactMoney(total, currency)} approved</span>
                </div>
              </div>
            </div>
            {d.dueList.length ? (
              <div className={cx(s.payDue, s.dashPayDue)}>
                <span className={s.payDueTitle}>Largest balances</span>
                {d.dueList.map((o) => (
                  <button key={o.id} type="button" className={s.payDueRow} onClick={() => openOrder(o.id)}>
                    <span className={s.prdMain}>
                      <span className={s.prdName}>{o.facility}</span>
                      <span className={cx(s.prdMeta, s.ref)}>{o.ref}</span>
                    </span>
                    <span className={s.payDueAmt}>{compactMoney(o.balance, o.currency)}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <p className={s.muted}>Payments show here once a facility approves one of your quotations</p>
        )}
      </section>

      {orderWindow}
    </div>
  );
}

/** Share of approved quotation value collected, as a ring. */
function PayRing({ pct }: { pct: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const done = Math.max(0, Math.min(100, pct));
  return (
    <div className={s.payRing} role="img" aria-label={`${done}% of approved quotation value received`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className={s.payRingTrack} cx="50" cy="50" r={r} />
        {done > 0 ? (
          <circle
            className={s.payRingValue}
            cx="50"
            cy="50"
            r={r}
            strokeDasharray={`${(done / 100) * c} ${c}`}
            transform="rotate(-90 50 50)"
          />
        ) : null}
      </svg>
      <span className={s.payRingLabel}>
        <span className={s.payRingPct}>
          {done}
          <span className={s.ovPayPctUnit}>%</span>
        </span>
        <span className={s.payRingCaption}>collected</span>
      </span>
    </div>
  );
}
