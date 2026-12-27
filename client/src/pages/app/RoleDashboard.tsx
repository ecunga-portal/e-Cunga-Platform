import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Navigate, useLocation, useOutletContext, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { allowedSegmentForRole, legacySegmentRedirect } from '../../constants/rbac.ts';
import {
  ClerkDashboard,
  ClerkInventory,
  ClerkExpiry,
  ClerkMaterials,
  ClerkReports,
  ClerkDocuments,
  ClerkMessages,
} from './clerkPages.tsx';
import PortalMessagingHub from './messaging/PortalMessagingHub.tsx';
import { SupervisorCompanyRegistrations } from './supervisorWorkspacePages.tsx';
import AccountantOverview from './accountant/AccountantOverview.tsx';
import AccountantApprovals from './accountant/AccountantApprovals.tsx';
import AccountantPayments from './accountant/AccountantPayments.tsx';
import AccountantSuppliers from './accountant/AccountantSuppliers.tsx';
import AccountantReports from './accountant/AccountantReports.tsx';
import AccountantSettings from './accountant/AccountantSettings.tsx';
import SupplierOverview from './supplier/SupplierOverview.tsx';
import SupplierOrders from './supplier/SupplierOrders.tsx';
import SupplierInventory from './supplier/SupplierInventory.tsx';
import SupplierReports from './supplier/SupplierReports.tsx';
import SupplierSettings from './supplier/SupplierSettings.tsx';
import SupervisorOverview from './supervisor/SupervisorOverview.tsx';
import SupervisorApprovals from './supervisor/SupervisorApprovals.tsx';
import SupervisorPurchases from './supervisor/SupervisorPurchases.tsx';
import SupervisorInventory from './supervisor/SupervisorInventory.tsx';
import SupervisorSuppliers from './supervisor/SupervisorSuppliers.tsx';
import SupervisorStaff from './supervisor/SupervisorStaff.tsx';
import SupervisorDepartments from './supervisor/SupervisorDepartments.tsx';
import SupervisorReports from './supervisor/SupervisorReports.tsx';
import SupervisorSettings from './supervisor/SupervisorSettings.tsx';
import {
  AdminDashboard,
  AdminUsers,
  AdminPermissionsPage,
  AdminActivity,
  AdminSettings,
  AdminRbac,
  AdminReports,
  AdminHelpCenter,
  AdminMessages,
} from './adminPages.tsx';
import { AdminContactInquiries } from './AdminContactInquiriesPage.tsx';
import { AdminNewsletterSubscriptions } from './AdminNewsletterSubscriptionsPage.tsx';
import { AdminNewsCampaigns } from './AdminNewsCampaignsPage.tsx';
import { AdminTrustedPartners } from './AdminTrustedPartnersPage.tsx';
import { PortalMyProfile, PortalAccountSettings, PortalNotificationsCenter, PortalStaffSettings } from './portalAccountPages.tsx';

/** Outlet context provided by AppShell. */
interface ShellOutletContext {
  setRailSlot?: Dispatch<SetStateAction<ReactNode>>;
}

export default function RoleDashboard() {
  const { role = '', segment = '' } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const { setRailSlot } = useOutletContext<ShellOutletContext | undefined>() || {};

  if (role === 'clerk' && segment === 'requests') {
    return <Navigate to="/app/clerk/materials" replace />;
  }

  const legacyTarget = legacySegmentRedirect(role, segment);
  if (legacyTarget) {
    const [path, query = ''] = legacyTarget.split('?');
    const params = new URLSearchParams(location.search);
    new URLSearchParams(query).forEach((value, key) => params.set(key, value));
    const search = params.toString();
    return <Navigate to={`/app/${role}/${path}${search ? `?${search}` : ''}`} replace />;
  }

  if (!allowedSegmentForRole(role, segment, user)) {
    return <Navigate to={`/app/${role}/dashboard`} replace />;
  }

  if (role === 'clerk') {
    if (segment === 'dashboard') return <ClerkDashboard />;
    if (segment === 'inventory') return <ClerkInventory />;
    if (segment === 'expiry') return <ClerkExpiry />;
    if (segment === 'materials') return <ClerkMaterials setRailSlot={setRailSlot} />;
    if (segment === 'alerts') return <Navigate to="/app/clerk/reports" replace />;
    if (segment === 'reports') return <ClerkReports />;
    if (segment === 'documents') return <ClerkDocuments setRailSlot={setRailSlot} />;
    if (segment === 'settings') return <PortalStaffSettings />;
    if (segment === 'messages') return <ClerkMessages />;
  }

  if (role === 'supervisor') {
    if (segment === 'dashboard') return <SupervisorOverview />;
    if (segment === 'approvals') return <SupervisorApprovals />;
    if (segment === 'purchases') return <SupervisorPurchases />;
    if (segment === 'inventory') return <SupervisorInventory />;
    if (segment === 'suppliers') return <SupervisorSuppliers />;
    if (segment === 'departments') return <SupervisorDepartments />;
    if (segment === 'staff') return <SupervisorStaff />;
    if (segment === 'reports') return <SupervisorReports />;
    if (segment === 'settings') return <SupervisorSettings />;
    if (segment === 'messages') return <PortalMessagingHub role="supervisor" />;
  }

  if (role === 'accountant') {
    if (segment === 'dashboard') return <AccountantOverview />;
    if (segment === 'approvals') return <AccountantApprovals />;
    if (segment === 'payments') return <AccountantPayments />;
    if (segment === 'suppliers') return <AccountantSuppliers />;
    if (segment === 'reports') return <AccountantReports />;
    if (segment === 'settings') return <AccountantSettings />;
    if (segment === 'messages') return <PortalMessagingHub role="accountant" />;
  }

  if (role === 'supplier') {
    if (segment === 'dashboard') return <SupplierOverview />;
    if (segment === 'orders') return <SupplierOrders />;
    if (segment === 'inventory') return <SupplierInventory />;
    if (segment === 'reports') return <SupplierReports />;
    if (segment === 'settings') return <SupplierSettings />;
  }

  if (role === 'admin') {
    if (segment === 'dashboard') return <AdminDashboard />;
    if (segment === 'company-registrations') return <SupervisorCompanyRegistrations />;
    if (segment === 'users') return <AdminUsers />;
    if (segment === 'permissions') return <AdminPermissionsPage />;
    if (segment === 'contact-inquiries') return <AdminContactInquiries />;
    if (segment === 'newsletter-subscriptions') return <AdminNewsletterSubscriptions />;
    if (segment === 'news-campaigns') return <AdminNewsCampaigns />;
    if (segment === 'trusted-partners') return <AdminTrustedPartners />;
    if (segment === 'rbac') return <AdminRbac />;
    if (segment === 'activity') return <AdminActivity />;
    if (segment === 'reports') return <AdminReports />;
    if (segment === 'settings') return <AdminSettings />;
    if (segment === 'messages') return <AdminMessages />;
    if (segment === 'help') return <AdminHelpCenter />;
  }

  if (segment === 'profile') return <PortalMyProfile />;
  if (segment === 'notifications') return <PortalNotificationsCenter />;
  if (segment === 'account-settings') return <PortalAccountSettings />;

  return <Navigate to={`/app/${role}/dashboard`} replace />;
}
