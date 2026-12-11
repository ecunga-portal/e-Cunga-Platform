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
import {
  SupervisorDashboard,
  SupervisorClerksManagement,
  SupervisorApprovals,
  SupervisorVisibility,
  SupervisorInvoices,
  SupervisorReports,
  SupervisorMessages,
} from './supervisorPages.tsx';
import SupplierDirectoryPage from './SupplierDirectoryPage.tsx';
import { SupervisorTeam, SupervisorCompanyRegistrations } from './supervisorWorkspacePages.tsx';
import {
  AccountantDashboard,
  AccountantApprovals,
  AccountantInvoices,
  AccountantPayments,
  AccountantReports,
  AccountantMessages,
} from './accountantPages.tsx';
import SupplierOverview from './supplier/SupplierOverview.tsx';
import SupplierOrders from './supplier/SupplierOrders.tsx';
import SupplierInventory from './supplier/SupplierInventory.tsx';
import SupplierReports from './supplier/SupplierReports.tsx';
import SupplierSettings from './supplier/SupplierSettings.tsx';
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

  // Handle singular redirects for better UX
  if (role === 'supervisor' && (segment === 'accountant' || segment === 'supplier')) {
    return <Navigate to={`/app/${role}/${segment}s`} replace />;
  }

  const legacyTarget = legacySegmentRedirect(role, segment);
  if (legacyTarget) {
    return <Navigate to={`/app/${role}/${legacyTarget}${location.search}`} replace />;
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
    if (segment === 'preferences') return <PortalStaffSettings />;
    if (segment === 'dashboard') return <SupervisorDashboard />;
    if (segment === 'clerks') return <SupervisorClerksManagement />;
    if (segment === 'approvals') return <SupervisorApprovals />;
    if (segment === 'visibility') return <SupervisorVisibility />;
    if (segment === 'invoices') return <SupervisorInvoices />;
    if (segment === 'reports') return <SupervisorReports />;
    if (segment === 'team') return <SupervisorTeam />;
    if (segment === 'accountants') return <SupervisorTeam manageFocus="accountant" />;
    if (segment === 'suppliers') return <SupervisorTeam manageFocus="supplier" />;
    if (segment === 'supplier-directory') return <SupplierDirectoryPage />;
    if (segment === 'messages') return <SupervisorMessages />;
    if (segment === 'settings') return <AdminSettings />;
  }

  if (role === 'accountant') {
    if (segment === 'dashboard') return <AccountantDashboard />;
    if (segment === 'approvals') return <AccountantApprovals />;
    if (segment === 'invoices') return <AccountantInvoices />;
    if (segment === 'payments') return <AccountantPayments />;
    if (segment === 'suppliers') return <SupervisorTeam manageFocus="supplier" />;
    if (segment === 'supplier-directory') return <SupplierDirectoryPage />;
    if (segment === 'reports') return <AccountantReports />;
    if (segment === 'settings') return <PortalStaffSettings />;
    if (segment === 'messages') return <AccountantMessages />;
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
