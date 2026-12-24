import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import type { StockEditRequest, StockItem } from '../../../types/portal.ts';
import { Paged, Avatar, EmptyState, FilterSelect, Icon, PageHeader, Pagination, Tabs, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { PRIORITY_RANK, plural, relativeTime, shortDate, ts, type Purchase } from './supervisorModel.ts';
import PurchaseDetail from './PurchaseDetail.tsx';
import { PurchaseListHead, PurchaseRow } from './PurchaseRow.tsx';
import { useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

type Tab = 'requests' | 'stock';
type Show = 'waiting' | 'rejected' | 'all';

const SHOW_OPTIONS: { value: Show; label: string }[] = [
  { value: 'waiting', label: 'Waiting for you' },
  { value: 'rejected', label: 'Rejected by you' },
  { value: 'all', label: 'All requests' },
];

function matchesShow(p: Purchase, show: Show) {
  if (show === 'waiting') return p.stage === 'review';
  if (show === 'rejected') return p.stage === 'rejected';
  return true;
}

export default function SupervisorApprovals() {
  const { purchases, editRequests } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');

  const tab: Tab = params.get('tab') === 'stock' ? 'stock' : 'requests';
  const showParam = params.get('show');
  const show: Show = showParam === 'rejected' || showParam === 'all' ? showParam : 'waiting';
  const openId = params.get('request') || '';

  function setParam(key: string, value: string, fallback: string) {
    const p = new URLSearchParams(params);
    if (value === fallback) p.delete(key);
    else p.set(key, value);
    setParams(p, { replace: true });
  }

  function openRequest(id: string) {
    const p = new URLSearchParams(params);
    p.set('request', id);
    setParams(p);
  }

  function closeRequest() {
    if (location.key !== 'default') {
      navigate(-1);
      return;
    }
    const p = new URLSearchParams(params);
    p.delete('request');
    setParams(p, { replace: true });
  }

  const selected = useMemo(() => purchases.find((p) => p.id === openId) || null, [purchases, openId]);
  const waitingCount = purchases.filter((p) => p.stage === 'review').length;
  const counts = useMemo(
    () => Object.fromEntries(SHOW_OPTIONS.map((o) => [o.value, purchases.filter((p) => matchesShow(p, o.value)).length])) as Record<Show, number>,
    [purchases]
  );

  const visible = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return purchases
      .filter((p) => matchesShow(p, show))
      .filter((p) => {
        if (!needles.length) return true;
        const hay = [p.title, p.ref, p.clerkName, p.department, p.location, ...p.req.lines.map((l) => l.description)].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      })
      .sort((a, b) =>
        show === 'waiting'
          ? (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2) || ts(a.requestedAt) - ts(b.requestedAt)
          : ts(b.requestedAt) - ts(a.requestedAt)
      );
  }, [purchases, show, query, shellQuery]);

  const paged = usePaged(visible, 10, [show, query, shellQuery]);
  const searching = Boolean(query.trim() || shellQuery.trim());

  return (
    <div className={s.page}>
      <PageHeader title="Approvals" subtitle="Requests that need your decision" />

      <Tabs
        label="Approval type"
        value={tab}
        onChange={(t) => setParam('tab', t, 'requests')}
        items={[
          { key: 'requests', label: 'Purchase requests', count: waitingCount },
          { key: 'stock', label: 'Stock changes', count: editRequests.length },
        ]}
      />

      {tab === 'stock' ? (
        <StockChanges />
      ) : (
        <section className={s.ordPanel}>
          <div className={s.ordFilters} role="search">
            <div className={s.ordSearch}>
              <Icon name="search" size={17} />
              <input
                type="search"
                placeholder="Search request, clerk or item"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search requests"
              />
            </div>
            <FilterSelect
              label="Show"
              value={show}
              onChange={(v) => setParam('show', v, 'waiting')}
              options={SHOW_OPTIONS.map((o) => ({ value: o.value, label: o.label, hint: counts[o.value] }))}
            />
            <span className={s.ordCount}>{plural(visible.length, 'request')}</span>
          </div>

          {visible.length ? (
            <>
              <div className={s.ordList}>
                <PurchaseListHead who="Requested by" when="Requested" />
                {paged.items.map((p) => (
                  <PurchaseRow key={p.id} purchase={p} who="clerk" hideStage={show === 'waiting'} actionLabel={p.stage === 'review' ? 'Review' : 'View'} onOpen={() => openRequest(p.id)} />
                ))}
              </div>
              <Pagination {...paged} noun="request" />
            </>
          ) : (
            <EmptyState
              icon={searching ? 'search' : 'checkCircle'}
              title={searching ? 'No requests match your search' : show === 'waiting' ? 'You are all caught up' : 'No requests here yet'}
              body={
                searching
                  ? 'Try another request number, clerk or item.'
                  : show === 'waiting'
                    ? 'New purchase requests from your clerks will appear here.'
                    : undefined
              }
            />
          )}
        </section>
      )}

      {selected ? <PurchaseDetail key={selected.id} purchase={selected} onBack={closeRequest} /> : null}
    </div>
  );
}

