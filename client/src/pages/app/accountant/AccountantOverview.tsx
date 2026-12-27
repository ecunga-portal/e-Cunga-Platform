import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Delta, Icon, cx, styles as s, type IconName } from '../workspace/ui.tsx';
import {
  OWED_STAGES,
  byUrgency,
  byWaiting,
  compactMoney,
  money,
  dueState,
  inRange,
  periodRange,
  plural,
  previousRange,
} from './accountantModel.ts';
import { BillTable } from './BillTable.tsx';
import { useBillWindow } from './useBillWindow.tsx';
import { BASE, useAccountantWorkspace } from './useAccountantWorkspace.ts';
import a from './accountant.module.css';
import { ShareRing } from '../workspace/charts.tsx';

/** The places an accountant goes most, one click from the dashboard. */
const SHORTCUTS: { icon: IconName; label: string; to: string }[] = [
  { icon: 'checkCircle', label: 'Approvals', to: `${BASE}/approvals` },
  { icon: 'wallet', label: 'Payments', to: `${BASE}/payments` },
  { icon: 'truck', label: 'Suppliers', to: `${BASE}/suppliers` },
  { icon: 'chart', label: 'Reports', to: `${BASE}/reports` },
];

/** How many rows each dashboard list shows before pointing to its page. */
const LIST_LIMIT = 5;

