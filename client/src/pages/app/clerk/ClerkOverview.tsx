/* The clerk's dashboard: what needs them, what is running low, and the day's usage, one click from each. */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isRealUsageConsumption } from '../../../utils/inventoryMovement.ts';
import type { StockItem } from '../../../types/portal.ts';
import { Icon, cx, styles as s } from '../workspace/ui.tsx';
import { STOCK_LEVEL_META, TODO_LABEL, daysToExpiry, plural, quantityLabel, relativeTime, stockLevel, ts, usageFor, type ClerkRequest } from './clerkModel.ts';
import { useItemWindow } from './ClerkItemDetail.tsx';
import { RequestRow, useRequestWindow } from './ClerkRequestDetail.tsx';
import { RestockModal, openItemForm, openUsageForm } from './ClerkWindows.tsx';
import { RequestFormModal, newLine, type DraftLine } from './RequestForm.tsx';
import { BASE, useClerkWorkspace } from './useClerkWorkspace.ts';

const LIST_LIMIT = 8;
const DAY = 86_400_000;
const OPEN_STAGES = ['draft', 'review', 'quoting', 'quoted', 'invoicing', 'payment'];

export default function ClerkOverview() {
  const { stock, requests, consumptions, storeName, companyName, nameOf } = useClerkWorkspace();
  const navigate = useNavigate();
  const { openItem, itemWindow } = useItemWindow();
  const { openRequest, requestWindow } = useRequestWindow();
  const [restocking, setRestocking] = useState<StockItem | null>(null);
  const [requesting, setRequesting] = useState<DraftLine[] | null>(null);
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const d = useMemo(() => {
    const since = Date.now() - 30 * DAY;
    const used30 = new Map<string, number>();
    const used = consumptions.filter((c) => isRealUsageConsumption(c)).sort((a, b) => ts(b.createdAt) - ts(a.createdAt));
    used.filter((c) => ts(c.createdAt) >= since).forEach((c) => used30.set(c.itemId, (used30.get(c.itemId) || 0) + Math.abs(Number(c.quantity) || 0)));

    /* Which low items already sit on an open request, so the clerk does not ask twice. */
    const requested = new Map<string, ClerkRequest>();
    requests
      .filter((r) => OPEN_STAGES.includes(r.stage))
      .forEach((r) => (r.req.lines || []).forEach((l) => requested.set(String(l.description || '').trim().toLowerCase(), r)));

    const rank = { out: 0, low: 1, ok: 2 } as const;
    const low = stock
      .filter((i) => stockLevel(i) !== 'ok')
      .map((i) => {
        const qty = Number(i.quantity) || 0;
        const perDay = (used30.get(i.id) || 0) / 30;
        return { item: i, qty, daysLeft: perDay > 0 ? Math.floor(qty / perDay) : null, requestedIn: requested.get(i.name.trim().toLowerCase()) || null };
      })
      .sort((a, b) => rank[stockLevel(a.item)] - rank[stockLevel(b.item)] || (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9) || a.item.name.localeCompare(b.item.name));

    const expiring = stock.filter((i) => {
      const days = daysToExpiry(i);
      return days != null && days <= 30;
    });
    const todayKey = new Date().toDateString();
    const waiting = requests.filter((r) => r.stage === 'review');
    return {
      low,
      out: low.filter((x) => x.qty <= 0).length,
      expiring: expiring.length,
      expired: expiring.filter((i) => (daysToExpiry(i) ?? 0) < 0).length,
      todo: requests.filter((r) => r.todo),
      waiting,
      oldest: waiting.reduce((max, r) => Math.max(max, Math.floor((Date.now() - ts(r.requestedAt)) / DAY)), 0),
      recent: used.slice(0, 6),
      usedToday: used.filter((c) => new Date(c.createdAt).toDateString() === todayKey).length,
    };
  }, [stock, requests, consumptions]);

  const toRequest = d.low.filter((x) => !x.requestedIn);

  function requestLow(rows: typeof d.low) {
    setRequesting(
      rows.map(({ item, qty }) =>
        newLine({ description: item.name, quantity: String(Math.max(1, (Number(item.maxThreshold) || Number(item.minThreshold) || 1) - qty)), unit: item.unit || 'units' })
      )
    );
  }

  return (
    <div className={s.page}>
      <header className={s.ovHero}>
        <div className={s.ovHeroText}>
          <h1 className={s.ovGreeting}>{storeName || companyName || 'Dashboard'}</h1>
          <p className={cx(s.ovEyebrow, s.ovEyebrowQuiet)}>
            <Icon name="calendar" size={15} />
            <span>{today}</span>
          </p>
        </div>
        <nav className={s.dashShortcuts} aria-label="Shortcuts">
          <button type="button" className={s.btn} onClick={() => openItemForm()}>
            <Icon name="plus" size={17} /> Add item
          </button>
          <button type="button" className={s.btn} onClick={() => navigate(`${BASE}/materials?new=1`)}>
            <Icon name="inbox" size={17} /> New request
          </button>
          <button type="button" className={s.btnPrimary} onClick={() => openUsageForm()}>
            <Icon name="arrowUp" size={17} /> Record usage
          </button>
        </nav>
      </header>

      <section className={s.figRow} aria-label="Key figures">
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(`${BASE}/materials?view=todo`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Needs you</span>
          </span>
          <span className={s.figValue}>{d.todo.length}</span>
          <span className={s.figSub}>{d.todo[0]?.todo ? `Next: ${TODO_LABEL[d.todo[0].todo]}` : 'Nothing waiting on you'}</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/inventory?level=low`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Low or out of stock</span>
          </span>
          <span className={s.figValue}>{d.low.length}</span>
          <span className={s.figSub}>{d.out ? `${d.out} out` : 'None out'}</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/expiry?show=${d.expired ? 'expired' : '30'}`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Expiring within 30 days</span>
          </span>
          <span className={s.figValue}>{d.expiring}</span>
          <span className={s.figSub}>{d.expired ? `${d.expired} already expired` : 'None expired'}</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/materials?view=review`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Waiting for approval</span>
          </span>
          <span className={s.figValue}>{d.waiting.length}</span>
          <span className={s.figSub}>{d.waiting.length ? (d.oldest ? `Oldest ${plural(d.oldest, 'day')}` : 'Sent today') : 'Nothing waiting'}</span>
        </button>
      </section>

      <section className={s.ordPanel} aria-labelledby="ov-low">
        <div className={s.prdPanelHead}>
          <h2 id="ov-low" className={s.panelTitle}>
            Running low
          </h2>
          {toRequest.length > 1 ? (
            <button type="button" className={s.btnSm} onClick={() => requestLow(toRequest)}>
              <Icon name="inbox" size={15} /> Request all {toRequest.length}
            </button>
          ) : null}
        </div>

        {d.low.length ? (
          <div className={s.apList} role="table" aria-label="Items running low">
            <div className={cx(s.apRow, s.apRowClerk, s.apHead)} role="row">
              <span role="columnheader">Item</span>
              <span role="columnheader" className={s.apRight}>
                In stock
              </span>
              <span role="columnheader" className={s.apRight}>
                Minimum
              </span>
              <span role="columnheader" className={s.apRight}>
                Lasts about
              </span>
              <span role="columnheader" className={s.apRight}>
                <span className={s.invSr}>Action</span>
              </span>
            </div>
            {d.low.slice(0, LIST_LIMIT).map(({ item, qty, daysLeft, requestedIn }) => {
              const lv = STOCK_LEVEL_META[stockLevel(item)];
              return (
                <div key={item.id} className={cx(s.apRow, s.apRowClerk)} role="row">
                  <span className={s.apReq} role="cell">
                    <button type="button" className={s.apItemLink} onClick={() => openItem(item)}>
                      {item.name}
                    </button>
                    {requestedIn ? (
                      <span className={s.apSub}>
                        Requested in{' '}
                        <button type="button" className={s.apSubRef} onClick={() => openRequest(requestedIn)}>
                          {requestedIn.ref}
                        </button>
                      </span>
                    ) : (
                      <span className={s.apSub}>{item.sku || item.category}</span>
                    )}
                  </span>
                  <span className={cx(s.apRight, s.apNum, lv.tone === 'bad' ? s.invQtyOut : s.invQtyLow)} role="cell">
                    {quantityLabel(qty, item.unit)}
                  </span>
                  <span className={cx(s.apRight, s.apNum, s.prdDim)} role="cell">
                    {quantityLabel(Number(item.minThreshold) || 0, item.unit)}
                  </span>
                  <span className={cx(s.apRight, s.apNum, qty <= 0 ? s.prdDim : daysLeft != null && daysLeft <= 7 && s.apLate)} role="cell">
                    {qty <= 0 ? 'None left' : daysLeft == null ? <span className={s.apSub}>No estimate</span> : plural(daysLeft, 'day')}
                  </span>
                  <span className={cx(s.apRight, s.apActs)} role="cell">
                    {requestedIn ? null : (
                      <button type="button" className={s.btnSm} onClick={() => requestLow([{ item, qty, daysLeft, requestedIn }])}>
                        Request
                      </button>
                    )}
                    <button type="button" className={s.btnSm} onClick={() => setRestocking(item)}>
                      Restock
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={s.apEmpty}>
            <Icon name="checkCircle" size={20} />
            <span>Every item is above its minimum</span>
          </div>
        )}

        {d.low.length > LIST_LIMIT ? (
          <button type="button" className={s.ovPanelLink} onClick={() => navigate(`${BASE}/inventory?level=low`)}>
            See all {d.low.length} <Icon name="chevronRight" size={16} />
          </button>
        ) : null}
      </section>

      <div className={s.ovPair}>
        <section className={s.ordPanel} aria-labelledby="ov-todo">
          <div className={s.prdPanelHead}>
            <h2 id="ov-todo" className={s.panelTitle}>
              Requests that need you
            </h2>
            <button type="button" className={s.rvLink} onClick={() => navigate(`${BASE}/materials`)}>
              All requests
            </button>
          </div>
          {d.todo.length ? (
            <div className={s.ordList}>
              {d.todo.slice(0, 5).map((r) => (
                <RequestRow key={r.id} request={r} compact onOpen={() => openRequest(r)} />
              ))}
            </div>
          ) : (
            <div className={s.apEmpty}>
              <Icon name="checkCircle" size={20} />
              <span>Nothing needs you right now</span>
            </div>
          )}
        </section>

        <section className={s.ordPanel} aria-labelledby="ov-usage">
          <div className={s.prdPanelHead}>
            <h2 id="ov-usage" className={s.panelTitle}>
              Recent usage
            </h2>
            <button type="button" className={s.rvLink} onClick={() => navigate(`${BASE}/documents`)}>
              {d.usedToday ? `${plural(d.usedToday, 'record')} today` : 'All usage'}
            </button>
          </div>
          {d.recent.length ? (
            <ul className={s.actList}>
              {d.recent.map((c) => (
                <li key={c.id} className={cx(s.itmMv, s.ovUseRow)}>
                  <span className={s.itmMvMain}>
                    <span className={s.actWhat}>{c.itemName}</span>
                    <span className={s.itmMvMeta}>{[usageFor(c), nameOf(c.clerkId)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className={s.itmMvQty}>−{quantityLabel(Math.abs(Number(c.quantity) || 0), c.unit || 'units')}</span>
                  <span className={s.actWhen}>{relativeTime(c.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className={s.apEmpty}>
              <span>No usage recorded yet</span>
            </div>
          )}
        </section>
      </div>

      {itemWindow}
      {requestWindow}
      {restocking ? <RestockModal item={restocking} onClose={() => setRestocking(null)} /> : null}
      {requesting ? <RequestFormModal prefill={requesting} onClose={() => setRequesting(null)} /> : null}
    </div>
  );
}