/* ── Stock changes a clerk asked for ─────────────────────────────────────── */

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  sku: 'Code',
  category: 'Category',
  unit: 'Unit',
  quantity: 'Quantity',
  minThreshold: 'Minimum level',
  maxThreshold: 'Maximum level',
  expiryDate: 'Expiry date',
  batchNumber: 'Batch number',
  location: 'Location',
  department: 'Department',
};

function showValue(key: string, value: unknown): string {
  if (value === undefined || value === null || String(value).trim() === '') return '—';
  if (key === 'expiryDate') return shortDate(String(value));
  if (typeof value === 'number') return value.toLocaleString();
  return String(value);
}

function StockChanges() {
  const { editRequests, stock } = useSupervisorWorkspace();
  if (!editRequests.length) {
    return (
      <section className={s.ordPanel}>
        <EmptyState icon="checkCircle" title="No stock changes to review" body="When a clerk edits an item that needs your approval, the change waits here." />
      </section>
    );
  }
  return (
    <Paged rows={editRequests} size={10} noun="stock change">
      {(page) => (
        <div className={s.stack}>
          {page.map((r) => (
            <StockChangeCard key={r.id} request={r} item={stock.find((i) => i.id === r.stockItemId)} />
          ))}
        </div>
      )}
    </Paged>
  );
}

function StockChangeCard({ request: r, item }: { request: StockEditRequest; item?: StockItem }) {
  const { approveStockEditRequest, rejectStockEditRequest } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const fields = Object.keys(r.changedFields || {});

  async function decide(kind: 'approve' | 'reject') {
    setBusy(kind);
    try {
      if (kind === 'approve') await approveStockEditRequest(r.id, note.trim());
      else await rejectStockEditRequest(r.id, note.trim());
      showFlash(kind === 'approve' ? `Change to ${r.stockItemName} applied.` : `Change to ${r.stockItemName} rejected.`, kind === 'approve' ? 'ok' : 'warn');
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not save your decision. Try again.', 'error');
      setBusy(null);
    }
  }

  return (
    <section className={s.ordPanel} aria-label={`Stock change for ${r.stockItemName}`}>
      <div className={s.prdPanelHead}>
        <div className={s.changeHead}>
          <Avatar name={r.requestedByName || 'Clerk'} className={s.ordAvatar} />
          <div>
            <h2 className={s.panelTitle}>{r.stockItemName}</h2>
            <p className={s.panelSub}>
              {r.requestedByName || 'A clerk'} · {relativeTime(r.createdAt)}
            </p>
          </div>
        </div>
        <span className={s.ordPanelMeta}>{plural(fields.length, 'change')}</span>
      </div>
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Field</th>
              <th>Now</th>
              <th>Requested</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((key) => {
              const before = r.previousValues?.[key] ?? (item as Record<string, unknown> | undefined)?.[key];
              return (
                <tr key={key}>
                  <td className={s.cellTitle}>{FIELD_LABELS[key] || key}</td>
                  <td className={cx(s.num, s.muted)}>{showValue(key, before)}</td>
                  <td className={cx(s.num, s.strong)}>{showValue(key, r.changedFields[key])}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={s.setFoot}>
        <input
          className={cx(s.input, s.changeNote)}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note to the clerk (optional)"
          aria-label="Note to the clerk"
          disabled={!!busy}
        />
        <button type="button" className={s.btnDanger} onClick={() => decide('reject')} disabled={!!busy}>
          {busy === 'reject' ? 'Rejecting…' : 'Reject'}
        </button>
        <button type="button" className={s.btnPrimary} onClick={() => decide('approve')} disabled={!!busy}>
          {busy === 'approve' ? 'Applying…' : 'Approve change'}
        </button>
      </div>
    </section>
  );
}
