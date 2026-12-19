import { BadRequestException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { UserStatus } from '../../common/enums';
import type { Customer } from '../customers/entities/customer.entity';
import type { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import type { User } from '../users/entities/user.entity';
import type { BusinessLine } from '../master-data/entities/business-line.entity';
import type { MarketType } from '../master-data/entities/market-type.entity';
import type { Dossier } from './entities/dossier.entity';

const ACTIVE_CATALOG_STATUS = 'ACTIVE';

export async function validateDossierCustomerReference(params: {
  user: CurrentUserPayload;
  customerId?: string | null;
  customerRepository?: Pick<Repository<Customer>, 'findOne'>;
  customerAccessPolicy?: CustomerAccessPolicyService;
  dossierRepository?: Repository<Dossier>;
}): Promise<void> {
  const {
    user,
    customerId,
    customerRepository,
    customerAccessPolicy,
    dossierRepository,
  } = params;
  if (
    !customerId ||
    !customerRepository ||
    typeof customerRepository.findOne !== 'function'
  ) {
    return;
  }

  const customer = await customerRepository.findOne({
    where: { id: customerId, organizationId: user.organizationId },
  });
  if (!customer) {
    throw new BadRequestException(
      'Khách hàng không tồn tại hoặc không thuộc tổ chức của bạn',
    );
  }

  if (customerAccessPolicy) {
    await customerAccessPolicy.assertCanAccessCustomerEntity(
      user,
      customer,
      customerId,
      dossierRepository,
    );
  }
}

export async function validateDossierUserReferences(params: {
  organizationId: string;
  userRepository?: Pick<Repository<User>, 'find'>;
  salesUserId?: string | null;
  operatorUserId?: string | null;
}): Promise<void> {
  const { organizationId, userRepository, salesUserId, operatorUserId } =
    params;
  if (!userRepository || typeof userRepository.find !== 'function') {
    return;
  }

  const userIds = [salesUserId, operatorUserId].filter(
    (id): id is string => typeof id === 'string' && id.length > 0,
  );
  const uniqueUserIds = [...new Set(userIds)];
  if (uniqueUserIds.length === 0) return;

  const users = await userRepository.find({
    where: uniqueUserIds.map((id) => ({ id, organizationId })),
    select: { id: true, status: true },
  });
  const byId = new Map(
    (users || []).map((candidate) => [candidate.id, candidate]),
  );
  for (const id of uniqueUserIds) {
    const candidate = byId.get(id);
    if (!candidate) {
      throw new BadRequestException(
        'Người phụ trách không tồn tại hoặc không thuộc tổ chức của bạn',
      );
    }
    if (
      candidate.status !== undefined &&
      candidate.status !== UserStatus.ACTIVE
    ) {
      throw new BadRequestException(
        'Người phụ trách đã bị khóa hoặc chưa được kích hoạt',
      );
    }
  }
}

export interface ValidatedDossierCatalogRefs {
  businessLine: BusinessLine | null;
  marketType: MarketType | null;
}

export async function validateDossierCatalogReferences(params: {
  businessLineId?: string | null;
  marketTypeId?: string | null;
  businessLineRepository?: Pick<Repository<BusinessLine>, 'findOne'>;
  marketTypeRepository?: Pick<Repository<MarketType>, 'findOne'>;
}): Promise<ValidatedDossierCatalogRefs> {
  const {
    businessLineId,
    marketTypeId,
    businessLineRepository,
    marketTypeRepository,
  } = params;

  let businessLine: BusinessLine | null = null;
  let marketType: MarketType | null = null;

  if (
    businessLineId &&
    businessLineRepository &&
    typeof businessLineRepository.findOne === 'function'
  ) {
    businessLine = await businessLineRepository.findOne({
      where: { id: businessLineId, status: ACTIVE_CATALOG_STATUS },
    });
    if (!businessLine) {
      throw new BadRequestException(
        'Loại hình dịch vụ (businessLineId) không tồn tại hoặc đã ngừng hoạt động',
      );
    }
  }

  if (
    marketTypeId &&
    marketTypeRepository &&
    typeof marketTypeRepository.findOne === 'function'
  ) {
    marketType = await marketTypeRepository.findOne({
      where: { id: marketTypeId, status: ACTIVE_CATALOG_STATUS },
    });
    if (!marketType) {
      throw new BadRequestException(
        'Thị trường (marketTypeId) không tồn tại hoặc đã ngừng hoạt động',
      );
    }
  }

  return { businessLine, marketType };
}

export function applySyncedCatalogSnapshotNames(
  target: {
    businessLineName?: string | null;
    marketTypeName?: string | null;
  },
  input: {
    businessLineId?: string | null;
    businessLineName?: string | null;
    marketTypeId?: string | null;
    marketTypeName?: string | null;
  },
  catalogRefs: ValidatedDossierCatalogRefs,
): void {
  if (
    input.businessLineId !== undefined &&
    input.businessLineName === undefined
  ) {
    if (catalogRefs.businessLine?.name) {
      target.businessLineName = catalogRefs.businessLine.name;
    } else if (input.businessLineId === null) {
      target.businessLineName = null;
    }
  }

  if (input.marketTypeId !== undefined && input.marketTypeName === undefined) {
    if (catalogRefs.marketType?.name) {
      target.marketTypeName = catalogRefs.marketType.name;
    } else if (input.marketTypeId === null) {
      target.marketTypeName = null;
    }
  }
}
