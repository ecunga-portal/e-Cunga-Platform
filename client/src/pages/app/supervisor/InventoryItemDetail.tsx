/* One stock item: its level, where it went, the purchases that brought it in, and the actions on it. */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { buildInventoryMovement, type MovementEvent } from '../../../utils/inventoryMovement.ts';
import type { StockItem } from '../../../types/portal.ts';
import { Paged, Icon, Pill, cx, styles as s } from '../workspace/ui.tsx';
import { PurchaseRow } from './PurchaseRow.tsx';
import { DetailHeader, DetailList, DetailPage, Panel } from './detailParts.tsx';
import {
  EXPIRY_WARNING_DAYS,
  STOCK_LEVEL_META,
  dateTime,
  daysToExpiry,
  departmentKey,
  plural,
  quantityLabel,
  relativeTime,
  shortDate,
  stockLevel,
  ts,
} from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';
import { usePurchaseWindow } from './usePurchaseWindow.tsx';

const DAY = 86_400_000;

/** The movement helper's labels, in plain words. */
const MOVEMENT_LABEL: Record<string, string> = {
  'Initial Stock': 'Opening stock',
  'Stock Adjustment (+)': 'Count corrected up',
  'Stock Adjustment (−)': 'Count corrected down',
  Billed: 'Billed',
  Usage: 'Used',
  Consumption: 'Used',
  'Stock Addition': 'Stock added',
  Requisition: 'Delivered from a purchase',
  'Requisition (partial)': 'Part delivered from a purchase',
};

