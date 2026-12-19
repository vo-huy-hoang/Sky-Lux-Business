'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { getDisplayCode } from '@/lib/display-code';
import {
  App,
  Avatar,
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Statistic,
  Switch,
  Tag,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  CheckOutlined,
  EditOutlined,
  FolderOpenOutlined,
  KeyOutlined,
  LockOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  authService,
  UpdateUserSettingsPayload,
} from '@/services/auth.service';
import { kpisService } from '@/services/kpis.service';
import { dashboardsService } from '@/services/dashboards.service';
import { KpiPeriodType, KpiResultData, KpiValueFormat } from '@/types/kpi';
import { dossiersService } from '@/services/dossiers.service';
import { normalizeProfile, teardownSession } from '@/lib/session-manager';
import { DossierItem } from '@/types/dossier';
import { themeTokens } from '@/lib/theme/tokens.config';
import { useAuthStore } from '@/lib/stores/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { formatCurrency } from '@/lib/financial-calculations';
import { getStrongPasswordFormRules } from '@/lib/password-policy';
import { resolveKpiPeriodBounds } from '@/lib/kpi-period';
import { formatKpiMetricValue } from '@/lib/kpi-display';
import { projectProfileKpiSummary } from '@/lib/profile-kpi-projection';

const { Text } = Typography;

const defaultNotificationSettings = {
  taskAssignments: false,
  dossierUpdates: false,
  appointmentReminders: false,
  periodicReports: false,
};

const notificationSettingDefinitions = [
  ['taskAssignments', 'Thông báo công việc mới', 'Nhận thông báo khi có công việc mới được giao'],
  ['dossierUpdates', 'Thông báo hồ sơ cần cập nhật', 'Nhận thông báo khi hồ sơ có cập nhật'],
  ['appointmentReminders', 'Nhắc lịch hẹn', 'Nhận nhắc nhở trước lịch hẹn'],
  ['periodicReports', 'Báo cáo định kỳ', 'Nhận báo cáo hiệu suất định kỳ'],
] as const;

function formatPercent(value: number | undefined): string {
  if (value === undefined || Number.isNaN(Number(value))) return '-';
  const rounded = Math.round(Number(value));
  if (rounded >= 1000) return '999%+';
  return `${rounded.toLocaleString('vi-VN')}%`;
}

function activityStatus(status: string) {
  switch (status) {
    case 'COMPLETED':
    case 'APPROVED':
      return { label: 'Hoàn thành', color: 'success' as const };
    case 'SUBMITTED':
    case 'RESUBMITTED':
      return { label: 'Cập nhật', color: 'processing' as const };
    default:
      return { label: 'Cập nhật', color: 'default' as const };
  }
}

