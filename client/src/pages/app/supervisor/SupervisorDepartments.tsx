import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../../../api/client.ts';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import type { Department, PortalUser } from '../../../types/portal.ts';
import { Paged, Avatar, Callout, EmptyState, Field, Icon, Modal, PageHeader, Pill, Select, cx, styles as s } from '../workspace/ui.tsx';
import { PurchaseRow } from './PurchaseRow.tsx';
import { DetailHeader, DetailList, DetailPage, Figure, Panel } from './detailParts.tsx';
import { AddStaffModal } from './staffForms.tsx';
import {
  OPEN_STAGES,
  ROLE_META,
  STOCK_LEVEL_META,
  compactMoney,
  departmentKey,
  needsDepartment,
  plural,
  quantityLabel,
  shortDate,
  stockLevel,
  ts,
} from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';
import { usePurchaseWindow } from './usePurchaseWindow.tsx';

function errorText(err: unknown, fallback: string): string {
  return (err instanceof ApiError && err.body?.error) || (err instanceof Error && err.message) || fallback;
}

const monthStart = () => {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Everything the workspace knows about one department, matched on its name. */
function useDepartmentData() {
  const { staff, purchases, stock, state } = useSupervisorWorkspace();
  return useMemo(() => {
    const start = monthStart();
    return (d: Department) => {
      const key = departmentKey(d.name);
      const members = staff.filter((u) => departmentKey(u.department) === key);
      const requests = purchases.filter((p) => departmentKey(p.department) === key);
      const items = stock.filter((i) => departmentKey(i.department) === key);
      const usage = (state.consumptions || []).filter((c) => departmentKey(c.department) === key);
      const spentThisMonth = requests
        .filter((p) => p.invoice && !['review', 'rejected', 'cancelled'].includes(p.stage) && ts(p.requestedAt) >= start)
        .reduce((a, p) => a + p.amount, 0);
      return {
        members,
        active: members.filter((u) => u.isActive),
        requests,
        open: requests.filter((p) => OPEN_STAGES.includes(p.stage)),
        items,
        low: items.filter((i) => stockLevel(i) !== 'ok'),
        usageThisMonth: usage.filter((c) => ts(c.createdAt) >= start),
        spentThisMonth,
        head: d.headUserId ? staff.find((u) => u.id === d.headUserId) || null : null,
      };
    };
  }, [staff, purchases, stock, state.consumptions]);
}

export default function SupervisorDepartments() {
  const { departments, staff, currency } = useSupervisorWorkspace();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const dataOf = useDepartmentData();

  useEffect(() => {
    if (params.get('new') !== '1') return;
    setCreating(true);
    const p = new URLSearchParams(params);
    p.delete('new');
    setParams(p, { replace: true });
  }, [params, setParams]);

  const openId = params.get('department');
  const open = openId ? departments.find((d) => d.id === openId) : null;
  function setOpen(id: string | null) {
    const p = new URLSearchParams(params);
    if (id) p.set('department', id);
    else p.delete('department');
    setParams(p);
  }

  const known = new Set(departments.map((d) => departmentKey(d.name)));
  const unassigned = staff.filter((u) => needsDepartment(u) && !known.has(departmentKey(u.department)));
  const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
  const rows = departments.filter((d) => !needles.length || needles.every((n) => [d.name, d.description, d.location].join(' ').toLowerCase().includes(n)));

  return (
    <div className={s.page}>
      <PageHeader
        title="Departments"
        subtitle={departments.length ? `${plural(departments.length, 'department')} · ${plural(staff.length, 'person', 'people')}` : 'Group your staff, stock and requests by department'}
        actions={
          <button type="button" className={s.btnPrimary} onClick={() => setCreating(true)}>
            <Icon name="plus" size={17} /> New department
          </button>
        }
      />

      {unassigned.length ? (
        <Callout tone="warn" icon="user" title={`${plural(unassigned.length, 'person', 'people')} without a department`}>
          {unassigned.slice(0, 3).map((u) => u.fullName).join(', ')}
          {unassigned.length > 3 ? ` and ${unassigned.length - 3} more` : ''}.{' '}
          <Link className={s.ordClear} to={`${BASE}/staff?department=__none__`}>
            Assign them
          </Link>
        </Callout>
      ) : null}

      {departments.length > 6 ? (
        <div className={cx(s.ordSearch, s.deptSearch)} role="search">
          <Icon name="search" size={17} />
          <input type="search" placeholder="Search departments" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search departments" />
        </div>
      ) : null}

      {rows.length ? (
        <Paged rows={rows} size={12} noun="department">
          {(page) => (
            <div className={s.deptGrid}>
              {page.map((d) => {
                const x = dataOf(d);
                return (
                  <button key={d.id} type="button" className={s.deptCard} onClick={() => setOpen(d.id)}>
                    <span className={s.deptCardHead}>
                      <span className={s.deptName}>{d.name}</span>
                      <Icon name="chevronRight" size={18} />
                    </span>
                    {d.description || d.location ? <span className={s.deptDesc}>{d.description || d.location}</span> : null}
                    <span className={s.deptHead}>
                      {x.head ? (
                        <>
                          <Avatar name={x.head.fullName} className={s.deptHeadAvatar} />
                          <span>
                            {x.head.fullName}
                            <span className={s.prdDim}> · Head</span>
                          </span>
                        </>
                      ) : (
                        <span className={s.prdDim}>No head yet</span>
                      )}
                    </span>
                    <span className={s.deptStats}>
                      <span>
                        <strong>{x.members.length}</strong> {x.members.length === 1 ? 'person' : 'people'}
                      </span>
                      <span>
                        <strong>{x.open.length}</strong> open {x.open.length === 1 ? 'request' : 'requests'}
                      </span>
                      <span className={x.low.length ? s.deptWarn : undefined}>
                        <strong>{x.low.length}</strong> low stock
                      </span>
                    </span>
                    <span className={s.deptFoot}>
                      <span className={s.prdDim}>Spent this month</span>
                      <span className={s.num}>{compactMoney(x.spentThisMonth, currency)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Paged>
      ) : (
        <section className={s.ordPanel}>
          <EmptyState
            icon="building"
            title={departments.length ? 'No departments match' : 'No departments yet'}
            body={departments.length ? 'Try another search' : 'Create your first department, then add staff to it'}
            action={
              departments.length ? null : (
                <button type="button" className={s.btnPrimary} onClick={() => setCreating(true)}>
                  <Icon name="plus" size={16} /> New department
                </button>
              )
            }
          />
        </section>
      )}

      {creating ? <DepartmentModal onClose={() => setCreating(false)} onSaved={(d) => setOpen(d.id)} /> : null}
      {open ? <DepartmentDetail department={open} onBack={() => setOpen(null)} /> : null}
    </div>
  );
}

/* ── One department ───────────────────────────────────────────────────────── */

function DepartmentDetail({ department: d, onBack }: { department: Department; onBack: () => void }) {
  const { currency, uid } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const x = useDepartmentData()(d);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [adding, setAdding] = useState(false);

  const recent = [...x.requests].sort((a, b) => ts(b.requestedAt) - ts(a.requestedAt));
  const usageByItem = useMemo(() => {
    const m = new Map<string, { name: string; unit: string; qty: number }>();
    x.usageThisMonth.forEach((c) => {
      const row = m.get(c.itemName) || { name: c.itemName, unit: c.unit, qty: 0 };
      row.qty += Number(c.quantity) || 0;
      m.set(c.itemName, row);
    });
    return [...m.values()].sort((a, b) => b.qty - a.qty);
  }, [x.usageThisMonth]);
  const { openPurchase, purchaseWindow } = usePurchaseWindow();
  const openPerson = (u: PortalUser) => navigate(`${BASE}/staff?member=${encodeURIComponent(u.id)}`);

  return (
    <DetailPage backLabel="Departments" onBack={onBack} scrollKey={d.id}>
      <DetailHeader
        avatar={false}
        name={d.name}
        title={d.name}
        meta={[d.location, x.head ? `Head: ${x.head.fullName}` : null]}
        actions={
          <>
            <button type="button" className={s.btn} onClick={() => setEditing(true)}>
              <Icon name="edit" size={16} /> Edit
            </button>
            <button type="button" className={s.btnPrimary} onClick={() => setAdding(true)}>
              <Icon name="plus" size={16} /> Add staff member
            </button>
          </>
        }
      />

      <section className={s.figRow} aria-label={`${d.name} summary`}>
        <Figure dark label="People" value={x.members.length} sub={x.members.length === x.active.length ? 'All active' : `${x.active.length} active`} />
        <Figure label="Open requests" value={x.open.length} sub={`${plural(x.requests.length, 'request')} in total`} />
        <Figure label="Spent this month" value={compactMoney(x.spentThisMonth, currency)} sub="Quoted value of approved requests" />
        <Figure label="Low or out of stock" value={x.low.length} sub={`of ${plural(x.items.length, 'item')}`} />
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          <Panel title="People" meta={plural(x.members.length, 'person', 'people')} empty={x.members.length ? undefined : 'Nobody in this department yet'}>
            {x.members.length ? (
              <Paged rows={x.members} size={8} noun="member">
                {(page) => (
                  <ul className={s.memberList}>
                    {page.map((u) => (
                      <li key={u.id}>
                        <button type="button" className={cx(s.memberRow, !u.isActive && s.teamRowOff)} onClick={() => openPerson(u)}>
                          <Avatar name={u.fullName || u.email} className={s.ordAvatar} />
                          <span className={s.memberMain}>
                            <span className={s.ordFacility}>
                              {u.fullName || u.email}
                              {u.id === uid ? <span className={s.prdDim}> (you)</span> : null}
                              {d.headUserId === u.id ? <span className={s.prdDim}> · Head</span> : null}
                            </span>
                            <span className={s.ordMeta}>{u.jobTitle || u.team || u.email}</span>
                          </span>
                          <span className={s.roleText}>{(ROLE_META[u.role] || ROLE_META.clerk).label}</span>
                          <Icon name="chevronRight" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Paged>
            ) : null}
          </Panel>

          <Panel title="Purchase requests" meta={plural(x.requests.length, 'request')} empty={recent.length ? undefined : 'No purchase requests yet'}>
            {recent.length ? (
              <Paged rows={recent} size={8} noun="request">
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

          <Panel
            title="Stock to watch"
            meta={plural(x.low.length, 'item')}
            empty={x.low.length ? undefined : x.items.length ? 'Every item is above its minimum' : 'No stock recorded yet'}
          >
            {x.low.length ? (
              <Paged rows={x.low} size={8} noun="item">
                {(page) => (
                  <ul className={s.memberList}>
                    {page.map((i) => {
                      const lv = STOCK_LEVEL_META[stockLevel(i)];
                      return (
                        <li key={i.id}>
                          <button type="button" className={cx(s.memberRow, s.stockWatchRow)} onClick={() => navigate(`${BASE}/inventory?item=${encodeURIComponent(i.id)}`)}>
                            <span className={s.memberMain}>
                              <span className={s.ordFacility}>{i.name}</span>
                              <span className={s.ordMeta}>Minimum {quantityLabel(i.minThreshold, i.unit)}</span>
                            </span>
                            <span className={s.num}>{quantityLabel(i.quantity, i.unit)}</span>
                            <Pill tone={lv.tone}>{lv.label}</Pill>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Paged>
            ) : null}
          </Panel>
        </div>

        <div className={s.stack}>
          <Panel title="Details">
            <DetailList
              rows={[
                { label: 'Head', value: x.head ? <Link to={`${BASE}/staff?member=${encodeURIComponent(x.head.id)}`}>{x.head.fullName}</Link> : '—' },
                { label: 'Location', value: d.location || '—' },
                { label: 'Stock items', value: x.items.length },
                { label: 'Created', value: d.createdAt ? shortDate(d.createdAt) : '—' },
              ]}
            />
            {d.description ? (
              <div className={s.pdDescription}>
                <span className={s.pdDescLabel}>About</span>
                <p>{d.description}</p>
              </div>
            ) : null}
          </Panel>

          <Panel title="Used this month" meta={plural(x.usageThisMonth.length, 'record')} empty={usageByItem.length ? undefined : 'No usage recorded yet'}>
            {usageByItem.length ? (
              <DetailList rows={usageByItem.slice(0, 6).map((r) => ({ label: r.name, value: <span className={s.num}>{quantityLabel(r.qty, r.unit)}</span> }))} />
            ) : null}
          </Panel>

          <Panel title="Delete department">
            <div className={s.cardBody}>
              <p className={s.muted}>
                {x.members.length
                  ? `Move its ${plural(x.members.length, 'person', 'people')} to another department first. Past requests and stock keep the name.`
                  : 'Past requests and stock keep the department name.'}
              </p>
              <div className={s.btnRow}>
                <button type="button" className={s.btnDanger} onClick={() => setDeleting(true)} disabled={x.members.length > 0}>
                  <Icon name="trash" size={16} /> Delete
                </button>
              </div>
            </div>
          </Panel>
        </div>
      </div>

      {editing ? <DepartmentModal department={d} onClose={() => setEditing(false)} /> : null}
      {deleting ? <DeleteDepartmentModal department={d} onClose={() => setDeleting(false)} onDeleted={onBack} /> : null}
      {adding ? <AddStaffModal department={d.name} lockDepartment onClose={() => setAdding(false)} /> : null}
      {purchaseWindow}
    </DetailPage>
  );
}

/* ── Create / edit / delete ───────────────────────────────────────────────── */

function DepartmentModal({ department, onClose, onSaved }: { department?: Department; onClose: () => void; onSaved?: (d: Department) => void }) {
  const { staff, departments, refreshPortalState } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [name, setName] = useState(department?.name || '');
  const [description, setDescription] = useState(department?.description || '');
  const [location, setLocation] = useState(department?.location || '');
  const [headUserId, setHeadUserId] = useState(department?.headUserId || '');
  const [nameError, setNameError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const renaming = !!department && departmentKey(name) !== departmentKey(department.name) && name.trim() !== '';

  async function save() {
    const clean = name.trim().replace(/\s+/g, ' ');
    let error = '';
    if (!clean) error = 'Enter a department name';
    else if (departments.some((x) => x.id !== department?.id && departmentKey(x.name) === departmentKey(clean))) error = 'You already have a department with this name';
    if (error) {
      setNameError(error);
      nameRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const body = JSON.stringify({ name: clean, description: description.trim(), location: location.trim(), headUserId });
      const res = department
        ? await apiFetch<{ department: Department }>(`/departments/${encodeURIComponent(department.id)}`, { method: 'PATCH', body })
        : await apiFetch<{ department: Department }>('/departments', { method: 'POST', body });
      await refreshPortalState({ force: true });
      showFlash(department ? `${clean} saved.` : `${clean} created.`, 'ok');
      onClose();
      if (res?.department) onSaved?.(res.department);
    } catch (err) {
      const msg = errorText(err, 'Could not save the department.');
      if (/name/i.test(msg)) {
        setNameError(msg);
        nameRef.current?.focus();
      } else showFlash(msg, 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={department ? `Edit ${department.name}` : 'New department'}
      width={560}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy}>
            {busy ? 'Saving…' : department ? 'Save changes' : 'Create department'}
          </button>
        </>
      }
    >
      <div className={s.prdForm}>
        <Field label="Name" htmlFor="dept-name">
          <input
            id="dept-name"
            ref={nameRef}
            className={cx(s.input, nameError && s.inputInvalid)}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError('');
            }}
            placeholder="e.g. Pharmacy"
            aria-invalid={!!nameError}
            aria-describedby={nameError ? 'dept-name-error' : undefined}
            disabled={busy}
            autoFocus
          />
          {nameError ? (
            <span id="dept-name-error" className={s.fieldError} role="alert">
              {nameError}
            </span>
          ) : null}
        </Field>
        {renaming ? (
          <Callout tone="info" icon="info" title="Renaming updates everything in it">
            Its people, stock, requests and usage move to the new name, so clerks keep access to their stock.
          </Callout>
        ) : null}
        <Field label="Description" optional htmlFor="dept-description">
          <textarea id="dept-description" className={s.textarea} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this department does" disabled={busy} />
        </Field>
        <div className={s.formGrid}>
          <Field label="Location" optional htmlFor="dept-location" hint="Filled in for new staff of this department">
            <input id="dept-location" className={s.input} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Main campus" disabled={busy} />
          </Field>
          <Field label="Head of department" optional htmlFor="dept-head">
            <Select
              id="dept-head"
              label="Head of department"
              value={headUserId}
              onChange={setHeadUserId}
              options={[{ value: '', label: 'No head' }, ...staff.filter((u) => u.isActive).map((u) => ({ value: u.id, label: u.fullName || u.email, hint: (ROLE_META[u.role] || ROLE_META.clerk).label }))]}
              disabled={busy}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function DeleteDepartmentModal({ department, onClose, onDeleted }: { department: Department; onClose: () => void; onDeleted: () => void }) {
  const { refreshPortalState } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await apiFetch(`/departments/${encodeURIComponent(department.id)}`, { method: 'DELETE' });
      await refreshPortalState({ force: true });
      showFlash(`${department.name} deleted.`, 'ok');
      onClose();
      onDeleted();
    } catch (err) {
      showFlash(errorText(err, 'Could not delete the department.'), 'error');
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete ${department.name}?`}
      width={480}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Keep it
          </button>
          <button type="button" className={s.btnDanger} onClick={remove} disabled={busy}>
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </>
      }
    >
      <p className={s.muted}>New staff can no longer be added to it. Past requests and stock keep the name.</p>
    </Modal>
  );
}
