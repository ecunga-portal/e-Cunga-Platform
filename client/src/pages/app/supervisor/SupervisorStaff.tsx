import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { countTeamSeats, planSeatLimit } from '../../../utils/teamSeats.ts';
import type { PortalUser } from '../../../types/portal.ts';
import { ActionButton, Avatar, EmptyState, FilterSelect, Icon, PageHeader, Pagination, Pill, RowActions, Tabs, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { PurchaseRow } from './PurchaseRow.tsx';
import { DetailHeader, DetailList, DetailPage, Figure, Panel } from './detailParts.tsx';
import { AddStaffModal, EditStaffModal, RemoveStaffModal, canManage, downloadClerkSummary, useToggleActive } from './staffForms.tsx';
import { ROLE_META, activityLabel, dateTime, departmentKey, needsDepartment, plural, relativeTime, shortDate, ts } from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

type RoleTab = 'all' | 'clerk' | 'accountant' | 'supervisor';
type Status = 'all' | 'active' | 'inactive';

const ROLE_TABS: RoleTab[] = ['all', 'clerk', 'accountant', 'supervisor'];
const NO_DEPARTMENT = '__none__';

function isRoleTab(v: string | null): v is RoleTab {
  return !!v && (ROLE_TABS as string[]).includes(v);
}

const monthStart = () => {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export default function SupervisorStaff() {
  const { staff, state, uid, purchases, departments } = useSupervisorWorkspace();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('all');
  const [adding, setAdding] = useState(false);

  const raw = params.get('role');
  const role: RoleTab = isRoleTab(raw) ? raw : 'all';
  const dept = params.get('department') || 'all';
  const memberId = params.get('member');

  useEffect(() => {
    if (params.get('add') !== '1') return;
    setAdding(true);
    const p = new URLSearchParams(params);
    p.delete('add');
    setParams(p, { replace: true });
  }, [params, setParams]);

  function patchParams(changes: Record<string, string | null>) {
    const p = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v === null ? p.delete(k) : p.set(k, v)));
    setParams(p, { replace: !('member' in changes) });
  }

  const seatLimit = planSeatLimit(state.company?.plan);
  const seatsUsed = countTeamSeats(state.users || [], state.company?.id);
  const seatsFull = seatLimit !== null && seatsUsed >= seatLimit;

  /** Purchase requests each clerk sent this month, so you can see who is active. */
  const monthRequests = useMemo(() => {
    const start = monthStart();
    const out: Record<string, number> = {};
    for (const p of purchases) if (ts(p.requestedAt) >= start) out[p.clerkId] = (out[p.clerkId] || 0) + 1;
    return out;
  }, [purchases]);

  const counts = useMemo(
    () => Object.fromEntries(ROLE_TABS.map((r) => [r, staff.filter((u) => r === 'all' || u.role === r).length])) as Record<RoleTab, number>,
    [staff]
  );

  const knownKeys = useMemo(() => new Set(departments.map((d) => departmentKey(d.name))), [departments]);
  const rows = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return staff
      .filter((u) => role === 'all' || u.role === role)
      .filter((u) => status === 'all' || (status === 'active' ? u.isActive : !u.isActive))
      .filter((u) => {
        if (dept === 'all') return true;
        const key = departmentKey(u.department);
        return dept === NO_DEPARTMENT ? needsDepartment(u) && (!key || !knownKeys.has(key)) : key === departmentKey(dept);
      })
      .filter((u) => {
        if (!needles.length) return true;
        const hay = [u.fullName, u.email, u.jobTitle, u.team, u.department, u.location, u.phone].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      })
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || String(a.fullName).localeCompare(String(b.fullName)));
  }, [staff, role, status, dept, knownKeys, query, shellQuery]);

  const paged = usePaged(rows, 12, [role, status, dept, query, shellQuery]);
  const unassigned = staff.filter((u) => needsDepartment(u) && !knownKeys.has(departmentKey(u.department))).length;

  const member = memberId ? staff.find((u) => u.id === memberId) : null;
  if (member) {
    return <StaffDetail person={member} onBack={() => patchParams({ member: null })} />;
  }

  return (
    <div className={s.page}>
      <PageHeader
        title="Staff"
        subtitle={seatLimit === null ? `${plural(seatsUsed, 'person', 'people')} in your workspace` : `${seatsUsed} of ${seatLimit} seats used on your plan`}
        actions={
          <button type="button" className={s.btnPrimary} onClick={() => setAdding(true)} disabled={seatsFull} title={seatsFull ? 'All seats on your plan are in use' : undefined}>
            <Icon name="plus" size={17} /> Add staff member
          </button>
        }
      />

      <Tabs
        label="Role"
        value={role}
        onChange={(r) => patchParams({ role: r === 'all' ? null : r })}
        items={ROLE_TABS.map((r) => ({ key: r, label: r === 'all' ? 'Everyone' : ROLE_META[r].plural, count: counts[r] }))}
      />

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Search name, email, job or location" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search staff" />
          </div>
          <FilterSelect
            label="Department"
            value={dept}
            onChange={(v) => patchParams({ department: v === 'all' ? null : v })}
            options={[
              { value: 'all', label: 'All' },
              ...departments.map((d) => ({ value: d.name, label: d.name })),
              ...(unassigned ? [{ value: NO_DEPARTMENT, label: 'No department', hint: unassigned }] : []),
            ]}
          />
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'Everyone' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Deactivated' },
            ]}
          />
          <span className={s.ordCount}>{plural(rows.length, 'person', 'people')}</span>
        </div>

        {rows.length ? (
          <>
            <div className={s.ordList}>
              <div className={cx(s.ordRow, s.ordRowStatic, s.teamRow, s.ordHead)} aria-hidden="true">
                <span />
                <span>Name</span>
                <span className={s.ordItems}>Department and job</span>
                <span className={s.ordHeadRight}>Role</span>
                <span className={s.ordHeadRight}>This month</span>
                <span className={s.ordHeadRight}>Actions</span>
              </div>
              {paged.items.map((u) => (
                <StaffRow key={u.id} person={u} isSelf={u.id === uid} requests={monthRequests[u.id] || 0} onOpen={() => patchParams({ member: u.id })} />
              ))}
            </div>
            <Pagination {...paged} noun="person" />
          </>
        ) : (
          <EmptyState
            icon="user"
            title={staff.length ? 'Nobody matches' : 'Add your first staff member'}
            body={staff.length ? 'Try another search or filter' : 'Clerks request stock; accountants pay suppliers'}
          />
        )}
      </section>

      {adding ? <AddStaffModal onClose={() => setAdding(false)} department={dept !== 'all' && dept !== NO_DEPARTMENT ? dept : ''} /> : null}
    </div>
  );
}

