/* Adding, editing and removing staff. Used by Staff, a staff member's page and a department's page. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { downloadAoAAsXlsx, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import type { PortalUser } from '../../../types/portal.ts';
import type { PortalWorkspaceState } from '../../../context/PortalStateContext.tsx';
import { Callout, Field, Modal, Select, cx, styles as s } from '../workspace/ui.tsx';
import { departmentKey, shortDate, ts } from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

type StaffRoleChoice = 'clerk' | 'accountant';

interface PersonForm {
  fullName: string;
  email: string;
  role: StaffRoleChoice;
  jobTitle: string;
  phone: string;
  location: string;
  department: string;
}

type Errors = Partial<Record<keyof PersonForm, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RoleChoice({ value, onChange, disabled }: { value: StaffRoleChoice; onChange: (v: StaffRoleChoice) => void; disabled?: boolean }) {
  const choices: { value: StaffRoleChoice; title: string; body: string }[] = [
    { value: 'clerk', title: 'Inventory clerk', body: 'Records stock and usage, sends purchase requests' },
    { value: 'accountant', title: 'Accountant', body: 'Checks quotations and pays suppliers' },
  ];
  return (
    <div className={s.choiceGrid} role="radiogroup" aria-label="Role">
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={value === c.value}
          disabled={disabled}
          className={cx(s.choice, s.choiceStack, value === c.value && s.choiceActive)}
          onClick={() => onChange(c.value)}
        >
          <span className={s.strong}>{c.title}</span>
          <span className={s.muted}>{c.body}</span>
        </button>
      ))}
    </div>
  );
}

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <span id={`${id}-error`} className={s.fieldError} role="alert">
      {text}
    </span>
  ) : null;
}

function usePersonForm(initial: PersonForm, withEmail: boolean) {
  const { departments } = useSupervisorWorkspace();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});

  function set<K extends keyof PersonForm>(k: K, v: PersonForm[K]) {
    setForm((f) => {
      const next = { ...f, [k]: v };
      /* Picking a department fills in its usual location when none is typed yet. */
      if (k === 'department' && !f.location.trim()) {
        const d = departments.find((x) => x.name === v);
        if (d?.location) next.location = d.location;
      }
      return next;
    });
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  }

  function validate() {
    const next: Errors = {};
    if (!form.fullName.trim()) next.fullName = 'Enter their full name';
    if (withEmail && !EMAIL.test(form.email.trim())) next.email = 'Enter a valid work email';
    if (!form.department) next.department = 'Choose their department';
    if (!form.jobTitle.trim()) next.jobTitle = 'Enter their job title';
    if (!form.phone.trim()) next.phone = 'Enter a phone number';
    if (!form.location.trim()) next.location = 'Enter where they work';
    setErrors(next);
    const first = (['fullName', 'email', 'department', 'jobTitle', 'phone', 'location'] as const).find((k) => next[k]);
    if (first) document.getElementById(`person-${first}`)?.focus();
    return !first;
  }

  return { form, set, errors, validate };
}