export default function ProfilePage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [profileForm] = Form.useForm();
  const [passwordForm] = Form.useForm();
  const passwordSectionRef = useRef<HTMLDivElement>(null);
  const [isProfileEditing, setIsProfileEditing] = useState(false);
  const [notificationOverrides, setNotificationOverrides] = useState<
    Partial<typeof defaultNotificationSettings>
  >({});
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const setAuth = useAuthStore((state) => state.setAuth);
  const isOperator = useAuthStore((state) => state.isOperator());
  const isSuperAdmin = useAuthStore((state) => state.isPlatformSuperAdmin());
  const canViewMyKpi =
    useAuthStore((state) => state.hasPermission('kpi.view')) && !isSuperAdmin;
  const canViewSalesDashboard =
    useAuthStore((state) => state.hasPermission('dashboard.sales')) && !isSuperAdmin;
  const canViewDossiers =
    useAuthStore((state) => state.canViewDossiers()) && !isSuperAdmin;

  const { data: meData, isLoading: isProfileLoading } = useQuery({
    queryKey: queryKeys.users.me(user?.id),
    queryFn: ({ signal }) => authService.getMe({ signal }),
    enabled: !!user?.id,
  });

  const profile = useMemo(
    () => (meData && meData.id === user?.id ? normalizeProfile(meData) : user),
    [meData, user],
  );

  const notificationSettings = useMemo(
    () => ({
      ...defaultNotificationSettings,
      ...(meData?.notificationPreferences || {}),
      ...notificationOverrides,
    }),
    [meData?.notificationPreferences, notificationOverrides],
  );

  useEffect(() => {
    if (!meData) return;
    const normalized = normalizeProfile(meData);
    const currentUser = useAuthStore.getState().user;
    if (
      !currentUser ||
      currentUser.id !== normalized.id ||
      currentUser.fullName !== normalized.fullName ||
      currentUser.email !== normalized.email ||
      currentUser.phone !== normalized.phone ||
      currentUser.avatarUrl !== normalized.avatarUrl ||
      Boolean(currentUser.mustChangePassword) !== Boolean(normalized.mustChangePassword)
    ) {
      setUser(normalized);
    }
  }, [meData, setUser]);

  useEffect(() => {
    if (!profile || !isProfileEditing) return;
    profileForm.setFieldsValue({
      fullName: profile.fullName || '',
      phone: profile.phone || '',
      avatarUrl: profile.avatarUrl || '',
    });
  }, [isProfileEditing, profile, profileForm]);

  const monthlyKpiParams = useMemo(
    () => ({
      periodType: KpiPeriodType.MONTHLY,
      ...resolveKpiPeriodBounds(KpiPeriodType.MONTHLY),
    }),
    [],
  );

  const { data: kpiData, isLoading: isKpiLoading } = useQuery({
    queryKey: queryKeys.kpis.me(monthlyKpiParams),
    queryFn: ({ signal }) => kpisService.getKpiMe(monthlyKpiParams, { signal }),
    enabled: !!profile?.id && canViewMyKpi,
  });

  const { data: dossierData } = useQuery({
    queryKey: queryKeys.dossiers.list({ page: 1, limit: 4 }),
    queryFn: ({ signal }) => dossiersService.getDossiers({ page: 1, limit: 4 }, { signal }),
    enabled: !!profile?.id && canViewDossiers,
  });

  const { data: salesDashboardData } = useQuery({
    queryKey: queryKeys.dashboards.sales({ periodType: 'MONTHLY' }),
    queryFn: ({ signal }) =>
      dashboardsService.getSalesDashboard({ periodType: 'MONTHLY' }, { signal }),
    enabled: !!profile?.id && canViewSalesDashboard,
  });


  const changePasswordMutation = useMutation({
    mutationFn: async (values: {
      currentPassword: string;
      newPassword: string;
    }) => {
      await authService.changePassword(values);
      const email = profile?.email;
      if (!email) {
        return { reauthenticated: false };
      }
      try {
        const refreshedSession = await authService.login({
          email,
          password: values.newPassword,
        });
        setAuth(refreshedSession);
        await queryClient.invalidateQueries();
        return { reauthenticated: true };
      } catch {
        return { reauthenticated: false };
      }
    },
    onSuccess: (result) => {
      passwordForm.resetFields();
      if (result.reauthenticated) {
        message.success('Đổi mật khẩu thành công');
        return;
      }
      message.success('Đổi mật khẩu thành công. Vui lòng đăng nhập lại.');
      void teardownSession({ queryClient, redirectTo: '/login' });
    },
    onError: (error: Error) => {
      message.error(error.message || 'Không thể đổi mật khẩu');
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: authService.updateProfile,
    onSuccess: (updatedProfile) => {
      const normalized = normalizeProfile(updatedProfile);
      setUser(normalized);
      queryClient.setQueryData(queryKeys.users.me(normalized.id), updatedProfile);
      message.success('Cập nhật hồ sơ cá nhân thành công');
      setIsProfileEditing(false);
    },
    onError: (error: Error) => {
      message.error(error.message || 'Không thể cập nhật hồ sơ cá nhân');
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: authService.updateSettings,
    onSuccess: (updatedProfile) => {
      setNotificationOverrides({
        ...(updatedProfile.notificationPreferences || {}),
      });
      queryClient.setQueryData(queryKeys.users.me(updatedProfile.id), updatedProfile);
      message.success('Đã lưu cài đặt cá nhân');
    },
    onError: (error: Error) => {
      message.error(error.message || 'Không thể lưu cài đặt cá nhân');
    },
  });

  const kpiItems: KpiResultData[] = useMemo(
    () => (kpiData?.data || (Array.isArray(kpiData) ? kpiData : [])),
    [kpiData],
  );
  const kpiSummary = useMemo(() => projectProfileKpiSummary(kpiItems), [kpiItems]);
  const personalRevenueActual =
    kpiSummary.revenue?.actualValue ??
    (canViewSalesDashboard ? salesDashboardData?.revenue : undefined);
  const processedDossiersActual =
    kpiSummary.dossierCount !== undefined
      ? kpiSummary.dossierCount.actualValue
      : canViewSalesDashboard && salesDashboardData?.dossiersBreakdown
      ? salesDashboardData.dossiersBreakdown
          .filter((item) => ['APPROVED', 'COMPLETED', 'LOCKED'].includes(item.status))
          .reduce((sum, item) => sum + Number(item.count || 0), 0)
      : dossierData?.meta?.total ?? 0;
  const dossierItems: DossierItem[] = dossierData?.data || [];

  const scrollToPassword = () => {
    window.setTimeout(() => {
      passwordSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 0);
  };

  const handleChangePassword = (values: {
    currentPassword: string;
    newPassword: string;
  }) => {
    changePasswordMutation.mutate({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    });
  };

  const handleUpdateProfile = async () => {
    const values = await profileForm.validateFields();
    updateProfileMutation.mutate({
      fullName: values.fullName.trim(),
      phone: values.phone?.trim() || '',
      avatarUrl: values.avatarUrl?.trim() || '',
    });
  };

  if (isProfileLoading && !profile) {
    return <div className="min-h-[420px] animate-pulse rounded-xl bg-white" />;
  }

  return (
    <div className={`space-y-5 pb-8 ${isOperator ? 'op-page' : ''}`}>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8} xl={7}>
          <Card className="skylux-card h-full" styles={{ body: { padding: 22 } }}>
            <div className="flex min-h-[184px] items-center gap-5">
              <Avatar
                size={96}
                src={profile?.avatarUrl}
                icon={<UserOutlined />}
                style={{ backgroundColor: themeTokens.brand.primary.soft, color: themeTokens.brand.primary[800] }}
              >
                {profile?.fullName?.charAt(0)}
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Text strong className="text-lg text-slate-900">
                    {profile?.fullName || 'Người dùng'}
                  </Text>
                  <CheckCircleOutlined style={{ color: themeTokens.brand.gold.main }} />
                </div>
                <div className="mt-2 truncate text-sm text-slate-600">
                  {profile?.email || '-'}
                </div>
                <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
                  <PhoneOutlined /> {profile?.phone || 'Chưa cập nhật'}
                </div>
                <div className="mt-2 text-sm text-slate-600">
                  Chức vụ:{' '}
                  <span className="font-semibold" style={{ color: themeTokens.brand.primary[800] }}>
                    {profile?.roles?.[0] || 'Chưa gán role'}
                  </span>
                </div>
                <Button
                  size="small"
                  icon={<EditOutlined />}
                  className="skylux-outline-button mt-4"
                  onClick={() => setIsProfileEditing(true)}
                >
                  Chỉnh sửa hồ sơ
                </Button>
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={8} lg={5}>
          <Card className="skylux-card h-full" styles={{ body: { padding: 22 } }}>
            <div className="flex items-start gap-4">
              <span className="skylux-icon-bubble bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]">
                <SafetyCertificateOutlined />
              </span>
              <div>
                <Text className="text-sm text-[var(--color-text-muted)]">KPI tháng</Text>
                <div
                  title={
                    kpiSummary.overallAchievementRate !== undefined
                      ? `${Math.round(kpiSummary.overallAchievementRate).toLocaleString('vi-VN')}%`
                      : undefined
                  }
                >
                  <Statistic
                    value={formatPercent(kpiSummary.overallAchievementRate)}
                    styles={{
                      content: {
                        color: themeTokens.brand.primary[800],
                        fontSize: 27,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                      },
                    }}
                  />
                </div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--color-divider)]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      backgroundColor: themeTokens.brand.gold.main,
                      width: `${Math.max(0, Math.min(kpiSummary.overallAchievementRate || 0, 100))}%`,
                    }}
                  />
                </div>
                <Text className="mt-2 block text-xs text-[var(--color-text-muted)]">
                  {!canViewMyKpi
                    ? 'Không gắn KPI cá nhân'
                    : isKpiLoading
                    ? 'Đang tải dữ liệu KPI...'
                    : kpiSummary.hasTargets
                    ? `${kpiSummary.targetCount} chỉ tiêu đang theo dõi`
                    : 'Chưa thiết lập mục tiêu'}
                </Text>
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={8} lg={5}>
          <Card className="skylux-card h-full" styles={{ body: { padding: 22 } }}>
            <div className="flex items-start gap-4">
              <span className="skylux-icon-bubble bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]">
                <span className="text-3xl font-semibold">₫</span>
              </span>
              <div>
                <Text className="text-sm text-[var(--color-text-muted)]">Doanh thu cá nhân</Text>
                <Statistic
                  value={formatCurrency(personalRevenueActual, { fallback: '-' })}
                  styles={{
                    content: {
                      color: themeTokens.brand.primary[800],
                      fontSize: 24,
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    },
                  }}
                />
                <Text className="mt-3 block text-xs" style={{ color: themeTokens.brand.primary[700] }}>
                  {!canViewMyKpi && !canViewSalesDashboard
                    ? 'Chỉ tiêu áp dụng cho Sales'
                    : kpiSummary.revenue
                    ? `Chỉ tiêu: ${formatKpiMetricValue(
                        kpiSummary.revenue.target.metricCode,
                        kpiSummary.revenue.target.targetValue,
                        kpiSummary.revenue.target.metricMeta,
                      )}`
                    : salesDashboardData !== undefined
                    ? 'Doanh thu đã duyệt tháng này'
                    : 'Chưa có dữ liệu doanh thu'}
                </Text>
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={8} lg={6}>
          <Card className="skylux-card h-full" styles={{ body: { padding: 22 } }}>
            <div className="flex items-start gap-4">
              <span className="skylux-icon-bubble bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]">
                <FolderOpenOutlined />
              </span>
              <div>
                <Text className="text-sm text-[var(--color-text-muted)]">Hồ sơ đã xử lý</Text>
                <Statistic
                  value={processedDossiersActual}
                  styles={{
                    content: {
                      color: themeTokens.brand.primary[800],
                      fontSize: 27,
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    },
                  }}
                />
                <Text className="mt-3 block text-xs" style={{ color: themeTokens.brand.primary[700] }}>
                  {!canViewMyKpi && !canViewSalesDashboard
                    ? 'Tổng hồ sơ phụ trách'
                    : kpiSummary.dossierCount
                    ? `Chỉ tiêu: ${formatKpiMetricValue(
                        kpiSummary.dossierCount.target.metricCode,
                        kpiSummary.dossierCount.target.targetValue,
                        kpiSummary.dossierCount.target.metricMeta || {
                          unitLabel: 'hồ sơ',
                          valueFormat: KpiValueFormat.COUNT,
                        },
                      )}`
                    : canViewSalesDashboard
                    ? 'Hồ sơ đã duyệt trong tháng'
                    : 'Chưa thiết lập KPI'}
                </Text>
              </div>
            </div>
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={7}>
          <Card
            title="Cài đặt tài khoản"
            className="skylux-card h-full"
            styles={{ body: { padding: '8px 22px 20px' } }}
          >
            <div className="divide-y divide-slate-100">
              <button
                type="button"
                className="flex w-full items-center gap-4 py-5 text-left transition-colors hover:bg-slate-50"
                onClick={scrollToPassword}
              >
                <span className="skylux-icon-bubble h-11 w-11 bg-[var(--color-primary-soft)] text-lg text-[var(--color-primary-600)]">
                  <LockOutlined />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-slate-800">Đổi mật khẩu</span>
                  <span className="mt-1 block text-xs text-slate-500">Cập nhật mật khẩu tài khoản</span>
                </span>
                <KeyOutlined className="text-slate-400" />
              </button>
              <div className="flex items-center gap-4 py-5">
                <span className="skylux-icon-bubble h-11 w-11 bg-[var(--color-primary-soft)] text-lg text-[var(--color-primary-600)]">
                  <SafetyCertificateOutlined />
                </span>
                <div className="flex-1">
                  <div className="text-sm font-semibold text-slate-800">Bảo mật 2 lớp</div>
                  <div className="mt-1 text-xs text-slate-500">
                    Tính năng xác thực 2 lớp (TOTP) đang được phát triển
                  </div>
                </div>
                <Tag color="default">Sắp ra mắt</Tag>
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={9}>
          <Card
            ref={passwordSectionRef}
            title="Thông tin đăng nhập"
            className="skylux-card h-full"
            styles={{ body: { padding: '12px 22px 20px' } }}
          >
            <Form
              form={passwordForm}
              layout="vertical"
              requiredMark={false}
              onFinish={handleChangePassword}
            >
              <Form.Item label="Email đăng nhập">
                <Input value={profile?.email || ''} readOnly prefix={<UserOutlined />} />
              </Form.Item>
              <Form.Item
                name="currentPassword"
                label="Mật khẩu hiện tại"
                rules={[{ required: true, message: 'Vui lòng nhập mật khẩu hiện tại' }]}
              >
                <Input.Password
                  placeholder="Nhập mật khẩu hiện tại"
                  prefix={<LockOutlined />}
                />
              </Form.Item>
              <Form.Item
                name="newPassword"
                label="Mật khẩu mới"
                dependencies={['currentPassword']}
                rules={[
                  ...getStrongPasswordFormRules(true, 'Vui lòng nhập mật khẩu mới'),
                  ({ getFieldValue }) => ({
                    validator(_, value) {
                      if (!value || getFieldValue('currentPassword') !== value) {
                        return Promise.resolve();
                      }
                      return Promise.reject(
                        new Error('Mật khẩu mới không được trùng với mật khẩu hiện tại'),
                      );
                    },
                  }),
                ]}
              >
                <Input.Password
                  placeholder="Nhập mật khẩu mới"
                  prefix={<LockOutlined />}
                />
              </Form.Item>
              <Form.Item
                name="confirmPassword"
                label="Xác nhận mật khẩu mới"
                dependencies={['newPassword']}
                rules={[
                  { required: true, message: 'Vui lòng xác nhận mật khẩu mới' },
                  ({ getFieldValue }) => ({
                    validator(_, value) {
                      if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                      return Promise.reject(new Error('Mật khẩu xác nhận không khớp'));
                    },
                  }),
                ]}
              >
                <Input.Password
                  placeholder="Nhập lại mật khẩu mới"
                  prefix={<LockOutlined />}
                />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                block
                icon={<CheckOutlined />}
                className="skylux-primary-button"
                loading={changePasswordMutation.isPending}
              >
                Cập nhật mật khẩu
              </Button>
            </Form>
          </Card>
        </Col>

        <Col xs={24} lg={8}>
          <Card
            title="Cài đặt thông báo"
            className="skylux-card h-full"
            styles={{ body: { padding: '8px 22px 20px' } }}
          >
            <div className="space-y-1">
              {notificationSettingDefinitions.map(([key, title, description]) => (
                <div key={title} className="flex items-center gap-4 py-3">
                  <span className="skylux-icon-bubble h-10 w-10 bg-[var(--color-primary-soft)] text-base text-[var(--color-primary-600)]">
                    <SettingOutlined />
                  </span>
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-slate-800">{title}</div>
                    <div className="mt-1 text-xs text-slate-500">{description}</div>
                  </div>
                  <Switch
                    size="small"
                    checked={notificationSettings[key]}
                    loading={updateSettingsMutation.isPending}
                    onChange={(checked) =>
                      updateSettingsMutation.mutate({
                        [key]: checked,
                      } as UpdateUserSettingsPayload)
                    }
                    aria-label={title}
                  />
                </div>
              ))}
            </div>
            <Text className="mt-3 block text-xs text-slate-400">
              Các tùy chọn được lưu riêng theo từng tài khoản.
            </Text>
          </Card>
        </Col>
      </Row>

      <Card
        title="Lịch sử hoạt động gần đây"
        className="skylux-card"
        styles={{ body: { padding: 0 } }}
      >
        {dossierItems.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {dossierItems.map((dossier) => {
              const status = activityStatus(dossier.status);
              return (
                <div key={dossier.id} className="flex items-center gap-4 px-5 py-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]">
                    <FolderOpenOutlined />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-slate-700">
                      Cập nhật hồ sơ {getDisplayCode(dossier)}
                      {dossier.customer?.displayName ? ` - ${dossier.customer.displayName}` : ''}
                    </div>
                  </div>
                  <Text className="hidden text-xs text-slate-500 md:block">
                    {dayjs(dossier.updatedAt || dossier.createdAt).format('HH:mm  DD/MM/YYYY')}
                  </Text>
                  <Tag color={status.color}>{status.label}</Tag>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            Chưa có dữ liệu hoạt động gần đây.
          </div>
        )}
      </Card>

      <div className="py-1 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} SkyLux Travel. All rights reserved.
      </div>

      <Modal
        title="Chỉnh sửa hồ sơ cá nhân"
        open={isProfileEditing}
        onCancel={() => setIsProfileEditing(false)}
        onOk={handleUpdateProfile}
        okText="Lưu thay đổi"
        cancelText="Hủy"
        confirmLoading={updateProfileMutation.isPending}
        destroyOnHidden
      >
        <Form form={profileForm} layout="vertical" requiredMark={false} className="pt-3">
          <Form.Item
            name="fullName"
            label="Họ và tên"
            rules={[
              { required: true, message: 'Vui lòng nhập họ và tên' },
              { min: 2, message: 'Họ và tên tối thiểu 2 ký tự' },
            ]}
          >
            <Input placeholder="Nhập họ và tên" />
          </Form.Item>
          <Form.Item name="phone" label="Số điện thoại">
            <Input placeholder="Nhập số điện thoại" />
          </Form.Item>
          <Form.Item name="avatarUrl" label="Ảnh đại diện (URL)">
            <Input placeholder="Dán đường dẫn ảnh đại diện nếu có" />
          </Form.Item>
          <Text className="text-xs text-slate-500">
            Email, mã nhân viên, phòng ban và quyền truy cập do quản trị viên quản lý.
          </Text>
        </Form>
      </Modal>
    </div>
  );
}
