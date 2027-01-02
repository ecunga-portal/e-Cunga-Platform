/* The clerk's purchase requests: write one, follow each to delivery, and act when it is their turn. */
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import { EmptyState, FilterSelect, Icon, PageHeader, Pagination, Tabs, styles as s, usePaged } from '../workspace/ui.tsx';
import { REQUEST_STAGE_META, plural, shortDate, type ClerkRequest, type RequestStage } from './clerkModel.ts';
import { ClerkRequestDetail, RequestListHead, RequestRow } from './ClerkRequestDetail.tsx';
import { RequestFormModal, newLine, type DraftLine } from './RequestForm.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

type View = 'all' | 'todo' | 'review' | 'open' | 'done' | 'closed';

const OPEN: RequestStage[] = ['quoting', 'quoted', 'invoicing', 'payment'];

const VIEWS: { key: View; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'todo', label: 'Needs you' },
  { key: 'review', label: 'Waiting for approval' },
  { key: 'open', label: 'In progress' },
  { key: 'done', label: 'Completed' },
  { key: 'closed', label: 'Rejected' },
];

function isView(v: string | null): v is View {
  return !!v && VIEWS.some((x) => x.key === v);
}

function inView(r: ClerkRequest, v: View) {
  if (v === 'todo') return Boolean(r.todo);
  if (v === 'review') return r.stage === 'review';
  if (v === 'open') return OPEN.includes(r.stage);
  if (v === 'done') return r.stage === 'done';
  if (v === 'closed') return r.stage === 'rejected' || r.stage === 'cancelled';
  return true;
}

function monthKey(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function ClerkRequests() {
  const { requests, stock, companyName, storeName, categoryLabel, refreshPortalState } = useClerkWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState('all');
  const [writing, setWriting] = useState<{ prefill?: DraftLine[] } | null>(null);

  /* The quotation or payment status may have moved on since the last poll. */
  useEffect(() => {
    refreshPortalState({ force: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Lines sent from elsewhere (older Inventory links) start a new request. */
  useEffect(() => {
    const prefill = (location.state as { prefillReqLines?: { description?: string; quantityRequested?: number; unit?: string }[] } | null)?.prefillReqLines;
    if (!Array.isArray(prefill) || !prefill.length) return;
    setWriting({ prefill: prefill.map((l) => newLine({ description: l.description || '', quantity: String(l.quantityRequested || 1), unit: l.unit || 'units' })) });
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.state]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (params.get('new') !== '1') return;
    setWriting({});
    const p = new URLSearchParams(params);
    p.delete('new');
    setParams(p, { replace: true });
  }, [params, setParams]);

  const raw = params.get('view');
  const view: View = isView(raw) ? raw : 'all';
  const openId = params.get('request') || '';

  function setView(next: View) {
    const p = new URLSearchParams(params);
    if (next === 'all') p.delete('view');
    else p.set('view', next);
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

  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.key, requests.filter((r) => inView(r, v.key)).length])) as Record<View, number>, [requests]);
  const months = useMemo(() => {
    const keys = [...new Set(requests.map((r) => monthKey(r.requestedAt)).filter(Boolean))].sort().reverse();
    return keys.map((k) => {
      const [y, m] = k.split('-').map(Number);
      return { value: k, label: new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
    });
  }, [requests]);

  const rows = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return requests
      .filter((r) => inView(r, view))
      .filter((r) => month === 'all' || monthKey(r.requestedAt) === month)
      .filter((r) => {
        if (!needles.length) return true;
        const hay = [r.id, r.ref, r.title, r.supplierName, ...(r.req.lines || []).map((l) => l.description)].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      });
  }, [requests, view, month, query, shellQuery]);

  const paged = usePaged(rows, 10, [view, month, query, shellQuery]);
  const filtered = month !== 'all' || query.trim() !== '';

  /** Every line of the requests in view, one row each, for the store's records. */
  function exportLines() {
    const categoryOf = (name: string) => {
      const n = name.trim().toLowerCase();
      const item = stock.find((i) => i.name.trim().toLowerCase() === n);
      return item ? categoryLabel(item.category) : '';
    };
    const monthLabel = months.find((m) => m.value === month)?.label || 'All months';
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Requested items', companyName, period: monthLabel }),
      ['Request', 'Sent', 'Needed by', 'Status', 'Department', 'Item', 'Quantity', 'Unit', 'Category'],
    ];
    for (const r of rows) {
      for (const l of r.req.lines || []) {
        aoa.push([
          r.ref,
          r.stage === 'draft' ? 'Not sent' : shortDate(r.requestedAt),
          l.dateValue ? shortDate(l.dateValue) : '',
          REQUEST_STAGE_META[r.stage].label,
          r.department,
          l.description,
          Number(l.quantity) || 0,
          l.unit || 'units',
          categoryOf(l.description),
        ]);
      }
    }
    downloadAoAAsXlsx(`requested-items-${month === 'all' ? 'all' : month}-${new Date().toISOString().slice(0, 10)}`, aoa, 'Requests');
  }

  const selected = openId ? requests.find((r) => r.id === openId) : undefined;
  return (
    <div className={s.page}>
      <PageHeader
        title="Requests"
        subtitle={storeName ? `Purchase requests for ${storeName}` : 'Your purchase requests'}
        actions={
          <>
            <button type="button" className={s.btn} onClick={exportLines} disabled={!rows.length}>
              <Icon name="download" size={17} /> Export to Excel
            </button>
            <button type="button" className={s.btnPrimary} onClick={() => setWriting({})}>
              <Icon name="plus" size={17} /> New request
            </button>
          </>
        }
      />

      <Tabs<View> items={VIEWS.map((v) => ({ ...v, count: v.key === 'all' ? undefined : counts[v.key] }))} value={view} onChange={setView} label="Requests by status" />

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Search requests or items" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search requests" />
          </div>
          {months.length > 1 ? <FilterSelect label="Month" value={month} onChange={setMonth} options={[{ value: 'all', label: 'All' }, ...months]} /> : null}
          <span className={s.ordCount}>
            {plural(rows.length, 'request')}
            {filtered ? (
              <button
                type="button"
                className={s.ordClear}
                onClick={() => {
                  setQuery('');
                  setMonth('all');
                }}
              >
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {rows.length ? (
          <>
            <div className={s.ordList}>
              <RequestListHead />
              {paged.items.map((r) => (
                <RequestRow key={r.id} request={r} onOpen={() => openRequest(r.id)} />
              ))}
            </div>
            <Pagination {...paged} noun="request" />
          </>
        ) : requests.length ? (
          <EmptyState
            icon={view === 'todo' ? 'checkCircle' : 'search'}
            title={view === 'todo' && !filtered ? 'Nothing needs you' : 'No requests match'}
            body={view === 'todo' && !filtered ? 'Requests that wait for you show up here' : 'Try another search, month or status'}
          />
        ) : (
          <EmptyState
            icon="inbox"
            title="No requests yet"
            body="When stock runs low, ask your supervisor for more here"
            action={
              <button type="button" className={s.btnPrimary} onClick={() => setWriting({})}>
                <Icon name="plus" size={16} /> New request
              </button>
            }
          />
        )}
      </section>

      {selected ? <ClerkRequestDetail key={selected.id} request={selected} onBack={closeRequest} /> : null}
      {writing ? <RequestFormModal prefill={writing.prefill} onClose={() => setWriting(null)} /> : null}
    </div>
  );
}