function PersonFields({
  form,
  set,
  errors,
  withEmail,
  disabled,
  roleLocked,
  departmentLocked,
}: {
  form: PersonForm;
  set: <K extends keyof PersonForm>(k: K, v: PersonForm[K]) => void;
  errors: Errors;
  withEmail: boolean;
  disabled: boolean;
  roleLocked?: boolean;
  /** Adding from a department's page: the department is already known, so no field for it. */
  departmentLocked?: boolean;
}) {
  const { departments } = useSupervisorWorkspace();
  /* Someone whose department predates the list keeps it as an option, so editing never drops it. */
  const options = departments.map((d) => ({ value: d.name, label: d.name }));
  if (form.department && !departments.some((d) => departmentKey(d.name) === departmentKey(form.department))) {
    options.unshift({ value: form.department, label: form.department });
  }
  const text = (k: 'fullName' | 'email' | 'jobTitle' | 'phone' | 'location', label: string, extra: { type?: string; placeholder?: string; hint?: string; autoComplete?: string } = {}) => (
    <Field label={label} htmlFor={`person-${k}`} hint={extra.hint}>
      <input
        id={`person-${k}`}
        type={extra.type || 'text'}
        className={cx(s.input, errors[k] && s.inputInvalid)}
        value={form[k]}
        onChange={(e) => set(k, e.target.value)}
        placeholder={extra.placeholder}
        autoComplete={extra.autoComplete || 'off'}
        aria-invalid={!!errors[k]}
        aria-describedby={errors[k] ? `person-${k}-error` : undefined}
        disabled={disabled}
      />
      <FieldError id={`person-${k}`} text={errors[k]} />
    </Field>
  );

  return (
    <div className={s.prdForm}>
      {roleLocked ? null : (
        <Field label="Role">
          <RoleChoice value={form.role} onChange={(v) => set('role', v)} disabled={disabled} />
        </Field>
      )}
      <div className={s.formGrid}>
        {text('fullName', 'Full name')}
        {withEmail ? text('email', 'Work email', { type: 'email', hint: 'Their sign-in details go to this address' }) : text('phone', 'Phone', { type: 'tel', placeholder: '+250 7…' })}
        {departmentLocked ? null : (
        <Field label="Department" htmlFor="person-department">
          <Select
            id="person-department"
            label="Department"
            value={form.department}
            onChange={(v) => set('department', v)}
            options={options}
            placeholder={departments.length ? 'Choose a department' : 'No departments yet'}
            disabled={disabled || !options.length}
          />
          <FieldError id="person-department" text={errors.department} />
        </Field>
        )}
        {text('jobTitle', 'Job title', { placeholder: 'e.g. Pharmacy store clerk' })}
        {text('location', 'Location', { placeholder: 'e.g. Main campus' })}
        {withEmail ? text('phone', 'Phone', { type: 'tel', placeholder: '+250 7…' }) : null}
      </div>
    </div>
  );
}

function NoDepartmentsNote() {
  return (
    <Callout tone="warn" icon="building" title="Create a department first">
      Every staff member belongs to a department, so their requests and stock can be followed by department.{' '}
      <Link to={`${BASE}/departments?new=1`} className={s.ordClear}>
        New department
      </Link>
    </Callout>
  );
}

/** `department` pre-fills the field; `lockDepartment` (a department's own page) hides it, since it is already chosen. */
export function AddStaffModal({ onClose, department = '', lockDepartment = false }: { onClose: () => void; department?: string; lockDepartment?: boolean }) {
  const { inviteWorkspaceUser, departments } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState(false);
  const preset = departments.find((d) => d.name === department);
  const { form, set, errors, validate } = usePersonForm(
    { fullName: '', email: '', role: 'clerk', jobTitle: '', phone: '', location: preset?.location || '', department },
    true
  );

  async function send() {
    if (!validate()) return;
    setBusy(true);
    const email = form.email.trim();
    const name = form.fullName.trim();
    try {
      const res = await inviteWorkspaceUser({
        fullName: name,
        email,
        role: form.role,
        jobTitle: form.jobTitle.trim(),
        team: form.jobTitle.trim(),
        phone: form.phone.trim(),
        location: form.location.trim(),
        department: form.department,
      });
      if (res?.inviteEmailSent) showFlash(`${name} was added. Their sign-in details went to ${email}.`, 'ok');
      else if (res?.temporaryPassword) showFlash(`${name} was added, but the email could not be sent. Share this temporary password with them: ${res.temporaryPassword}`, 'warn');
      else showFlash(`${name} was added to ${form.department}.`, 'ok');
      onClose();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not add this person.', 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={lockDepartment && preset ? `Add staff member to ${preset.name}` : 'Add staff member'}
      subtitle="They get an email with their sign-in details"
      width={640}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={send} disabled={busy || !departments.length}>
            {busy ? 'Adding…' : 'Add staff member'}
          </button>
        </>
      }
    >
      {departments.length ? <PersonFields form={form} set={set} errors={errors} withEmail disabled={busy} departmentLocked={lockDepartment && Boolean(preset)} /> : <NoDepartmentsNote />}
    </Modal>
  );
}