export default function AccountantOverview() {
  const { bills, payments, ledgers, currency, companyName } = useAccountantWorkspace();
  const navigate = useNavigate();
  const { openBill, billWindow } = useBillWindow();
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const d = useMemo(() => {
    const toApprove = bills.filter((b) => b.stage === 'review').sort(byWaiting);
    const owed = bills.filter((b) => OWED_STAGES.includes(b.stage)).sort(byUrgency);
    const urgent = owed.filter((b) => ['late', 'soon'].includes(dueState(b)));
    const month = periodRange('month');
    const lastMonth = previousRange(month);
    return {
      toApprove,
      toPay: owed.filter((b) => b.stage === 'topay'),
      owed,
      owedTotal: owed.reduce((sum, b) => sum + b.balance, 0),
      urgent,
      late: urgent.filter((b) => dueState(b) === 'late').length,
      urgentTotal: urgent.reduce((sum, b) => sum + b.balance, 0),
      paidMonth: payments.filter((p) => inRange(p.at, month)).reduce((sum, p) => sum + p.amount, 0),
      paidLastMonth: payments.filter((p) => inRange(p.at, lastMonth)).reduce((sum, p) => sum + p.amount, 0),
      owedBy: ledgers.filter((l) => l.owed > 0).sort((x, y) => y.owed - x.owed),
    };
  }, [bills, payments, ledgers]);

  const waiting = d.toApprove.length + d.toPay.length;

  return (
    <div className={s.page}>
      <header className={s.ovHero}>
        <div className={s.ovHeroText}>
          <h1 className={s.ovGreeting}>{companyName || 'Dashboard'}</h1>
          <p className={s.ovEyebrow}>
            <Icon name="calendar" size={15} />
            <span>{today}</span>
          </p>
        </div>
        <nav className={s.dashShortcuts} aria-label="Shortcuts">
          {SHORTCUTS.map((x) => (
            <button key={x.label} type="button" className={s.btn} onClick={() => navigate(x.to)}>
              <Icon name={x.icon} size={17} /> {x.label}
            </button>
          ))}
        </nav>
      </header>

      <section className={s.figRow} aria-label="Key figures">
        <button type="button" className={cx(s.fig, s.figDark)} onClick={() => navigate(d.toApprove.length ? `${BASE}/approvals` : `${BASE}/payments`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Waiting for you</span>
          </span>
          <span className={s.figValue}>{waiting}</span>
          <span className={s.figSub}>{waiting ? `${d.toApprove.length} to approve · ${d.toPay.length} to pay` : 'Nothing waiting'}</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/payments`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Still to pay</span>
          </span>
          <span className={s.figValue}>{compactMoney(d.owedTotal, currency)}</span>
          <span className={s.figSub}>{plural(d.owed.length, 'bill')}</span>
        </button>
        <button type="button" className={cx(s.fig, d.late > 0 && s.figAlert)} onClick={() => navigate(`${BASE}/payments?due=week`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Late or due this week</span>
          </span>
          <span className={s.figValue}>{d.urgent.length}</span>
          <span className={s.figSub}>{d.urgent.length ? `${d.late} late · ${compactMoney(d.urgentTotal, currency)}` : 'Nothing due this week'}</span>
        </button>
        <button type="button" className={s.fig} onClick={() => navigate(`${BASE}/reports?tab=payments`)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Paid this month</span>
          </span>
          <span className={s.figValue}>{compactMoney(d.paidMonth, currency)}</span>
          <span className={s.figSub}>
            <Delta current={d.paidMonth} previous={d.paidLastMonth} suffix="vs last month" />
          </span>
        </button>
      </section>

      <section className={s.ordPanel} aria-labelledby="ov-approve">
        <div className={s.prdPanelHead}>
          <h2 id="ov-approve" className={s.panelTitle}>
            Waiting for your approval
          </h2>
          {d.toApprove.length ? <span className={s.ordPanelMeta}>{plural(d.toApprove.length, 'quotation')}</span> : null}
        </div>
        {d.toApprove.length ? (
          <BillTable bills={d.toApprove.slice(0, LIST_LIMIT)} view="review" onOpen={openBill} />
        ) : (
          <div className={s.apEmpty}>
            <Icon name="checkCircle" size={20} />
            <span>No quotations waiting for you</span>
          </div>
        )}
        {d.toApprove.length > LIST_LIMIT ? (
          <button type="button" className={cx(s.ovPanelLink, a.panelLink)} onClick={() => navigate(`${BASE}/approvals`)}>
            See all {d.toApprove.length} <Icon name="chevronRight" size={16} />
          </button>
        ) : null}
      </section>

      <div className={s.mainGrid}>
        <section className={s.ordPanel} aria-labelledby="ov-pay">
          <div className={s.prdPanelHead}>
            <h2 id="ov-pay" className={s.panelTitle}>
              To pay next
            </h2>
            {d.owed.length ? <span className={s.ordPanelMeta}>{compactMoney(d.owedTotal, currency)}</span> : null}
          </div>
          {d.owed.length ? (
            <BillTable bills={d.owed.slice(0, LIST_LIMIT)} view="owed" onOpen={openBill} compact />
          ) : (
            <div className={s.apEmpty}>
              <Icon name="checkCircle" size={20} />
              <span>Nothing left to pay</span>
            </div>
          )}
          {d.owed.length > LIST_LIMIT ? (
            <button type="button" className={cx(s.ovPanelLink, a.panelLink)} onClick={() => navigate(`${BASE}/payments`)}>
              See all {d.owed.length} <Icon name="chevronRight" size={16} />
            </button>
          ) : null}
        </section>

        <section className={s.ordPanel} aria-labelledby="ov-owe">
          <div className={s.prdPanelHead}>
            <h2 id="ov-owe" className={s.panelTitle}>
              Who you owe most
            </h2>
          </div>
          {d.owedBy.length ? (
            <ShareRing
              items={d.owedBy.map((l) => ({
                key: l.key,
                name: l.name,
                value: l.owed,
                onOpen: () => navigate(`${BASE}/suppliers?supplier=${encodeURIComponent(l.key)}`),
              }))}
              format={(n) => money(n, currency)}
              formatShort={(n) => compactMoney(n, currency)}
              caption="owed in total"
              label="Who you owe"
            />
          ) : (
            <div className={s.apEmpty}>
              <Icon name="checkCircle" size={20} />
              <span>You owe no supplier anything</span>
            </div>
          )}
        </section>
      </div>

      {billWindow}
    </div>
  );
}
