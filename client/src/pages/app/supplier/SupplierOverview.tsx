import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, Icon, Pill, cx, toneClass, styles as s, type IconName } from './ui.tsx';
import {
  EXPIRY_WARNING_DAYS,
  compactMoney,
  daysToExpiry,
  relativeTime,
  stockLevel,
  type SupplierOrder,
} from './supplierModel.ts';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

const BASE = '/app/supplier';

function listNames(names: string[], max = 2) {
  if (names.length <= max) return names.join(' and ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

const QUICK_ACTIONS: { icon: IconName; label: string; to: string; primary?: boolean }[] = [
  { icon: 'plus', label: 'Add product', to: `${BASE}/inventory?new=1`, primary: true },
  { icon: 'inbox', label: 'New orders', to: `${BASE}/orders?stage=new` },
  { icon: 'chart', label: 'Reports', to: `${BASE}/reports` },
  { icon: 'user', label: 'Business profile', to: `${BASE}/settings` },
];

export default function SupplierOverview() {
  const { orders, catalog, currency, user, state, isUnread } = useSupplierWorkspace();
  const navigate = useNavigate();
  const companyName = String(user?.companyName || state.company?.name || '');
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const d = useMemo(() => {
    const newOrders = orders.filter((o) => o.stage === 'new');
    const invoiceDue = orders.filter((o) => o.stage === 'approved');
    const underReview = orders.filter((o) => o.stage === 'quoted');
    const payable = orders.filter((o) => o.payment);
    const lowStock = catalog.filter((c) => stockLevel(c) !== 'ok');
    const expiring = catalog.filter((c) => {
      const days = daysToExpiry(c);
      return days != null && days <= EXPIRY_WARNING_DAYS;
    });
    const rank: Record<string, number> = { critical: 0, high: 1, normal: 2, low: 3 };
    const waiting: SupplierOrder[] = [...invoiceDue, ...newOrders].sort(
      (a, b) => (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2)
    );
    const received = payable.reduce((a, o) => a + o.amountPaid, 0);
    const outstanding = payable.reduce((a, o) => a + o.balance, 0);
    return {
      newOrders,
      invoiceDue,
      underReview,
      waiting,
      lowStock,
      expiring,
      received,
      outstanding,
      unpaidCount: payable.filter((o) => o.balance > 0).length,
      paidCount: payable.filter((o) => o.payment === 'paid').length,
      dueList: payable
        .filter((o) => o.balance > 0)
        .sort((a, b) => b.balance - a.balance)
        .slice(0, 3),
      critical: newOrders.filter((o) => o.priority === 'critical').length,
    };
  }, [orders, catalog]);

  const open = (o: SupplierOrder) => navigate(`${BASE}/orders?stage=all&order=${encodeURIComponent(o.id)}`);
  const total = d.received + d.outstanding;
  const paidPct = total > 0 ? Math.round((d.received / total) * 100) : 0;
  const firstInvoiceDue = d.invoiceDue[0];
  const waitingCount = d.waiting.length;
  const attentionCount = (firstInvoiceDue ? 1 : 0) + (d.lowStock.length ? 1 : 0) + (d.expiring.length ? 1 : 0);

  return (
    <div className={s.page}>
      {/* ── Today ────────────────────────────────────────────────── */}
      <header className={s.ovHero}>
        <div className={s.ovHeroText}>
          <h1 className={s.ovGreeting}>{companyName || 'Overview'}</h1>
          <p className={s.ovEyebrow}>
            <Icon name="calendar" size={15} />
            <span>{today}</span>
          </p>
        </div>
        <div className={s.ovHeroActions}>
          <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/orders`)}>
            <Icon name="inbox" size={17} /> View orders
          </button>
          <button type="button" className={s.btnPrimary} onClick={() => navigate(`${BASE}/inventory?new=1`)}>
            <Icon name="plus" size={17} /> Add product
          </button>
        </div>
      </header>

      {/* ── Key figures ──────────────────────────────────────────── */}
      <section className={s.figRow} aria-label="Key figures">
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(`${BASE}/orders`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Orders waiting for you</span>
            <span className={s.figIcon}>
              <Icon name="inbox" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{waitingCount}</span>
          <span className={s.figSub}>
            {d.newOrders.length} to quote · {d.invoiceDue.length} to invoice
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/orders?stage=quoted`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Quotations under review</span>
            <span className={s.figIcon}>
              <Icon name="clock" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{d.underReview.length}</span>
          <span className={s.figSub}>With health facilities</span>
        </button>
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(`${BASE}/reports?tab=payments`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Outstanding balance</span>
            <span className={s.figIcon}>
              <Icon name="wallet" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{compactMoney(d.outstanding, currency)}</span>
          <span className={s.figSub}>{plural(d.unpaidCount, 'quotation')} not fully paid</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/reports?tab=payments`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Payments received</span>
            <span className={s.figIcon}>
              <Icon name="checkCircle" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{compactMoney(d.received, currency)}</span>
          <span className={s.figSub}>{plural(d.paidCount, 'quotation')} paid in full</span>
        </button>
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          {/* ── Orders waiting ─────────────────────────────────── */}
          <section className={s.panel} aria-labelledby="ov-waiting">
            <div className={s.spread}>
              <div>
                <h2 id="ov-waiting" className={s.panelTitle}>
                  Orders waiting for you
                </h2>
                <p className={s.panelSub}>Quote new purchase orders and invoice the approved ones</p>
              </div>
              {waitingCount ? <span className={s.ovCountBadge}>{waitingCount} waiting</span> : null}
            </div>
            {waitingCount ? (
              <div className={s.waitList}>
                {d.waiting.slice(0, 5).map((o) => {
                  const unread = isUnread(o.id, o.stage);
                  const urgent = o.priority === 'critical' || o.priority === 'high';
                  const toQuote = o.stage === 'new';
                  return (
                    <button key={o.id} type="button" className={s.waitRow} onClick={() => open(o)}>
                      <span className={s.waitAvatarWrap}>
                        <Avatar name={o.facility} className={s.waitAvatar} />
                        {unread ? <span className={s.waitDotUnread} aria-label="Not opened yet" /> : null}
                      </span>
                      <span className={s.waitMain}>
                        <span className={s.waitFacility}>{o.facility}</span>
                        <span className={s.waitItems}>
                          <span className={s.ref}>{o.ref}</span> · {o.itemSummary}
                        </span>
                      </span>
                      <span className={s.waitTags}>
                        {urgent ? (
                          <Pill tone={o.priority === 'critical' ? 'bad' : 'warn'}>
                            {o.priority === 'critical' ? 'Critical' : 'Urgent'}
                          </Pill>
                        ) : null}
                        <span className={cx(s.waitAction, toneClass[toQuote ? 'brand' : 'warn'])}>
                          {toQuote ? 'To quote' : 'To invoice'}
                        </span>
                      </span>
                      <span className={s.waitWhen}>{relativeTime(o.receivedAt)}</span>
                      <Icon name="chevronRight" size={18} className={s.waitChevron} />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={s.ovEmpty}>
                <span className={cx(s.ovEmptyIcon, toneClass.ok)}>
                  <Icon name="checkCircle" size={22} />
                </span>
                <div>
                  <p className={s.ovEmptyTitle}>Nothing is waiting for you</p>
                  <p className={s.panelSub}>New purchase orders from facilities will appear here.</p>
                </div>
              </div>
            )}
            <button type="button" className={s.ovPanelLink} onClick={() => navigate(`${BASE}/orders?stage=all`)}>
              All purchase orders <Icon name="chevronRight" size={16} />
            </button>
          </section>

          {/* ── Payments ───────────────────────────────────────── */}
          <section className={s.panel} aria-labelledby="ov-payments">
            <div>
              <h2 id="ov-payments" className={s.panelTitle}>
                Payments
              </h2>
              <p className={s.panelSub}>Approved quotations, paid and still due</p>
            </div>
            {total > 0 ? (
              <>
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
                        <span className={cx(s.swatch, s.swatchDue)} /> Outstanding
                      </span>
                      <span className={s.payLegendValue}>{compactMoney(d.outstanding, currency)}</span>
                      <span className={s.payLegendSub}>of {compactMoney(total, currency)} approved</span>
                    </div>
                  </div>
                </div>
                {d.dueList.length ? (
                  <div className={s.payDue}>
                    <span className={s.payDueTitle}>Largest balances</span>
                    {d.dueList.map((o) => (
                      <button key={o.id} type="button" className={s.payDueRow} onClick={() => open(o)}>
                        <span className={s.prdMain}>
                          <span className={s.prdName}>{o.facility}</span>
                          <span className={cx(s.prdMeta, s.ref)}>{o.ref}</span>
                        </span>
                        <span className={s.payDueAmt}>{compactMoney(o.balance, o.currency)}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <p className={s.muted}>Payments appear here once a facility approves one of your quotations.</p>
            )}
          </section>
        </div>

        <div className={s.stack}>
          {/* ── Attention ──────────────────────────────────────── */}
          <section className={s.panel} aria-labelledby="ov-attention">
            <div className={s.spread}>
              <h2 id="ov-attention" className={s.panelTitle}>
                Needs your attention
              </h2>
              {attentionCount ? <span className={cx(s.ovCountBadge, s.ovCountWarn)}>{plural(attentionCount, 'item')}</span> : null}
            </div>
            <div className={s.attnList}>
              {firstInvoiceDue ? (
                <div className={cx(s.attn, toneClass.warn)}>
                  <span className={s.attnIcon}>
                    <Icon name="receipt" size={18} />
                  </span>
                  <div className={s.attnBody}>
                    <span className={s.attnTitle}>Invoice due · {firstInvoiceDue.facility}</span>
                    <span className={s.attnText}>
                      Quotation approved for {compactMoney(firstInvoiceDue.amount, firstInvoiceDue.currency)}. Attach your tax invoice.
                    </span>
                    <button type="button" className={cx(s.btn, s.btnInk)} onClick={() => open(firstInvoiceDue)}>
                      Attach invoice
                    </button>
                  </div>
                </div>
              ) : null}
              <div className={cx(s.attn, toneClass[d.lowStock.length ? 'bad' : 'ok'])}>
                <span className={s.attnIcon}>
                  <Icon name={d.lowStock.length ? 'box' : 'check'} size={18} />
                </span>
                <div className={s.attnBody}>
                  <span className={s.attnTitle}>
                    {d.lowStock.length
                      ? `${plural(d.lowStock.length, 'product')} low or out of stock`
                      : 'Stock levels are healthy'}
                  </span>
                  <span className={s.attnText}>
                    {d.lowStock.length
                      ? listNames(d.lowStock.map((c) => c.name))
                      : 'All products are above their reorder level.'}
                  </span>
                  {d.lowStock.length ? (
                    <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/inventory`)}>
                      Review stock
                    </button>
                  ) : null}
                </div>
              </div>
              <div className={cx(s.attn, toneClass[d.expiring.length ? 'warn' : 'ok'])}>
                <span className={s.attnIcon}>
                  <Icon name={d.expiring.length ? 'calendar' : 'check'} size={18} />
                </span>
                <div className={s.attnBody}>
                  <span className={s.attnTitle}>
                    {d.expiring.length
                      ? `${plural(d.expiring.length, 'lot')} expiring within ${EXPIRY_WARNING_DAYS} days`
                      : 'No lots close to expiry'}
                  </span>
                  <span className={s.attnText}>
                    {d.expiring.length
                      ? listNames(d.expiring.map((c) => c.name))
                      : `No lots expire in the next ${EXPIRY_WARNING_DAYS} days.`}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* ── Quick actions ──────────────────────────────────── */}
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