export function EditStaffModal({ person, onClose }: { person: PortalUser; onClose: () => void }) {
  const { updateWorkspaceUser } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState(false);
  const { form, set, errors, validate } = usePersonForm(
    {
      fullName: person.fullName || '',
      email: person.email,
      role: person.role === 'accountant' ? 'accountant' : 'clerk',
      jobTitle: person.jobTitle || person.team || '',
      phone: person.phone || '',
      location: person.location || '',
      department: person.department || '',
    },
    false
  );

  async function save() {
    if (!validate()) return;
    setBusy(true);
    try {
      await updateWorkspaceUser(person.id, {
        fullName: form.fullName.trim(),
        role: form.role,
        jobTitle: form.jobTitle.trim(),
        team: form.jobTitle.trim(),
        phone: form.phone.trim(),
        location: form.location.trim(),
        department: form.department,
      });
      showFlash(`${form.fullName.trim()} updated.`, 'ok');
      onClose();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not save the changes.', 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${person.fullName || person.email}`}
      subtitle={person.email}
      width={640}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <PersonFields form={form} set={set} errors={errors} withEmail={false} disabled={busy} />
    </Modal>
  );
}

export function RemoveStaffModal({ person, onClose, onRemoved }: { person: PortalUser; onClose: () => void; onRemoved?: () => void }) {
  const { deleteWorkspaceUser } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await deleteWorkspaceUser(person.id);
      showFlash(`${person.fullName || person.email} was removed from your workspace.`, 'ok');
      onClose();
      onRemoved?.();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not remove this person.', 'error');
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Remove ${person.fullName || person.email}?`}
      width={480}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Keep them
          </button>
          <button type="button" className={s.btnDanger} onClick={remove} disabled={busy}>
            {busy ? 'Removing…' : 'Remove'}
          </button>
        </>
      }
    >
      <p className={s.muted}>
        They lose access to the workspace and free up a seat. To keep their account but stop them signing in for now, deactivate them instead.
      </p>
    </Modal>
  );
}

/** Deactivate or reactivate one person. */
export function useToggleActive() {
  const { toggleWorkspaceUserActive } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [busyId, setBusyId] = useState('');
  async function toggle(u: PortalUser) {
    setBusyId(u.id);
    try {
      await toggleWorkspaceUserActive(u.id);
      showFlash(u.isActive ? `${u.fullName} can no longer sign in.` : `${u.fullName} can sign in again.`, 'ok');
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not change their access.', 'error');
    } finally {
      setBusyId('');
    }
  }
  return { toggle, busyId };
}

/** Who a supervisor may change: clerks and accountants other than themselves (the server refuses the rest). */
export function canManage(u: PortalUser, uid: string) {
  return u.id !== uid && (u.role === 'clerk' || u.role === 'accountant');
}

/** This month's stock, usage and requests for one clerk, as an Excel sheet. */
export function downloadClerkSummary(clerk: PortalUser, state: PortalWorkspaceState) {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const month = start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const stock = state.stockItems.filter((i) => i.ownerId === clerk.id);
  const usage = state.consumptions.filter((c) => c.clerkId === clerk.id && ts(c.createdAt) >= start.getTime());
  const requests = state.requisitions.filter((r) => r.clerkId === clerk.id && ts(r.requestedAt || r.updatedAt) >= start.getTime());
  const aoa: XlsxCell[][] = [
    ['Monthly clerk summary', month],
    ['Company', state.company?.name || ''],
    ['Clerk', clerk.fullName],
    ['Department', clerk.department || ''],
    ['Job', clerk.jobTitle || clerk.team || ''],
    ['Location', clerk.location || ''],
    [],
    ['Stock they hold'],
    ['Code', 'Item', 'Quantity', 'Unit', 'Minimum', 'Maximum', 'Location', 'Category'],
    ...stock.map((i) => [i.sku, i.name, i.quantity, i.unit, i.minThreshold, i.maxThreshold, i.location, i.category]),
    [],
    ['Usage this month'],
    ['Item', 'Quantity', 'Unit', 'Date', 'Purpose'],
    ...usage.map((c) => [c.itemName, c.quantity, c.unit, shortDate(c.createdAt), c.purpose || '']),
    [],
    ['Purchase requests this month'],
    ['Request', 'Title', 'Status', 'Requested'],
    ...requests.map((r) => [r.id, r.title, r.status, shortDate(r.requestedAt)]),
  ];
  const safe = String(clerk.fullName || 'clerk').replace(/[^\w-]+/g, '_').slice(0, 48);
  downloadAoAAsXlsx(`${safe}-${start.toISOString().slice(0, 7)}`, aoa, 'Summary');
}
