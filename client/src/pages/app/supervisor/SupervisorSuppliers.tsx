import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../../../api/client.ts';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { Paged, ActionButton, Avatar, Callout, EmptyState, Icon, Modal, PageHeader, Pill, RowActions, Tabs, cx, styles as s } from '../workspace/ui.tsx';
import { PurchaseRow } from './PurchaseRow.tsx';
import { DetailHeader, DetailList, DetailPage, Figure, Panel } from './detailParts.tsx';
import { OPEN_STAGES, compactMoney, money, plural, relativeTime, ts, type Purchase } from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';
import { usePurchaseWindow } from './usePurchaseWindow.tsx';

/** A supplier company as `/api/supplier-directory` returns it. */
interface DirectorySupplier {
  id: string;
  companyName: string;
  name?: string;
  industry: string;
  location: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  catalogSize?: number;
  linked: boolean;
  lowestPrice?: number;
  catalog?: { id?: string; _id?: string; name: string; unit?: string; price?: number; quantity?: number; category?: string }[];
}

type Tab = 'yours' | 'find';

function errorText(err: unknown, fallback: string): string {
  return (err instanceof ApiError && err.body?.error) || (err instanceof Error && err.message) || fallback;
}

export default function SupervisorSuppliers() {
  const { suppliers: supplierUsers, purchases, currency, refreshPortalState, portalUsesLive } = useSupervisorWorkspace();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<DirectorySupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [connecting, setConnecting] = useState<DirectorySupplier | null>(null);

  const tab: Tab = params.get('tab') === 'find' ? 'find' : 'yours';
  const openId = params.get('supplier');
  function openSupplier(id: string | null) {
    const p = new URLSearchParams(params);
    if (id) p.set('supplier', id);
    else p.delete('supplier');
    setParams(p);
  }
  function setTab(next: Tab) {
    const p = new URLSearchParams(params);
    if (next === 'yours') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await apiFetch<{ suppliers?: DirectorySupplier[] }>('/supplier-directory');
      setDirectory(res.suppliers || []);
    } catch (err) {
      setDirectory([]);
      setLoadError(errorText(err, 'Could not load the supplier directory.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Your suppliers: every linked supplier account, enriched with directory details when available. */
  const yours = useMemo(() => {
    const byCompany = new Map(directory.map((d) => [d.id, d]));
    const seen = new Set<string>();
    const rows: { key: string; companyId: string; name: string; contact: string; email: string; phone: string; location: string; catalogSize?: number; userIds: string[] }[] = [];
    for (const u of supplierUsers) {
      const key = String(u.companyId || u.id);
      if (seen.has(key)) {
        rows.find((r) => r.key === key)?.userIds.push(u.id);
        continue;
      }
      seen.add(key);
      const d = byCompany.get(key);
      rows.push({
        key,
        companyId: key,
        name: d?.companyName || u.companyName || u.fullName,
        contact: d?.contactPerson || u.fullName,
        email: d?.contactEmail || u.email,
        phone: d?.contactPhone || u.phone,
        location: d?.location || u.location,
        catalogSize: d?.catalogSize,
        userIds: [u.id],
      });
    }
    for (const d of directory) {
      if (d.linked && !seen.has(d.id)) {
        rows.push({ key: d.id, companyId: d.id, name: d.companyName, contact: d.contactPerson, email: d.contactEmail, phone: d.contactPhone, location: d.location, catalogSize: d.catalogSize, userIds: [] });
      }
    }
    return rows.map((r) => {
      const mine = purchases.filter((p) => (p.supplierId && r.userIds.includes(p.supplierId)) || (!!p.supplierName && p.supplierName === r.name));
      const paid = mine.reduce((sum, p) => sum + p.amountPaid, 0);
      const open = mine.filter((p) => OPEN_STAGES.includes(p.stage) && p.stage !== 'review').length;
      const owed = mine.reduce((sum, p) => sum + (p.payment ? p.balance : 0), 0);
      const last = mine.reduce((max, p) => Math.max(max, ts(p.updatedAt)), 0);
      return { ...r, purchases: mine, orders: mine.length, open, paid, owed, last };
    });
  }, [supplierUsers, directory, purchases]);

  const others = useMemo(() => directory.filter((d) => !d.linked && !yours.some((y) => y.companyId === d.id)), [directory, yours]);

  const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
  const match = (...fields: (string | undefined)[]) => !needles.length || needles.every((n) => fields.join(' ').toLowerCase().includes(n));
  const yourRows = yours.filter((r) => match(r.name, r.contact, r.email, r.location)).sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
  const findRows = others
    .filter((d) => match(d.companyName, d.contactPerson, d.industry, d.location))
    .sort((a, b) => (b.catalogSize || 0) - (a.catalogSize || 0) || a.companyName.localeCompare(b.companyName));

  const openYours = openId ? yours.find((r) => r.companyId === openId) : undefined;
  const openOther = openId && !openYours ? directory.find((d) => d.id === openId) : undefined;
  const view: SupplierView | null = openYours
    ? { ...openYours, industry: directory.find((d) => d.id === openYours.companyId)?.industry || '', linked: true }
    : openOther
      ? {
          key: openOther.id,
          companyId: openOther.id,
          name: openOther.companyName,
          contact: openOther.contactPerson,
          email: openOther.contactEmail,
          phone: openOther.contactPhone,
          location: openOther.location,
          industry: openOther.industry,
          catalogSize: openOther.catalogSize,
          linked: false,
          purchases: [],
          orders: 0,
          open: 0,
          paid: 0,
          owed: 0,
        }
      : null;

  return (
    <div className={s.page}>
      <PageHeader title="Suppliers" subtitle="Who quotes for your purchase requests, and who else you could buy from" />

      <Tabs
        label="Suppliers"
        value={tab}
        onChange={setTab}
        items={[
          { key: 'yours', label: 'Your suppliers', count: yours.length },
          { key: 'find', label: 'Find suppliers', count: loading || loadError ? undefined : others.length },
        ]}
      />

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder={tab === 'yours' ? 'Search your suppliers' : 'Search by company, product area or location'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search suppliers"
            />
          </div>
          <span className={s.ordCount}>{plural(tab === 'yours' ? yourRows.length : findRows.length, 'supplier')}</span>
        </div>

        {tab === 'yours' ? (
          yourRows.length ? (
            <Paged rows={yourRows} size={10} noun="supplier">
              {(page) => (
                <div className={s.ordList}>
                  <div className={cx(s.ordRow, s.ordRowStatic, s.supRow, s.ordHead)} aria-hidden="true">
                    <span />
                    <span>Supplier</span>
                    <span className={s.ordItems}>Contact</span>
                    <span className={s.ordHeadRight}>Purchases</span>
                    <span className={s.ordHeadRight}>Paid</span>
                    <span className={s.ordHeadRight}>Actions</span>
                  </div>
                  {page.map((r) => (
                    <div key={r.key} className={cx(s.ordRow, s.ordRowStatic, s.supRow)}>
                      <span className={s.ordAvatarWrap}>
                        <Avatar name={r.name} className={s.ordAvatar} />
                      </span>
                      <button type="button" className={s.ordMain} onClick={() => openSupplier(r.companyId)}>
                        <span className={s.ordFacility}>{r.name}</span>
                        <span className={s.ordMeta}>
                          {r.location || 'Location not given'}
                          {r.catalogSize != null ? ` · ${plural(r.catalogSize, 'product')}` : ''}
                        </span>
                      </button>
                      <span className={s.ordItems}>
                        <span className={s.supContact}>
                          <span>{r.contact}</span>
                          <span className={s.prdDim}>{r.phone || r.email}</span>
                        </span>
                      </span>
                      <span className={s.ordTags}>
                        {r.orders ? (
                          <>
                            <span className={s.num}>{r.orders}</span>
                            {r.open ? <span className={s.prdDim}>· {r.open} open</span> : null}
                          </>
                        ) : (
                          <span className={s.prdDim}>None yet</span>
                        )}
                      </span>
                      <span className={cx(s.ordWhen, s.num)}>{r.paid ? compactMoney(r.paid, currency) : <span className={s.prdDim}>Nothing yet</span>}</span>
                      <RowActions>
                        <ActionButton icon="eye" label="View" onClick={() => openSupplier(r.companyId)} />
                      </RowActions>
                    </div>
                  ))}
                </div>
              )}
            </Paged>
          ) : (
            <EmptyState
              icon="truck"
              title="No suppliers connected yet"
              body="Connect a supplier so you can send them purchase requests to quote."
              action={
                <button type="button" className={s.btnPrimary} onClick={() => setTab('find')}>
                  <Icon name="search" size={16} /> Find suppliers
                </button>
              }
            />
          )
        ) : loading ? (
          <EmptyState icon="refresh" title="Loading suppliers…" />
        ) : loadError ? (
          <div className={s.cardBody}>
            <Callout tone="bad" icon="alert" title="The supplier directory is not available">
              {loadError}{' '}
              <button type="button" className={s.ordClear} onClick={load}>
                Try again
              </button>
            </Callout>
          </div>
        ) : findRows.length ? (
          <Paged rows={findRows} size={10} noun="supplier">
            {(page) => (
              <div className={s.ordList}>
                <div className={cx(s.ordRow, s.ordRowStatic, s.supRow, s.ordHead)} aria-hidden="true">
                  <span />
                  <span>Supplier</span>
                  <span className={s.ordItems}>Contact</span>
                  <span className={s.ordHeadRight}>Products</span>
                  <span className={s.ordHeadRight}>From</span>
                  <span className={s.ordHeadRight}>Actions</span>
                </div>
                {page.map((d) => (
                  <div key={d.id} className={cx(s.ordRow, s.ordRowStatic, s.supRow)}>
                    <span className={s.ordAvatarWrap}>
                      <Avatar name={d.companyName} className={s.ordAvatar} />
                    </span>
                    <button type="button" className={s.ordMain} onClick={() => openSupplier(d.id)}>
                      <span className={s.ordFacility}>{d.companyName}</span>
                      {d.industry || d.location ? <span className={s.ordMeta}>{[d.industry, d.location].filter(Boolean).join(' · ')}</span> : null}
                    </button>
                    <span className={s.ordItems}>
                      <span className={s.supContact}>
                        <span>{d.contactPerson || <span className={s.prdDim}>No contact named</span>}</span>
                        <span className={s.prdDim}>{d.contactPhone || d.contactEmail}</span>
                      </span>
                    </span>
                    <span className={cx(s.ordTags, s.num)}>{(d.catalogSize ?? 0).toLocaleString()}</span>
                    <span className={cx(s.ordWhen, s.num)}>{d.lowestPrice ? compactMoney(d.lowestPrice, currency) : <span className={s.prdDim}>No prices yet</span>}</span>
                    <RowActions>
                      <ActionButton icon="eye" label={`View ${d.companyName}`} iconOnly onClick={() => openSupplier(d.id)} />
                      <button type="button" className={s.btnSm} onClick={() => setConnecting(d)} disabled={!portalUsesLive}>
                        <Icon name="plus" size={15} /> Connect
                      </button>
                    </RowActions>
                  </div>
                ))}
              </div>
            )}
          </Paged>
        ) : (
          <EmptyState icon="search" title={needles.length ? 'No suppliers match your search' : 'You are connected to every listed supplier'} body={needles.length ? 'Try another name or location.' : 'New suppliers in your sector appear here when they join.'} />
        )}
      </section>

      {connecting ? (
        <ConnectModal
          supplier={connecting}
          onClose={() => setConnecting(null)}
          onConnected={async () => {
            await refreshPortalState();
            await load();
            setConnecting(null);
            setTab('yours');
          }}
        />
      ) : null}
      {view ? <SupplierDetail supplier={view} onBack={() => openSupplier(null)} onConnect={openOther ? () => setConnecting(openOther) : undefined} /> : null}
    </div>
  );
}

interface SupplierView {
  key: string;
  companyId: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  location: string;
  industry: string;
  catalogSize?: number;
  linked: boolean;
  purchases: Purchase[];
  orders: number;
  open: number;
  paid: number;
  owed: number;
}

function SupplierDetail({ supplier: v, onBack, onConnect }: { supplier: SupplierView; onBack: () => void; onConnect?: () => void }) {
  const { currency, portalUsesLive } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const recent = [...v.purchases].sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
  const last = recent[0]?.updatedAt;
  const { openPurchase, purchaseWindow } = usePurchaseWindow();

  return (
    <DetailPage backLabel="Suppliers" onBack={onBack} scrollKey={v.companyId}>
      <DetailHeader
        name={v.name}
        title={v.name}
        meta={[v.industry, v.location]}
        pills={v.linked ? undefined : <Pill tone="neutral">Not connected</Pill>}
        actions={
          <>
            {v.email ? (
              <a className={s.btn} href={`mailto:${v.email}`}>
                <Icon name="mail" size={16} /> Email
              </a>
            ) : null}
            {v.linked ? (
              v.orders ? (
                <button type="button" className={s.btnPrimary} onClick={() => navigate(`${BASE}/purchases?stage=all&supplier=${encodeURIComponent(v.name)}`)}>
                  <Icon name="truck" size={16} /> All purchases
                </button>
              ) : null
            ) : onConnect ? (
              <button type="button" className={s.btnPrimary} onClick={onConnect} disabled={!portalUsesLive}>
                <Icon name="plus" size={16} /> Connect supplier
              </button>
            ) : null}
          </>
        }
      />

      {v.linked ? (
        <section className={s.figRow} aria-label={`${v.name} summary`}>
          <Figure dark label="Purchases" value={v.orders} sub={last ? `Latest ${relativeTime(last)}` : 'None yet'} />
          <Figure label="In progress" value={v.open} sub="Quoting, invoicing or payment" />
          <Figure label="Paid" value={compactMoney(v.paid, currency)} sub={money(v.paid, currency)} />
          <Figure label="Still owed" value={compactMoney(v.owed, currency)} sub={v.owed ? 'On approved invoices' : 'Nothing owed'} />
        </section>
      ) : null}

      <div className={s.mainGrid}>
        <div className={s.stack}>
          {v.linked ? (
            <Panel title="Purchases" meta={plural(v.orders, 'purchase')} empty={recent.length ? undefined : 'No purchases yet'}>
              {recent.length ? (
                <Paged rows={recent} size={8} noun="purchase">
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
          ) : null}
          <CatalogueCard supplierId={v.companyId} />
        </div>
        <div className={s.stack}>
          <Panel title="Contact">
            <DetailList
              rows={[
                { label: 'Contact person', value: v.contact || '—' },
                { label: 'Email', value: v.email ? <a href={`mailto:${v.email}`}>{v.email}</a> : '—' },
                { label: 'Phone', value: v.phone ? <a href={`tel:${v.phone}`}>{v.phone}</a> : '—' },
                { label: 'Location', value: v.location || '—' },
                ...(v.industry ? [{ label: 'Sector', value: v.industry }] : []),
              ]}
            />
          </Panel>
          {!v.linked ? (
            <Callout tone="info" icon="info" title="What connecting does">
              You can then send them purchase requests to quote. They see the requests you approve for them, not the rest of your workspace.
            </Callout>
          ) : null}
        </div>
      </div>
      {purchaseWindow}
    </DetailPage>
  );
}

function CatalogueCard({ supplierId }: { supplierId: string }) {
  const { currency } = useSupervisorWorkspace();
  const [items, setItems] = useState<DirectorySupplier['catalog'] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setItems(null);
    setError('');
    apiFetch<{ supplier?: DirectorySupplier }>(`/supplier-directory/${encodeURIComponent(supplierId)}`)
      .then((res) => live && setItems(res.supplier?.catalog || []))
      .catch((err) => live && setError(errorText(err, 'Could not load the catalogue.')));
    return () => {
      live = false;
    };
  }, [supplierId]);

  return (
    <Panel title="Catalogue" meta={items ? plural(items.length, 'product') : undefined} empty={!error && items && !items.length ? 'No products listed yet' : undefined}>
      {error ? (
        <div className={s.cardBody}>
          <Callout tone="bad" icon="alert" title="Catalogue not available">
            {error}
          </Callout>
        </div>
      ) : !items ? (
        <div className={s.cardBody}>
          <p className={s.muted}>Loading…</p>
        </div>
      ) : items.length ? (
        <Paged rows={items} size={10} noun="product">
          {(page) => (
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className={s.alignRight}>Unit price</th>
                    <th className={s.alignRight}>Available</th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((it, i) => (
                    <tr key={it.id || it._id || `${it.name}-${i}`}>
                      <td className={s.cellTitle}>
                        {it.name}
                        {it.category ? <div className={s.cellSub}>{it.category}</div> : null}
                      </td>
                      <td className={cx(s.alignRight, s.num)}>{Number(it.price) > 0 ? money(Number(it.price), currency) : <span className={s.prdDim}>On request</span>}</td>
                      <td className={cx(s.alignRight, s.num)}>
                        {it.quantity != null ? (
                          Number(it.quantity) > 0 ? (
                            `${Number(it.quantity).toLocaleString()} ${it.unit || ''}`
                          ) : (
                            <Pill tone="bad">Out of stock</Pill>
                          )
                        ) : (
                          <span className={s.prdDim}>Not listed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      ) : null}
    </Panel>
  );
}

function ConnectModal({ supplier, onClose, onConnected }: { supplier: DirectorySupplier; onClose: () => void; onConnected: () => Promise<void> }) {
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    try {
      await apiFetch(`/supplier-directory/${encodeURIComponent(supplier.id)}/connect`, { method: 'POST' });
      await onConnected();
      showFlash(`${supplier.companyName} is now one of your suppliers.`, 'ok');
    } catch (err) {
      showFlash(errorText(err, 'Could not connect this supplier.'), 'error');
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Connect ${supplier.companyName}?`}
      width={480}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={connect} disabled={busy}>
            {busy ? 'Connecting…' : 'Connect supplier'}
          </button>
        </>
      }
    >
      <p className={s.muted}>You can then send them purchase requests to quote. They see the requests you approve for them, not the rest of your workspace.</p>
    </Modal>
  );
}
