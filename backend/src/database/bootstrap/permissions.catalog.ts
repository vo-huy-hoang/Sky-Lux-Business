export interface PermissionDefinition {
  code: string;
  name: string;
  module: string;
}

/** Shared by the development seed and the production bootstrap CLI. */
export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  { code: 'user.view', name: 'Xem người dùng', module: 'USER' },
  { code: 'user.create', name: 'Tạo người dùng', module: 'USER' },
  { code: 'user.update', name: 'Sửa người dùng', module: 'USER' },
  { code: 'user.delete', name: 'Xóa người dùng', module: 'USER' },
  { code: 'user.manage', name: 'Quản lý người dùng', module: 'USER' },
  { code: 'role.manage', name: 'Quản lý vai trò & quyền', module: 'USER' },
  { code: 'department.view', name: 'Xem phòng ban', module: 'USER' },
  { code: 'department.manage', name: 'Quản lý phòng ban', module: 'USER' },
  { code: 'organization.manage', name: 'Quản lý tổ chức', module: 'ORGANIZATION' },
  { code: 'dossier.view.own', name: 'Xem hồ sơ cá nhân', module: 'DOSSIER' },
  { code: 'dossier.view.team', name: 'Xem hồ sơ phòng ban', module: 'DOSSIER' },
  { code: 'dossier.view.all', name: 'Xem toàn bộ hồ sơ', module: 'DOSSIER' },
  { code: 'dossier.create', name: 'Tạo hồ sơ', module: 'DOSSIER' },
  { code: 'dossier.update', name: 'Cập nhật hồ sơ', module: 'DOSSIER' },
  { code: 'dossier.delete', name: 'Xóa hồ sơ', module: 'DOSSIER' },
  { code: 'dossier.submit', name: 'Gửi duyệt hồ sơ', module: 'DOSSIER' },
  { code: 'dossier.approve', name: 'Phê duyệt hồ sơ', module: 'DOSSIER' },
  { code: 'dossier.lock', name: 'Khóa hồ sơ', module: 'DOSSIER' },
  { code: 'estimate.create', name: 'Tạo dự toán', module: 'ESTIMATE' },
  { code: 'estimate.update', name: 'Sửa dự toán', module: 'ESTIMATE' },
  { code: 'estimate.view', name: 'Xem dự toán', module: 'ESTIMATE' },
  { code: 'import.manage', name: 'Quản lý import Excel', module: 'IMPORT' },
  { code: 'document.view', name: 'Xem tài liệu hồ sơ', module: 'DOCUMENT' },
  { code: 'document.manage', name: 'Quản lý tài liệu hồ sơ', module: 'DOCUMENT' },
  { code: 'customer.view', name: 'Xem khách hàng', module: 'CUSTOMER' },
  { code: 'customer.edit', name: 'Thêm / sửa khách hàng', module: 'CUSTOMER' },
  { code: 'customer.delete', name: 'Xóa khách hàng', module: 'CUSTOMER' },
  { code: 'supplier.view', name: 'Xem nhà cung cấp', module: 'SUPPLIER' },
  { code: 'supplier.edit', name: 'Thêm / sửa nhà cung cấp', module: 'SUPPLIER' },
  { code: 'supplier.delete', name: 'Xóa nhà cung cấp', module: 'SUPPLIER' },
  { code: 'finance.view', name: 'Xem tài chính & công nợ', module: 'FINANCE' },
  { code: 'finance.manage', name: 'Quản lý thanh toán', module: 'FINANCE' },
  { code: 'report.view', name: 'Xem báo cáo', module: 'REPORT' },
  { code: 'report.view.team', name: 'Xem báo cáo phòng ban', module: 'REPORT' },
  { code: 'report.view.all', name: 'Xem toàn bộ báo cáo', module: 'REPORT' },
  { code: 'report.manage', name: 'Quản lý báo cáo đã lưu', module: 'REPORT' },
  { code: 'report.export', name: 'Xuất file báo cáo', module: 'REPORT' },
  { code: 'approval.view', name: 'Xem yêu cầu phê duyệt', module: 'DOSSIER' },
  { code: 'audit.view', name: 'Xem nhật ký kiểm toán', module: 'AUDIT' },
  { code: 'task.view', name: 'Xem công việc', module: 'TASK' },
  { code: 'task.manage', name: 'Quản lý công việc', module: 'TASK' },
  { code: 'chat.access', name: 'Sử dụng hệ thống chat', module: 'CHAT' },
  { code: 'kpi.view', name: 'Xem KPI cá nhân', module: 'KPI' },
  { code: 'kpi.view.team', name: 'Xem KPI phòng ban', module: 'KPI' },
  { code: 'kpi.view.all', name: 'Xem toàn bộ KPI', module: 'KPI' },
  { code: 'kpi.manage', name: 'Quản lý chỉ tiêu KPI', module: 'KPI' },
  { code: 'dashboard.sales', name: 'Xem Dashboard Sales', module: 'DASHBOARD' },
  { code: 'dashboard.operator', name: 'Xem Dashboard Operator', module: 'DASHBOARD' },
  { code: 'dashboard.ceo', name: 'Xem Dashboard CEO', module: 'DASHBOARD' },
  { code: 'master_data.view', name: 'Xem danh mục hệ thống', module: 'MASTER' },
  {
    code: 'trash.access',
    name: 'Truy cập thùng rác',
    module: 'TRASH',
  },
  {
    code: 'trash.users.view',
    name: 'Xem tài khoản người dùng đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.users.restore',
    name: 'Khôi phục tài khoản người dùng',
    module: 'TRASH',
  },
  {
    code: 'trash.customers.view',
    name: 'Xem khách hàng đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.customers.restore',
    name: 'Khôi phục khách hàng',
    module: 'TRASH',
  },
  {
    code: 'trash.contacts.view',
    name: 'Xem liên hệ đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.contacts.restore',
    name: 'Khôi phục liên hệ',
    module: 'TRASH',
  },
  {
    code: 'trash.suppliers.view',
    name: 'Xem nhà cung cấp đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.suppliers.restore',
    name: 'Khôi phục nhà cung cấp',
    module: 'TRASH',
  },
  {
    code: 'trash.departments.view',
    name: 'Xem phòng ban đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.departments.restore',
    name: 'Khôi phục phòng ban',
    module: 'TRASH',
  },
  {
    code: 'trash.organizations.view',
    name: 'Xem doanh nghiệp đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.organizations.restore',
    name: 'Khôi phục doanh nghiệp',
    module: 'TRASH',
  },
  {
    code: 'trash.tasks.view',
    name: 'Xem công việc đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.tasks.restore',
    name: 'Khôi phục công việc',
    module: 'TRASH',
  },
  {
    code: 'trash.documents.view',
    name: 'Xem tài liệu đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.documents.restore',
    name: 'Khôi phục tài liệu',
    module: 'TRASH',
  },
  {
    code: 'trash.attachments.view',
    name: 'Xem tệp đính kèm đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.attachments.restore',
    name: 'Khôi phục tệp đính kèm',
    module: 'TRASH',
  },
  {
    code: 'trash.reports.view',
    name: 'Xem báo cáo đã lưu bị xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.reports.restore',
    name: 'Khôi phục báo cáo đã lưu',
    module: 'TRASH',
  },
  {
    code: 'trash.estimates.view',
    name: 'Xem dự toán đã xóa',
    module: 'TRASH',
  },
  {
    code: 'trash.estimates.restore',
    name: 'Khôi phục dự toán',
    module: 'TRASH',
  },
];

const duplicateCodes = PERMISSION_CATALOG.map(({ code }) => code).filter(
  (code, index, codes) => codes.indexOf(code) !== index,
);
if (duplicateCodes.length) {
  throw new Error(`Duplicate permission codes in catalog: ${duplicateCodes.join(', ')}`);
}
