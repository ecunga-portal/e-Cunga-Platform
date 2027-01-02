/* One stock item in a window: how much is left, how fast it goes, where it went and the requests for it. */
import { useMemo, useState } from 'react';
import { buildInventoryMovement, type MovementEvent } from '../../../utils/inventoryMovement.ts';
import type { StockItem } from '../../../types/portal.ts';
import { Paged, Icon, Pill, cx, styles as s } from '../workspace/ui.tsx';
import { DetailHeader, DetailList, DetailPage, Panel } from '../supervisor/detailParts.tsx';
import { StockRing } from '../supervisor/InventoryItemDetail.tsx';
import {
  EXPIRY_WARNING_DAYS,
  MOVEMENT_LABEL,
  STOCK_LEVEL_META,
  dateTime,
  daysToExpiry,
  plural,
  quantityLabel,
  relativeTime,
  shortDate,
  stockLevel,
} from './clerkModel.ts';
import { RequestRow, useRequestWindow } from './ClerkRequestDetail.tsx';
import { RestockModal, openItemForm, openUsageForm } from './ClerkWindows.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

const DAY = 86_400_000;

/** Open an item in a window from any clerk page. */
export function useItemWindow() {
  const { stock } = useClerkWorkspace();
  const [openId, setOpenId] = useState<string | null>(null);
  const item = openId ? stock.find((i) => i.id === openId) : undefined;
  return {
    openItem: (i: StockItem | string) => setOpenId(typeof i === 'string' ? i : i.id),
    itemWindow: item ? <ClerkItemDetail key={item.id} item={item} onBack={() => setOpenId(null)} /> : null,
  };
}

export function ClerkItemDetail({ item, onBack }: { item: StockItem; onBack: () => void }) {
  const { consumptions, requisitions, requests, categoryLabel, nameOf } = useClerkWorkspace();
  const [restocking, setRestocking] = useState(false);
  const { openRequest, requestWindow } = useRequestWindow();
  const name = item.name.trim().toLowerCase();
  const level = stockLevel(item);
  const lv = STOCK_LEVEL_META[level];
  const qty = Number(item.quantity) || 0;
  const min = Number(item.minThreshold) || 0;
  const max = Number(item.maxThreshold) || 0;
  const expiryDays = daysToExpiry(item);

  const events = useMemo(() => {
    const own = consumptions.filter((c) => c.itemId === item.id || String(c.itemName || '').trim().toLowerCase() === name);
    return buildInventoryMovement({
      consumptions: own,
      requisitions,
      stockItems: [item],
      productSearch: item.name,
      startMs: 0,
      endMs: Date.now() + DAY,
    }).events.filter((e) => e.productName.trim().toLowerCase() === name);
  }, [consumptions, requisitions, item, name]);

  const itemRequests = useMemo(
    () => requests.filter((r) => (r.req.lines || []).some((l) => String(l.description || '').trim().toLowerCase() === name)),
    [requests, name]
  );

  const since = Date.now() - 30 * DAY;
  const out30 = events.filter((e) => e.type === 'OUT' && e.dateMs >= since && !e.subtype.startsWith('Stock Adjustment'));
  const used30 = out30.reduce((a, e) => a + e.quantity, 0);
  const daysLeft = used30 > 0 ? Math.floor(qty / (used30 / 30)) : null;
  const lastIn = events.find((e) => e.type === 'IN');

  return (
    <DetailPage backLabel="Inventory" onBack={onBack} scrollKey={item.id}>
      <DetailHeader
        avatar={false}
        name={item.name}
        title={item.name}
        meta={[categoryLabel(item.category), item.sku ? <span className={s.ref}>{item.sku}</span> : null]}
        pills={
          level !== 'ok' || (expiryDays != null && expiryDays <= EXPIRY_WARNING_DAYS) ? (
            <>
              {level !== 'ok' ? <Pill tone={lv.tone}>{lv.label}</Pill> : null}
              {expiryDays != null && expiryDays <= EXPIRY_WARNING_DAYS ? (
                <Pill tone={expiryDays < 0 ? 'bad' : 'warn'}>{expiryDays < 0 ? 'Expired' : `Expires in ${plural(expiryDays, 'day')}`}</Pill>
              ) : null}
            </>
          ) : undefined
        }
        actions={
          <>
            <button type="button" className={s.btn} onClick={() => openItemForm(item)}>
              <Icon name="edit" size={16} /> Edit
            </button>
            <button type="button" className={s.btn} onClick={() => setRestocking(true)}>
              <Icon name="plus" size={16} /> Restock
            </button>
            <button type="button" className={s.btnPrimary} onClick={() => openUsageForm(item.id)} disabled={qty <= 0}>
              <Icon name="arrowUp" size={16} /> Record usage
            </button>
          </>
        }
      />

      <section className={s.itmTop} aria-label="Stock">
        <div className={cx(s.fig, s.figDark, s.itmLevel)}>
          <div className={s.itmLevelText}>
            <span className={s.figLabel}>In stock</span>
            <span className={s.itmLevelValue}>{quantityLabel(qty, item.unit)}</span>
            <span className={s.itmLevelNote}>{levelNote(qty, min, max, item.unit, level)}</span>
          </div>
          <StockRing qty={qty} min={min} max={max} unit={item.unit} tone={level} />
        </div>

        <dl className={s.itmFacts}>
          <div>
            <dt>Used in the last 30 days</dt>
            <dd>{quantityLabel(used30, item.unit)}</dd>
            <dd className={s.itmFactSub}>{out30.length ? plural(out30.length, 'record') : 'Nothing recorded'}</dd>
          </div>
          <div>
            <dt>Lasts about</dt>
            <dd>{daysLeft == null ? <span className={s.itmFactNone}>No estimate yet</span> : plural(daysLeft, 'day')}</dd>
            <dd className={s.itmFactSub}>{daysLeft == null ? 'Needs usage in the last 30 days' : 'At the last 30 days’ rate'}</dd>
          </div>
          <div>
            <dt>Expiry</dt>
            <dd>{item.expiryDate && expiryDays != null ? shortDate(item.expiryDate) : <span className={s.itmFactNone}>No date</span>}</dd>
            <dd className={s.itmFactSub}>
              {expiryDays == null ? 'None recorded' : expiryDays < 0 ? `Expired ${plural(-expiryDays, 'day')} ago` : `In ${plural(expiryDays, 'day')}`}
            </dd>
          </div>
        </dl>
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          <Panel title="Movement history" meta={plural(events.length, 'movement')} empty={events.length ? undefined : 'No movements recorded yet'}>
            {events.length ? (
              <Paged rows={events} size={8} noun="movement">
                {(page) => (
                  <ul className={s.actList}>
                    {page.map((e) => (
                      <MovementRow key={e.id} event={e} who={nameOf(e.clerkId)} />
                    ))}
                  </ul>
                )}
              </Paged>
            ) : null}
          </Panel>

          <Panel title="Purchase requests" meta={plural(itemRequests.length, 'request')} empty={itemRequests.length ? undefined : 'Not in any request yet'}>
            {itemRequests.length ? (
              <Paged rows={itemRequests} size={8} noun="request">
                {(page) => (
                  <div className={s.ordList}>
                    {page.map((r) => (
                      <RequestRow key={r.id} request={r} compact onOpen={() => openRequest(r)} />
                    ))}
                  </div>
                )}
              </Paged>
            ) : null}
          </Panel>
        </div>

        <div className={s.stack}>
          <Panel title="Details">
            <DetailList
              rows={[
                { label: 'Code', value: item.sku ? <span className={s.ref}>{item.sku}</span> : null },
                { label: 'Category', value: categoryLabel(item.category) },
                { label: 'Unit', value: item.unit },
                { label: 'Minimum', value: quantityLabel(min, item.unit) },
                { label: 'Maximum', value: max ? quantityLabel(max, item.unit) : null },
                { label: 'Batch', value: item.batchNumber ? <span className={s.ref}>{item.batchNumber}</span> : null },
                { label: 'Location', value: item.location },
                { label: 'Department', value: item.department },
                { label: 'Last restocked', value: lastIn ? shortDate(lastIn.date) : null },
                { label: 'Added', value: item.createdAt ? shortDate(item.createdAt) : null },
              ]}
            />
          </Panel>
        </div>
      </div>
      {restocking ? <RestockModal item={item} onClose={() => setRestocking(false)} /> : null}
      {requestWindow}
    </DetailPage>
  );
}

