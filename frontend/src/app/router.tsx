import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { EmptyState } from '@/components/common/EmptyState';
import { MerchantLayout } from '@/layouts/MerchantLayout';
import { UserLayout } from '@/layouts/UserLayout';

const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then((module) => ({ default: module.LoginPage })));
const HomePage = lazy(() => import('@/pages/user/HomePage').then((module) => ({ default: module.HomePage })));
const AllLotsPage = lazy(() => import('@/pages/user/AllLotsPage').then((module) => ({ default: module.AllLotsPage })));
const UpcomingPage = lazy(() => import('@/pages/user/UpcomingPage').then((module) => ({ default: module.UpcomingPage })));
const RankingPage = lazy(() => import('@/pages/user/RankingPage').then((module) => ({ default: module.RankingPage })));
const SearchPage = lazy(() => import('@/pages/user/SearchPage').then((module) => ({ default: module.SearchPage })));
const UserHelpCenterPage = lazy(() => import('@/pages/user/HelpCenterPage').then((module) => ({ default: module.HelpCenterPage })));
const MerchantApplyPage = lazy(() => import('@/pages/user/MerchantApplyPage').then((module) => ({ default: module.MerchantApplyPage })));
const BidDepositPage = lazy(() => import('@/pages/user/BidDepositPage').then((module) => ({ default: module.BidDepositPage })));
const NotificationsPage = lazy(() => import('@/pages/user/NotificationsPage').then((module) => ({ default: module.NotificationsPage })));
const MePage = lazy(() => import('@/pages/user/MePage').then((module) => ({ default: module.MePage })));
const EditProfilePage = lazy(() => import('@/pages/user/EditProfilePage').then((module) => ({ default: module.EditProfilePage })));
const OrdersPage = lazy(() => import('@/pages/user/OrdersPage').then((module) => ({ default: module.OrdersPage })));
const OrderDetailPage = lazy(() => import('@/pages/user/OrderDetailPage').then((module) => ({ default: module.OrderDetailPage })));
const LiveAuctionPage = lazy(() => import('@/pages/user/LiveAuctionPage').then((module) => ({ default: module.LiveAuctionPage })));

const DashboardPage = lazy(() => import('@/pages/merchant/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const LiveManagePage = lazy(() => import('@/pages/merchant/LiveManagePage').then((module) => ({ default: module.LiveManagePage })));
const LotManagePage = lazy(() => import('@/pages/merchant/LotManagePage').then((module) => ({ default: module.LotManagePage })));
const OrderManagePage = lazy(() => import('@/pages/merchant/OrderManagePage').then((module) => ({ default: module.OrderManagePage })));
const UserManagePage = lazy(() => import('@/pages/merchant/UserManagePage').then((module) => ({ default: module.UserManagePage })));
const DataCenterPage = lazy(() => import('@/pages/merchant/DataCenterPage').then((module) => ({ default: module.DataCenterPage })));
const FinanceCenterPage = lazy(() => import('@/pages/merchant/FinanceCenterPage').then((module) => ({ default: module.FinanceCenterPage })));
const SettingsPage = lazy(() => import('@/pages/merchant/SettingsPage').then((module) => ({ default: module.SettingsPage })));
const MerchantHelpCenterPage = lazy(() => import('@/pages/merchant/HelpCenterPage').then((module) => ({ default: module.HelpCenterPage })));
const PlatformAdminPage = lazy(() => import('@/pages/platform/PlatformAdminPage').then((module) => ({ default: module.PlatformAdminPage })));

function RouteFallback() {
  return <EmptyState title="页面加载中" description="正在按需加载页面资源。" />;
}

export function AppRouter() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<AuthGuard><UserLayout /></AuthGuard>}>
          <Route path="/" element={<HomePage />} />
          <Route path="/lots" element={<AllLotsPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/upcoming" element={<UpcomingPage />} />
          <Route path="/ranking" element={<RankingPage />} />
          <Route path="/help" element={<UserHelpCenterPage />} />
          <Route path="/merchant-apply" element={<MerchantApplyPage />} />
          <Route path="/deposit/bid" element={<BidDepositPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/me" element={<MePage />} />
          <Route path="/me/edit" element={<EditProfilePage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
          <Route path="/live/:lotId" element={<LiveAuctionPage />} />
        </Route>
        <Route path="/merchant" element={<AuthGuard role="merchant_admin"><MerchantLayout /></AuthGuard>}>
          <Route index element={<DashboardPage />} />
          <Route path="live" element={<LiveManagePage />} />
          <Route path="lots" element={<LotManagePage />} />
          <Route path="orders" element={<OrderManagePage />} />
          <Route path="users" element={<UserManagePage />} />
          <Route path="data" element={<DataCenterPage />} />
          <Route path="finance" element={<FinanceCenterPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="help" element={<MerchantHelpCenterPage />} />
        </Route>
        <Route path="/platform" element={<AuthGuard role="platform_admin"><PlatformAdminPage /></AuthGuard>} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
}
