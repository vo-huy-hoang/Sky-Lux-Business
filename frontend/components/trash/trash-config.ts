import { queryKeys } from '@/lib/query-keys';
import type { TrashEntityType, TrashItem } from '@/types/trash';

export const TRASH_ENTITY_LABELS: Record<TrashEntityType, string> = {
  users: 'Người dùng',
  customers: 'Khách hàng',
  contacts: 'Liên hệ KH',
  suppliers: 'Nhà cung cấp',
  departments: 'Phòng ban',
  organizations: 'Doanh nghiệp',
  tasks: 'Công việc',
  documents: 'Tài liệu',
  attachments: 'Tệp đính kèm',
  reports: 'Báo cáo đã lưu',
  estimates: 'Dự toán / Báo giá',
};

const HIDDEN_TRASH_UI_ENTITIES = new Set<TrashEntityType>([
  'departments',
  'estimates',
]);

export const TRASH_ENTITIES = (
  Object.keys(TRASH_ENTITY_LABELS) as TrashEntityType[]
).filter((entity) => !HIDDEN_TRASH_UI_ENTITIES.has(entity));

const ENTITY_INVALIDATION_KEYS: Record<
  TrashEntityType,
  readonly (readonly unknown[])[]
> = {
  users: [queryKeys.users.all],
  customers: [queryKeys.customers.all],
  contacts: [queryKeys.customers.all],
  suppliers: [queryKeys.suppliers.all],
  departments: [['departments'], queryKeys.users.all],
  organizations: [queryKeys.organizations.all],
  tasks: [queryKeys.tasks.all],
  documents: [
    queryKeys.documents.all,
    queryKeys.dossiers.all,
    queryKeys.estimates.all,
  ],
  attachments: [queryKeys.documents.all, queryKeys.dossiers.all, queryKeys.tasks.all],
  reports: [queryKeys.reports.all],
  estimates: [queryKeys.estimates.all, queryKeys.dossiers.all],
};

export function getTrashEntityInvalidationKeys(
  entity: TrashEntityType,
): readonly (readonly unknown[])[] {
  return ENTITY_INVALIDATION_KEYS[entity];
}

export interface TrashParentShortcut {
  kind: 'route' | 'tab';
  label: string;
  href?: string;
  entityTab?: TrashEntityType;
}

export function getTrashParentShortcut(
  item: TrashItem,
  currentEntity?: TrashEntityType,
): TrashParentShortcut | null {
  if (item.canRestore || !item.parentArchivedEntity) return null;

  if (item.parentArchivedEntity === 'dossiers') {
    return {
      kind: 'route',
      label: 'Mở Thùng rác Hồ sơ',
      href: '/dossiers?tab=archived',
    };
  }

  if (item.parentArchivedEntity !== currentEntity) {
    const label = TRASH_ENTITY_LABELS[item.parentArchivedEntity];
    if (label) {
      return {
        kind: 'tab',
        label: `Mở ${label}`,
        entityTab: item.parentArchivedEntity,
      };
    }
  }

  return null;
}