export function MovementRow({ event: e, who }: { event: MovementEvent; who: string }) {
  const sign = e.type === 'IN' ? '+' : '−';
  return (
    <li className={s.itmMv}>
      <span className={cx(s.itmMvDir, e.type === 'IN' && s.itmMvIn)} aria-hidden="true">
        <Icon name={e.type === 'IN' ? 'arrowDown' : 'arrowUp'} size={14} />
      </span>
      <span className={s.itmMvMain}>
        <span className={s.actWhat}>{MOVEMENT_LABEL[e.subtype] || e.subtype}</span>
        <span className={s.itmMvMeta}>{[who, e.purpose && e.purpose !== e.subtype ? e.purpose.replace(/^Bill:\s*/, '') : ''].filter(Boolean).join(' · ') || ' '}</span>
      </span>
      <span className={s.itmMvQty}>
        {sign}
        {quantityLabel(e.quantity, e.unit)}
      </span>
      <span className={s.actWhen} title={dateTime(e.date)}>
        {relativeTime(e.date)}
      </span>
    </li>
  );
}

function levelNote(qty: number, min: number, max: number, unit: string, tone: 'ok' | 'low' | 'out') {
  if (tone === 'out') return 'Nothing left. Request more or restock';
  if (tone === 'low') return `${quantityLabel(Math.max(0, min - qty), unit)} below the minimum of ${quantityLabel(min, unit)}`;
  if (max && qty > max) return `${quantityLabel(qty - max, unit)} over the maximum of ${quantityLabel(max, unit)}`;
  return `Minimum ${quantityLabel(min, unit)}${max ? ` · maximum ${quantityLabel(max, unit)}` : ''}`;
}
