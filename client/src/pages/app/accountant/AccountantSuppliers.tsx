/* What the company owes each supplier, and each supplier's statement. */
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { buildExcelHeader, downloadAoAAsXlsx, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import type { PortalUser } from '../../../types/portal.ts';
import { ActionButton, Avatar, EmptyState, Icon, PageHeader, Pagination, RowActions, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { DetailHeader, DetailPage, Figure, Panel } from '../supervisor/detailParts.tsx';
import { STAGE_META, compactMoney, dueText, methodLabel, money, plural, relativeTime, shortDate, type SupplierLedger } from './accountantModel.ts';
import { BillTable } from './BillTable.tsx';
import { useBillWindow } from './useBillWindow.tsx';
import { useAccountantWorkspace } from './useAccountantWorkspace.ts';
import a from './accountant.module.css';

export default function AccountantSuppliers() {
  const { ledgers, currency, state } = useAccountantWorkspace();
  const { openBill, billWindow } = useBillWindow();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const openKey = params.get('supplier') || '';

  const contacts = useMemo(() => {
    const m = new Map<string, PortalUser>();
    (state.users || []).filter((u) => u.role === 'supplier').forEach((u) => m.set(String(u.id), u));
    return m;
  }, [state.users]);

  const visible = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    if (!needles.length) return ledgers;
    return ledgers.filter((l) => {
      const c = contacts.get(l.supplierId);
      const hay = [l.name, c?.fullName, c?.email, c?.phone].join(' ').toLowerCase();
      return needles.every((n) => hay.includes(n));
    });
  }, [ledgers, contacts, query, shellQuery]);
  const paged = usePaged(visible, 12, [query, shellQuery]);
  const owedTotal = ledgers.reduce((sum, l) => sum + l.owed, 0);
  const selected = ledgers.find((l) => l.key === openKey);

  function openSupplier(key: string) {
    const p = new URLSearchParams(params);
    p.set('supplier', key);
    setParams(p);
  }

  function closeSupplier() {
    if (location.key !== 'default') {
      navigate(-1);
      return;
    }
    const p = new URLSearchParams(params);
    p.delete('supplier');
    setParams(p, { replace: true });
  }

  return (
    <div className={s.page}>
      <PageHeader title="Suppliers" subtitle={owedTotal ? `${compactMoney(owedTotal, currency)} owed in total` : 'Every supplier you have bills from'} />

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Search supplier, contact or email" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search suppliers" />
          </div>
          <span className={s.ordCount}>{plural(visible.length, 'supplier')}</span>
        </div>

        {visible.length ? (
          <>
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th className={s.alignRight}>Bills</th>
                    <th className={s.alignRight}>Billed</th>
                    <th className={s.alignRight}>Paid</th>
                    <th className={s.alignRight}>Still owed</th>
                    <th>Last activity</th>
                    <th className={s.actionsHead}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map((l) => {
                    const c = contacts.get(l.supplierId);
                    return (
                      <tr key={l.key}>
                        <td>
                          <button type="button" className={a.supCell} onClick={() => openSupplier(l.key)}>
                            <Avatar name={l.name} />
                            <span className={a.supText}>
                              <span className={a.supName}>{l.name}</span>
                              <span className={a.cellLine}>{c?.email || c?.phone || (l.supplierId ? 'No contact on file' : 'Outside supplier')}</span>
                            </span>
                          </button>
                        </td>
                        <td className={cx(s.alignRight, s.num)}>
                          {l.bills.length}
                          {l.toApprove ? <span className={a.cellLine}>{l.toApprove} to approve</span> : null}
                        </td>
                        <td className={cx(s.alignRight, s.num)}>{money(l.billed, currency)}</td>
                        <td className={cx(s.alignRight, s.num)}>{money(l.paid, currency)}</td>
                        <td className={cx(s.alignRight, s.num)}>
                          <span className={l.owed ? s.cellTitle : s.muted}>{money(l.owed, currency)}</span>
                          {l.late ? <span className={cx(a.cellLine, a.late)}>{plural(l.late, 'bill')} late</span> : null}
                        </td>
                        <td className={cx(s.muted, a.nowrap)}>{relativeTime(l.lastAt)}</td>
                        <td className={s.actionsCell}>
                          <RowActions>
                            <ActionButton icon="eye" label="View" onClick={() => openSupplier(l.key)} />
                          </RowActions>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination {...paged} noun="supplier" />
          </>
        ) : (
          <EmptyState
            icon={query.trim() ? 'search' : 'truck'}
            title={query.trim() ? 'No suppliers match your search' : 'No suppliers yet'}
            body={query.trim() ? 'Try another name or email.' : 'Suppliers show here once one of their quotations reaches you.'}
          />
        )}
      </section>

      {selected ? <SupplierStatement key={selected.key} ledger={selected} contact={contacts.get(selected.supplierId)} onOpenBill={openBill} onBack={closeSupplier} /> : null}
      {billWindow}
    </div>
  );
}

function SupplierStatement({
  ledger: l,
  contact,
  onOpenBill,
  onBack,
}: {
  ledger: SupplierLedger;
  contact?: PortalUser;
  onOpenBill: (id: string) => void;
  onBack: () => void;
}) {
  const { currency, companyName } = useAccountantWorkspace();
  const bills = [...l.bills].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const paged = usePaged(bills, 8, l.key);

  function downloadStatement() {
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: `Statement · ${l.name}`, companyName, period: `As of ${shortDate(new Date().toISOString())}` }),
      ['Billed', l.billed],
      ['Paid', l.paid],
      ['Still owed', l.owed],
      [],
      ['Bill', 'Request', 'For', 'Status', 'Received', 'Bill total', 'Paid', 'Still to pay', 'Pay by', 'Paid on', 'Paid by'],
      ...bills.map((b) => [
        b.ref,
        b.reqRef,
        b.title,
        STAGE_META[b.stage].label,
        shortDate(b.issuedAt),
        b.amount,
        b.amountPaid,
        b.balance,
        b.dueAt ? `${shortDate(b.dueAt)} (${dueText(b)})` : '',
        b.stage === 'paid' && b.paidAt ? shortDate(b.paidAt) : '',
        methodLabel(b.method),
      ]),
    ];
    downloadAoAAsXlsx(`statement-${l.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}`, aoa, 'Statement');
  }

  return (
    <DetailPage backLabel={`Supplier ${l.name}`} onBack={onBack} scrollKey={l.key}>
      <DetailHeader
        name={l.name}
        title={l.name}
        meta={[contact?.fullName && contact.fullName !== l.name ? contact.fullName : '', contact?.email, contact?.phone].filter(Boolean) as string[]}
        actions={
          <>
            {contact?.email ? (
              <a className={s.btn} href={`mailto:${contact.email}`}>
                <Icon name="mail" size={16} /> Email
              </a>
            ) : null}
            <button type="button" className={s.btn} onClick={downloadStatement}>
              <Icon name="download" size={16} /> Download statement
            </button>
          </>
        }
      />

      <div className={s.figRow}>
        <Figure label="Still owed" value={compactMoney(l.owed, currency)} sub={l.late ? `${l.late} late` : 'Nothing late'} dark />
        <Figure label="Paid" value={compactMoney(l.paid, currency)} sub={l.billed ? `${Math.round((l.paid / l.billed) * 100)}% of what was billed` : undefined} />
        <Figure label="Billed" value={compactMoney(l.billed, currency)} sub={plural(l.bills.length - l.toApprove, 'approved bill')} />
        <Figure label="To approve" value={l.toApprove} sub={l.toApprove ? 'Quotations waiting for you' : 'Nothing waiting'} />
      </div>

      <Panel title="Bills" meta={plural(bills.length, 'bill')}>
        <BillTable bills={paged.items} view="all" onOpen={(b) => onOpenBill(b.id)} hideSupplier />
        <Pagination {...paged} noun="bill" />
      </Panel>
    </DetailPage>
  );
}
