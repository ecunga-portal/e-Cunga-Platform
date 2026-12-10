import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, Pill, cx, styles as s } from './ui.tsx';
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

export default function SupplierOverview() {
  const { orders, catalog, currency, user, state, isUnread } = useSupplierWorkspace();
  const navigate = useNavigate();
  const companyName = String(user?.companyName || state.company?.name || '');
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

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
      critical: newOrders.filter((o) => o.priority === 'critical').length,
    };
  }, [orders, catalog]);

  const open = (o: SupplierOrder) => navigate(`${BASE}/orders?stage=all&order=${encodeURIComponent(o.id)}`);
  const total = d.received + d.outstanding;
  const paidPct = total > 0 ? Math.round((d.received / total) * 100) : 0;
  const firstInvoiceDue = d.invoiceDue[0];

  return (
    <div className={s.page}>
      <header className={s.overviewHead}>
        <div className={s.headerText}>
          <h1 className={s.title}>Overview</h1>
          <p className={s.subtitle}>{companyName || 'Your supplier workspace'}</p>
        </div>
        <span className={s.overviewDate}>{today}</span>
      </header>

      <section className={s.figRow} aria-label="Key figures">
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(`${BASE}/orders`)}>
          <span className={s.figLabel}>Orders waiting for you</span>
          <span className={s.figValue}>{d.waiting.length}</span>
          <span className={s.figSub}>
            {d.newOrders.length} to quote · {d.invoiceDue.length} to invoice
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/orders?stage=quoted`)}>
          <span className={s.figLabel}>Quotations under review</span>
          <span className={s.figValue}>{d.underReview.length}</span>
          <span className={s.figSub}>With health facilities</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/reports?tab=payments`)}>
          <span className={s.figLabel}>Outstanding balance</span>
          <span className={s.figValue}>{compactMoney(d.outstanding, currency)}</span>
          <span className={s.figSub}>
            {d.unpaidCount} quotation{d.unpaidCount === 1 ? '' : 's'} not fully paid
          </span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/reports?tab=payments`)}>
          <span className={s.figLabel}>Payments received</span>
          <span className={s.figValue}>{compactMoney(d.received, currency)}</span>
          <span className={s.figSub}>
            {d.paidCount} quotation{d.paidCount === 1 ? '' : 's'} paid in full
          </span>
        </button>
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          <section className={s.panel}>
            <div>
              <h2 className={s.panelTitle}>Orders waiting for you</h2>
              <p className={s.panelSub}>Quote new purchase orders and invoice the approved ones</p>
            </div>
            {d.waiting.length ? (
              <div className={s.waitList}>
                {d.waiting.slice(0, 5).map((o) => {
                  const unread = isUnread(o.id, o.stage);
                  const urgent = o.priority === 'critical' || o.priority === 'high';
                  return (
                    <button key={o.id} type="button" className={s.waitRow} onClick={() => open(o)}>
                      <span className={cx(s.waitDot, unread && s.waitDotUnread)} aria-label={unread ? 'Not opened yet' : undefined} />
                      <span style={{ minWidth: 0 }}>
                        <span className={s.waitFacility} style={{ display: 'block' }}>
                          {o.facility}
                        </span>
                        <span className={s.waitItems} style={{ display: 'block' }}>
                          <span className={s.ref}>{o.ref}</span> · {o.itemSummary}
                        </span>
                      </span>
                      <span className={s.row} style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                        {urgent ? <Pill tone={o.priority === 'critical' ? 'bad' : 'warn'}>{o.priority === 'critical' ? 'Critical' : 'Urgent'}</Pill> : null}
                        <span className={s.waitAction}>{o.stage === 'new' ? 'To quote' : 'To invoice'}</span>
                      </span>
                      <span className={s.waitWhen}>{relativeTime(o.receivedAt)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className={s.attnOk}>
                <Icon name="checkCircle" /> Nothing is waiting for you. New purchase orders will appear here
              </p>
            )}
            <button type="button" className={s.link} style={{ justifySelf: 'start' }} onClick={() => navigate(`${BASE}/orders?stage=all`)}>
              All purchase orders →
            </button>
          </section>

          <section className={s.panel}>
            <div className={s.spread}>
              <div>
                <h2 className={s.panelTitle}>Payments</h2>
                <p className={s.panelSub}>Approved quotations, paid and still due</p>
              </div>
              {total > 0 ? <span className={s.figSub}>{paidPct}% received</span> : null}
            </div>
            {total > 0 ? (
              <>
                <div className={s.payBar} role="img" aria-label={`${paidPct}% of approved quotation value received`}>
                  <div className={s.payBarPaid} style={{ width: `${paidPct}%` }} />
                </div>
                <div className={s.payLegend}>
                  <div className={s.payLegendItem}>
                    <span className={s.payLegendLabel}>
                      <span className={cx(s.swatch, s.swatchPaid)} /> Received
                    </span>
                    <span className={s.payLegendValue}>{compactMoney(d.received, currency)}</span>
                  </div>
                  <div className={s.payLegendItem}>
                    <span className={s.payLegendLabel}>
                      <span className={s.swatch} /> Outstanding
                    </span>
                    <span className={s.payLegendValue}>{compactMoney(d.outstanding, currency)}</span>
                  </div>
                </div>
              </>
            ) : (
              <p className={s.muted}>Payments appear here once a facility approves one of your quotations.</p>
            )}
          </section>
        </div>

        <div className={s.stack}>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Needs your attention</h2>
            {firstInvoiceDue ? (
              <div className={cx(s.attn, s.attnWarm)}>
                <span className={s.attnTitle}>Invoice due · {firstInvoiceDue.facility}</span>
                <span className={s.attnText}>
                  Quotation approved for {compactMoney(firstInvoiceDue.amount, firstInvoiceDue.currency)}. Attach your tax invoice
                </span>
                <button type="button" className={cx(s.btn, s.btnInk)} onClick={() => open(firstInvoiceDue)}>
                  Attach invoice
                </button>
              </div>
            ) : null}
            {d.lowStock.length ? (
              <div className={s.attn}>
                <span className={s.attnTitle}>
                  {d.lowStock.length} product{d.lowStock.length === 1 ? '' : 's'} low or out of stock
                </span>
                <span className={s.attnText}>{listNames(d.lowStock.map((c) => c.name))}</span>
                <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/inventory`)}>
                  Review stock
                </button>
              </div>
            ) : (
              <div className={s.attn}>
                <span className={s.attnOk}>
                  <Icon name="check" /> Stock levels
                </span>
                <span className={s.attnText}>All products are above their reorder level.</span>
              </div>
            )}
            {d.expiring.length ? (
              <div className={s.attn}>
                <span className={s.attnTitle}>
                  {d.expiring.length} lot{d.expiring.length === 1 ? '' : 's'} expiring within {EXPIRY_WARNING_DAYS} days
                </span>
                <span className={s.attnText}>{listNames(d.expiring.map((c) => c.name))}</span>
              </div>
            ) : (
              <div className={s.attn}>
                <span className={s.attnOk}>
                  <Icon name="check" /> Expiry dates
                </span>
                <span className={s.attnText}>No lots expire in the next {EXPIRY_WARNING_DAYS} days.</span>
              </div>
            )}
          </section>

          <section className={s.panel}>
            <h2 className={s.panelTitle}>Quick actions</h2>
            <div className={s.quickGrid}>
              <button type="button" className={cx(s.btn, s.btnInk)} onClick={() => navigate(`${BASE}/inventory?new=1`)}>
                <Icon name="plus" size={18} /> Add product
              </button>
              <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/orders?stage=new`)}>
                <Icon name="inbox" size={18} /> New orders
              </button>
              <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/reports`)}>
                <Icon name="chart" size={18} /> Reports
              </button>
              <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/settings`)}>
                <Icon name="user" size={18} /> Business profile
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