export default function InventoryItemDetail({
  item,
  categoryLabel,
  onBack,
  onEdit,
  onRemove,
}: {
  item: StockItem;
  categoryLabel: string;
  onBack: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { state, purchases, staff, departments } = useSupervisorWorkspace();
  const name = item.name.trim().toLowerCase();
  const level = stockLevel(item);
  const lv = STOCK_LEVEL_META[level];
  const qty = Number(item.quantity) || 0;
  const min = Number(item.minThreshold) || 0;
  const max = Number(item.maxThreshold) || 0;
  const expiryDays = daysToExpiry(item);

  const events = useMemo(() => {
    const own = (state.consumptions || []).filter((c) => c.itemId === item.id || String(c.itemName || '').trim().toLowerCase() === name);
    return buildInventoryMovement({
      consumptions: own,
      requisitions: state.requisitions || [],
      stockItems: [item],
      productSearch: item.name,
      startMs: 0,
      endMs: Date.now() + DAY,
    }).events.filter((e) => e.productName.trim().toLowerCase() === name);
  }, [state.consumptions, state.requisitions, item, name]);

  const requests = useMemo(
    () =>
      purchases
        .filter((p) => (p.req.lines || []).some((l) => String(l.description || '').trim().toLowerCase() === name))
        .sort((a, b) => ts(b.requestedAt) - ts(a.requestedAt)),
    [purchases, name]
  );

  const since = Date.now() - 30 * DAY;
  const out30 = events.filter((e) => e.type === 'OUT' && e.dateMs >= since && !e.subtype.startsWith('Stock Adjustment'));
  const used30 = out30.reduce((a, e) => a + e.quantity, 0);
  const daysLeft = used30 > 0 ? Math.floor(qty / (used30 / 30)) : null;
  const lastIn = events.find((e) => e.type === 'IN');

  const holder = staff.find((u) => u.id === item.ownerId);
  const department = departments.find((d) => departmentKey(d.name) === departmentKey(item.department));
  const { openPurchase, purchaseWindow } = usePurchaseWindow();
  const holderName = (id: string) => staff.find((u) => u.id === id)?.fullName || '';

  return (
    <DetailPage backLabel="Inventory" onBack={onBack} scrollKey={item.id}>
      <DetailHeader
        avatar={false}
        name={item.name}
        title={item.name}
        meta={[categoryLabel, item.sku ? <span className={s.ref}>{item.sku}</span> : null]}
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
          <button type="button" className={s.btnPrimary} onClick={onEdit}>
            <Icon name="edit" size={16} /> Edit item
          </button>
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
                      <MovementRow key={e.id} event={e} who={holderName(e.clerkId)} />
                    ))}
                  </ul>
                )}
              </Paged>
            ) : null}
          </Panel>

          <Panel title="Purchase requests" meta={plural(requests.length, 'request')} empty={requests.length ? undefined : 'Not in any request yet'}>
            {requests.length ? (
              <Paged rows={requests} size={8} noun="request">
                {(page) => (
                  <div className={s.ordList}>
                    {page.map((p) => (
                      <PurchaseRow key={p.id} purchase={p} who="clerk" compact onOpen={() => openPurchase(p)} />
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
                { label: 'Category', value: categoryLabel },
                { label: 'Unit', value: item.unit },
                { label: 'Minimum', value: quantityLabel(min, item.unit) },
                { label: 'Maximum', value: max ? quantityLabel(max, item.unit) : null },
                { label: 'Batch', value: item.batchNumber ? <span className={s.ref}>{item.batchNumber}</span> : null },
                { label: 'Location', value: item.location },
                {
                  label: 'Department',
                  value: department ? <Link to={`${BASE}/departments?department=${encodeURIComponent(department.id)}`}>{department.name}</Link> : item.department,
                },
                { label: 'Held by', value: holder ? <Link to={`${BASE}/staff?member=${encodeURIComponent(holder.id)}`}>{holder.fullName || holder.email}</Link> : null },
                { label: 'Last restocked', value: lastIn ? shortDate(lastIn.date) : null },
                { label: 'Added', value: item.createdAt ? shortDate(item.createdAt) : null },
              ]}
            />
          </Panel>

          <Panel title="Remove item">
            <div className={s.cardBody}>
              <p className={s.muted}>Takes it off every stock list. Past requests and usage keep its name.</p>
              <div className={s.btnRow}>
                <button type="button" className={s.btnDanger} onClick={onRemove}>
                  <Icon name="trash" size={16} /> Remove
                </button>
              </div>
            </div>
          </Panel>
        </div>
      </div>
      {purchaseWindow}
    </DetailPage>
  );
}

function MovementRow({ event: e, who }: { event: MovementEvent; who: string }) {
  const sign = e.type === 'IN' ? '+' : '−';
  return (
    <li className={s.itmMv}>
      <span className={cx(s.itmMvDir, e.type === 'IN' && s.itmMvIn)} aria-hidden="true">
        <Icon name={e.type === 'IN' ? 'arrowDown' : 'arrowUp'} size={14} />
      </span>
      <span className={s.itmMvMain}>
        <span className={s.actWhat}>{MOVEMENT_LABEL[e.subtype] || e.subtype}</span>
        <span className={s.itmMvMeta}>{[who, e.purpose && e.purpose !== e.subtype ? e.purpose : ''].filter(Boolean).join(' · ') || ' '}</span>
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
  if (tone === 'out') return 'Nothing left. Ask the clerk for a purchase request';
  if (tone === 'low') return `${quantityLabel(Math.max(0, min - qty), unit)} below the minimum of ${quantityLabel(min, unit)}`;
  if (max && qty > max) return `${quantityLabel(qty - max, unit)} over the maximum of ${quantityLabel(max, unit)}`;
  return `Minimum ${quantityLabel(min, unit)}${max ? ` · maximum ${quantityLabel(max, unit)}` : ''}`;
}

const R = 42;
const C = 2 * Math.PI * R;

/**
 * How full the shelf is: the ring fills toward the maximum (amber when at or below the minimum),
 * with a white tick at the minimum. Lengths are SVG attributes, so no inline styles.
 */
export function StockRing({ qty, min, max, unit, tone }: { qty: number; min: number; max: number; unit: string; tone: 'ok' | 'low' | 'out' }) {
  const top = Math.max(max, min * 2, qty, 1);
  const share = Math.min(1, qty / top);
  const minShare = Math.min(1, min / top);
  const angle = (minShare * 360 - 90) * (Math.PI / 180);
  const tick = (r: number) => ({ x: 50 + r * Math.cos(angle), y: 50 + r * Math.sin(angle) });
  const a = tick(R - 8);
  const b = tick(R + 8);
  const pct = Math.round(share * 100);
  return (
    <div className={s.ring}>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${quantityLabel(qty, unit)} in stock, ${pct}% of the ${max ? 'maximum' : 'scale'}, minimum ${quantityLabel(min, unit)}`}>
        <circle className={s.ringTrack} cx="50" cy="50" r={R} />
        {share > 0 ? (
          <circle
            className={cx(s.ringFill, tone !== 'ok' && s.ringFillLow)}
            cx="50"
            cy="50"
            r={R}
            strokeDasharray={`${share * C} ${C}`}
            transform="rotate(-90 50 50)"
          />
        ) : null}
        {min > 0 ? (
          <>
            {/* A card-coloured cut under the tick keeps it visible on the white fill too */}
            <line className={s.ringMinGap} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
            <line className={s.ringMin} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          </>
        ) : null}
      </svg>
      <span className={s.ringCenter}>
        <span className={s.ringPct}>{pct}%</span>
        <span className={s.ringCaption}>{max ? 'of maximum' : 'of scale'}</span>
      </span>
    </div>
  );
}