function StaffRow({ person: u, isSelf, requests, onOpen }: { person: PortalUser; isSelf: boolean; requests: number; onOpen: () => void }) {
  const meta = ROLE_META[u.role] || ROLE_META.clerk;
  const job = [u.department, u.jobTitle || u.team].filter(Boolean).join(' · ');
  return (
    <div className={cx(s.ordRow, s.ordRowStatic, s.teamRow, !u.isActive && s.teamRowOff)}>
      <span className={s.ordAvatarWrap}>
        <Avatar name={u.fullName || u.email} className={s.ordAvatar} />
      </span>
      <button type="button" className={s.ordMain} onClick={onOpen}>
        <span className={s.ordFacility}>
          {u.fullName || u.email}
          {isSelf ? <span className={s.prdDim}> (you)</span> : null}
        </span>
        <span className={s.ordMeta}>{u.email}</span>
      </button>
      <span className={s.ordItems} title={job}>
        {job || <span className={s.prdDim}>{needsDepartment(u) ? 'No department yet' : 'Whole workspace'}</span>}
      </span>
      <span className={s.ordTags}>
        {u.isActive ? <span className={s.roleText}>{meta.label}</span> : <Pill tone="bad">Deactivated</Pill>}
      </span>
      <span className={s.ordWhen}>{u.role === 'clerk' ? plural(requests, 'request') : null}</span>
      <RowActions>
        <ActionButton icon="eye" label="View" onClick={onOpen} />
      </RowActions>
    </div>
  );
}

/* ── One staff member ─────────────────────────────────────────────────────── */

