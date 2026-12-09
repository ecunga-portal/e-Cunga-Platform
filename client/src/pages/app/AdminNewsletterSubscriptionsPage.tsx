import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client.ts';
import { useFlash } from '../../context/FlashContext.tsx';
import { usePagedList } from '../../hooks/usePagedList.ts';
import ListPageControls from '../../components/ListPageControls.tsx';
import { ConfirmModal } from '../../components/ConfirmModal.tsx';
import ui from './DashboardUi.module.css';

/** Mirrors the NewsletterSubscription document returned by the admin API. */
interface NewsletterSubscription {
  _id: string;
  email: string;
  status: 'active' | 'unsubscribed';
  subscribedAt: string;
  unsubscribedAt?: string;
  source?: string;
  createdAt: string;
}

interface SubscriptionStats {
  active: number;
  unsubscribed: number;
  total: number;
}

interface SubscriptionsResponse {
  subscriptions?: NewsletterSubscription[];
  stats?: SubscriptionStats;
}

function errorText(err: unknown, fallback: string): string {
  return (err instanceof Error && err.message) || fallback;
}

export function AdminNewsletterSubscriptions() {
  const { flash, FlashBanner } = useFlash();
  const [subscriptions, setSubscriptions] = useState<NewsletterSubscription[]>([]);
  const [stats, setStats] = useState<SubscriptionStats>({ active: 0, unsubscribed: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deletingSubscription, setDeletingSubscription] = useState<NewsletterSubscription | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    loadSubscriptions();
  }, []);

  async function loadSubscriptions() {
    try {
      setLoading(true);
      const data = await apiFetch<SubscriptionsResponse>('/admin/newsletter-subscriptions?limit=100');
      setSubscriptions(data.subscriptions || []);
      setStats(data.stats || { active: 0, unsubscribed: 0, total: 0 });
    } catch (err) {
      flash(errorText(err, 'Could not load newsletter subscriptions.'), 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(subscription: NewsletterSubscription | null) {
    try {
      await apiFetch(`/admin/newsletter-subscriptions/${subscription?._id}`, { method: 'DELETE' });
      flash('Newsletter subscription deleted successfully.', 'ok');
      loadSubscriptions();
    } catch (err) {
      flash(errorText(err, 'Could not delete subscription.'), 'error');
    }
  }

  async function handleExport() {
    try {
      setExporting(true);
      const statusParam = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      
      // Create a temporary link and trigger download
      const a = document.createElement('a');
      a.href = `/api/admin/newsletter-subscriptions-export${statusParam}`;
      a.download = `newsletter-subscriptions-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      
      flash('Export started! Your download should begin shortly.', 'ok');
    } catch (err) {
      flash(errorText(err, 'Could not export subscriptions.'), 'error');
    } finally {
      setExporting(false);
    }
  }

  const filteredSubscriptions = useMemo(() => {
    return subscriptions.filter((sub) => {
      const matchesSearch = 
        !search || 
        sub.email.toLowerCase().includes(search.toLowerCase());
      
      const matchesStatus = 
        statusFilter === 'all' || 
        sub.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [subscriptions, search, statusFilter]);

  const pager = usePagedList(filteredSubscriptions, { pageSize: 20, resetKey: filteredSubscriptions.length });

  return (
    <div className={ui.adminPage}>
      <FlashBanner />
      
      <ConfirmModal
        isOpen={Boolean(deletingSubscription)}
        title="Delete Newsletter Subscription"
        message={`Delete subscription for ${deletingSubscription?.email}?`}
        confirmText="Delete"
        isBusy={deletingBusy}
        onConfirm={async () => {
          setDeletingBusy(true);
          try {
            await handleDelete(deletingSubscription);
            setDeletingSubscription(null);
          } finally {
            setDeletingBusy(false);
          }
        }}
        onClose={() => !deletingBusy && setDeletingSubscription(null)}
      />

      <div className={ui.adminPageHead}>
        <div>
          <h1 className={ui.adminTitle}>Newsletter Subscriptions</h1>
          <p className={ui.adminLead}>Manage email subscribers and export mailing lists</p>
        </div>
        <Link to="/app/admin/news-campaigns" className={ui.adminPrimaryBtn} style={{ textDecoration: 'none' }}>
          Send news email
        </Link>
      </div>

      <div className={ui.adminSummaryGrid} style={{ marginBottom: '1.5rem' }}>
        <article className={ui.adminSummaryCard}>
          <p className={ui.adminSummaryLabel}>Active Subscribers</p>
          <strong className={ui.adminSummaryValue}>{stats.active.toLocaleString()}</strong>
          <span className={ui.adminSummaryMeta}>Currently subscribed</span>
        </article>

        <article className={ui.adminSummaryCard}>
          <p className={ui.adminSummaryLabel}>Unsubscribed</p>
          <strong className={ui.adminSummaryValue}>{stats.unsubscribed.toLocaleString()}</strong>
          <span className={ui.adminSummaryMeta}>Opted out</span>
        </article>

        <article className={ui.adminSummaryCard}>
          <p className={ui.adminSummaryLabel}>Total Subscribers</p>
          <strong className={ui.adminSummaryValue}>{stats.total.toLocaleString()}</strong>
          <span className={ui.adminSummaryMeta}>All time</span>
        </article>
      </div>

      <div className={ui.adminControls}>
        <input
          type="search"
          placeholder="Search by email..."
          className={ui.adminSearchInput}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className={ui.adminUsersSelect}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="unsubscribed">Unsubscribed</option>
        </select>
        <button
          type="button"
          className={ui.adminPrimaryBtn}
          onClick={handleExport}
          disabled={exporting || filteredSubscriptions.length === 0}
        >
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" style={{ marginRight: '6px' }}>
            <path d="M12 4v9m0 0 3.5-3.5M12 13l-3.5-3.5M5 18h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {exporting ? 'Exporting...' : 'Export CSV'}
        </button>
      </div>

      {loading ? (
        <div className={ui.adminEmpty}>Loading newsletter subscriptions...</div>
      ) : filteredSubscriptions.length === 0 ? (
        <div className={ui.adminEmpty}>
          {search || statusFilter !== 'all' ? 'No subscriptions match your filters.' : 'No newsletter subscriptions yet.'}
        </div>
      ) : (
        <>
          <div className={ui.adminUsersTableWrap}>
            <div className={ui.adminUsersTableHead}>
              <span>Email</span>
              <span>Status</span>
              <span>Subscribed Date</span>
              <span>Source</span>
              <span>Actions</span>
            </div>
            <div className={ui.adminUsersRows}>
              {pager.pageSlice.map((sub) => (
                <article key={sub._id} className={ui.adminUsersRow}>
                  <div>
                    <a href={`mailto:${sub.email}`} style={{ color: 'var(--ec-primary, #692751)', fontWeight: '500' }}>
                      {sub.email}
                    </a>
                  </div>
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: '12px',
                        fontSize: '0.8rem',
                        fontWeight: '500',
                        backgroundColor: sub.status === 'active' ? '#dcfce7' : '#fee2e2',
                        color: sub.status === 'active' ? '#166534' : '#991b1b',
                      }}
                    >
                      {sub.status === 'active' ? 'Active' : 'Unsubscribed'}
                    </span>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.9rem', color: '#64748b' }}>
                      {new Date(sub.subscribedAt || sub.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                      {sub.source || 'website_footer'}
                    </span>
                  </div>
                  <div>
                    <button
                      type="button"
                      className={ui.adminUsersRowBtn}
                      onClick={() => setDeletingSubscription(sub)}
                      title="Delete"
                      style={{ color: '#ef4444' }}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <ListPageControls
            variant="table"
            rangeFrom={pager.rangeFrom}
            rangeTo={pager.rangeTo}
            total={pager.total}
            page={pager.page}
            pageCount={pager.pageCount}
            pagerNums={pager.pagerNums}
            onPrev={pager.goPrev}
            onNext={pager.goNext}
            onSelectPage={pager.setPage}
            canPrev={pager.canPrev}
            canNext={pager.canNext}
          />
        </>
      )}
    </div>
  );
}