function StaffDetail({ person: u, onBack }: { person: PortalUser; onBack: () => void }) {
  const { state, uid, purchases, departments } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const { toggle, busyId } = useToggleActive();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);

  const meta = ROLE_META[u.role] || ROLE_META.clerk;
  const isSelf = u.id === uid;
  const manageable = canManage(u, uid);
  const isClerk = u.role === 'clerk';
  const department = departments.find((d) => departmentKey(d.name) === departmentKey(u.department));
  const start = monthStart();

  const requests = useMemo(() => purchases.filter((p) => p.clerkId === u.id).sort((a, b) => ts(b.requestedAt) - ts(a.requestedAt)), [purchases, u.id]);
  const decided = requests.filter((p) => p.stage !== 'review' && p.stage !== 'cancelled');
  const approved = decided.filter((p) => p.stage !== 'rejected');
  const stockHeld = (state.stockItems || []).filter((i) => i.ownerId === u.id);
  const usageThisMonth = (state.consumptions || []).filter((c) => c.clerkId === u.id && ts(c.createdAt) >= start);
  const activity = useMemo(() => (state.activity || []).filter((a) => a.actorId === u.id).sort((a, b) => ts(b.createdAt) - ts(a.createdAt)), [state.activity, u.id]);
  const lastActive = activity[0]?.createdAt;
  const openRequest = (id: string) => navigate(`${BASE}/purchases?stage=all&request=${encodeURIComponent(id)}`);

  return (
    <DetailPage backLabel="Staff" onBack={onBack} scrollKey={u.id}>
      <DetailHeader
        name={u.fullName || u.email}
        title={
          <>
            {u.fullName || u.email}
            {isSelf ? <span className={s.prdDim}> (you)</span> : null}
          </>
        }
        meta={[meta.label, u.jobTitle || u.team, u.department, u.location]}
        pills={u.isActive ? undefined : <Pill tone="bad">Deactivated</Pill>}
        actions={
          <>
            {isClerk ? (
              <button type="button" className={s.btn} onClick={() => downloadClerkSummary(u, state)}>
                <Icon name="download" size={16} /> Monthly summary
              </button>
            ) : null}
            {manageable ? (
              <button type="button" className={s.btnPrimary} onClick={() => setEditing(true)}>
                <Icon name="edit" size={16} /> Edit details
              </button>
            ) : null}
          </>
        }
      />

      <section className={s.figRow} aria-label="Summary">
        {isClerk ? (
          <>
            <Figure dark label="Purchase requests" value={requests.length} sub={`${requests.filter((p) => ts(p.requestedAt) >= start).length} this month`} />
            <Figure label="Approved" value={decided.length ? `${Math.round((approved.length / decided.length) * 100)}%` : <span className={s.figNone}>None yet</span>} sub={decided.length ? `${approved.length} of ${decided.length} decided` : 'Nothing decided yet'} />
            <Figure label="Stock they hold" value={stockHeld.length} sub={plural(stockHeld.reduce((a, i) => a + (Number(i.quantity) || 0), 0), 'unit')} />
            <Figure label="Usage this month" value={usageThisMonth.length} sub={usageThisMonth.length ? 'Records since the 1st' : 'Nothing recorded yet'} />
          </>
        ) : (
          <>
            <Figure dark label="Actions recorded" value={activity.length} sub="In recent activity" />
            <Figure label="Last active" value={lastActive ? relativeTime(lastActive) : <span className={s.figNone}>Never</span>} sub={lastActive ? dateTime(lastActive) : 'No activity yet'} />
            <Figure
              label="Department"
              value={u.department || <span className={s.figNone}>{needsDepartment(u) ? 'Not set' : 'All'}</span>}
              sub={!u.department && !needsDepartment(u) ? 'Oversees every department' : department?.location || u.location || 'No location'}
            />
            <Figure label="Joined" value={u.createdAt ? shortDate(u.createdAt) : <span className={s.figNone}>Not recorded</span>} sub={u.createdAt ? relativeTime(u.createdAt) : ''} />
          </>
        )}
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          {isClerk ? (
            <Panel title="Purchase requests" meta={plural(requests.length, 'request')} empty={requests.length ? undefined : 'No purchase requests yet'}>
              {requests.length ? (
                <div className={s.ordList}>
                  {requests.slice(0, 8).map((p) => (
                    <PurchaseRow key={p.id} purchase={p} who="clerk" compact onOpen={() => openRequest(p.id)} />
                  ))}
                </div>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="Recent activity" meta={plural(activity.length, 'entry', 'entries')} empty={activity.length ? undefined : 'No activity recorded yet'}>
            {activity.length ? (
              <ul className={s.actList}>
                {activity.slice(0, 10).map((a) => (
                  <li key={a.id} className={s.actRow}>
                    <span className={s.actWhat}>{activityLabel(a.action)}</span>
                    <span className={s.actWhen} title={dateTime(a.createdAt)}>
                      {relativeTime(a.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>
        </div>

        <div className={s.stack}>
          <Panel title="Details">
            <DetailList
              rows={[
                { label: 'Email', value: <a href={`mailto:${u.email}`}>{u.email}</a> },
                { label: 'Phone', value: u.phone ? <a href={`tel:${u.phone}`}>{u.phone}</a> : '—' },
                { label: 'Role', value: meta.label },
                { label: 'Job title', value: u.jobTitle || u.team || '—' },
                {
                  label: 'Department',
                  value: department ? (
                    <Link to={`${BASE}/departments?department=${encodeURIComponent(department.id)}`}>{department.name}</Link>
                  ) : (
                    u.department || (needsDepartment(u) ? null : 'Whole workspace')
                  ),
                },
                { label: 'Location', value: u.location || '—' },
                { label: 'Joined', value: u.createdAt ? shortDate(u.createdAt) : '—' },
              ]}
            />
          </Panel>

          {manageable ? (
            <Panel title="Access">
              <div className={s.cardBody}>
                <p className={s.muted}>
                  {u.isActive ? 'Deactivate to stop them signing in. Their records stay as they are.' : 'They cannot sign in. Reactivate to give them access again.'}
                </p>
                <div className={s.btnRow}>
                  <button type="button" className={s.btn} onClick={() => toggle(u)} disabled={busyId === u.id}>
                    <Icon name={u.isActive ? 'ban' : 'refresh'} size={16} /> {u.isActive ? 'Deactivate' : 'Reactivate'}
                  </button>
                  <button type="button" className={s.btnDanger} onClick={() => setRemoving(true)}>
                    <Icon name="trash" size={16} /> Remove
                  </button>
                </div>
              </div>
            </Panel>
          ) : null}
        </div>
      </div>

      {editing ? <EditStaffModal person={u} onClose={() => setEditing(false)} /> : null}
      {removing ? <RemoveStaffModal person={u} onClose={() => setRemoving(false)} onRemoved={onBack} /> : null}
    </DetailPage>
  );
}
