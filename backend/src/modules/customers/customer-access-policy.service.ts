import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  ObjectLiteral,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { Customer } from './entities/customer.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';

export type CustomerVisibilityScope = 'ALL' | 'OWN';

/**
 * Centralized domain policy seam controlling tenant + role-scoped customer access.
 */
@Injectable()
export class CustomerAccessPolicyService {
  constructor(
    @Optional()
    @InjectRepository(Customer)
    private readonly customerRepository?: Repository<Customer>,
    @Optional()
    @InjectRepository(Dossier)
    private readonly dossierRepository?: Repository<Dossier>,
  ) {}

  /**
   * Executive, admin, and operations roles (or explicit global customer capabilities)
   * can view all customers within their organization.
   */
  hasViewAllCustomers(user: CurrentUserPayload): boolean {
    const roles = user.roles || [];
    const permissions = user.permissions || [];
    return (
      roles.includes('SUPER_ADMIN') ||
      roles.includes('CEO_ADMIN') ||
      roles.includes('DIRECTOR') ||
      roles.includes('ADMIN') ||
      roles.includes('OPERATOR') ||
      permissions.includes('*') ||
      permissions.includes('customer.manage.all') ||
      permissions.includes('customer.view.all')
    );
  }

  private hasOwnCustomerAccess(user: CurrentUserPayload): boolean {
    const roles = user.roles || [];
    const permissions = user.permissions || [];
    return (
      roles.includes('SALES') ||
      permissions.includes('customer.edit') ||
      permissions.includes('customer.manage') ||
      permissions.includes('customer.view')
    );
  }

  resolveVisibilityScope(user: CurrentUserPayload): CustomerVisibilityScope {
    return this.hasViewAllCustomers(user) ? 'ALL' : 'OWN';
  }

  /**
   * Filters a customer query builder to records visible to the caller:
   * - ALL: every customer within organizationId
   * - OWN: customers assigned to caller OR linked to an active non-deleted dossier owned/created by caller
   */
  applyVisibilityScope<T extends ObjectLiteral>(
    queryBuilder: SelectQueryBuilder<T>,
    customerAlias: string,
    user?: CurrentUserPayload,
  ): SelectQueryBuilder<T> {
    if (!user || this.hasViewAllCustomers(user)) {
      return queryBuilder;
    }

    if (!this.hasOwnCustomerAccess(user)) {
      queryBuilder.andWhere('1 = 0');
      return queryBuilder;
    }

    queryBuilder.andWhere(
      `(${customerAlias}.assignedSalesId = :scopedSalesUserId OR EXISTS (
        SELECT 1
        FROM dossiers d
        WHERE d.customer_id = ${customerAlias}.id
          AND d.organization_id = :scopedOrgId
          AND d.deleted_at IS NULL
          AND (d.sales_user_id = :scopedSalesUserId OR d.created_by = :scopedSalesUserId)
      ))`,
      {
        scopedSalesUserId: user.id,
        scopedOrgId: user.organizationId,
      },
    );

    return queryBuilder;
  }

  /**
   * Anti-enumeration access check for single-customer reads, mutations, contacts,
   * dossiers, and activity timelines. Throws 404 NotFoundException if the customer
   * does not exist in the caller's organization or falls outside OWN visibility scope.
   */
  async assertCanAccessCustomer(
    user: CurrentUserPayload,
    customerId: string,
    options?: { relations?: FindOptionsRelations<Customer> },
  ): Promise<Customer> {
    if (!this.customerRepository) {
      throw new Error('CustomerRepository is not configured on CustomerAccessPolicyService');
    }

    const customer = await this.customerRepository.findOne({
      where: { id: customerId, organizationId: user.organizationId },
      ...(options?.relations ? { relations: options.relations } : {}),
    });

    return this.assertCanAccessCustomerEntity(user, customer, customerId);
  }

  /**
   * Verifies tenant + ownership visibility on an already-loaded Customer entity
   * (avoiding extra Customer SELECT queries inside transactional FK checks).
   */
  async assertCanAccessCustomerEntity(
    user: CurrentUserPayload,
    customer: Customer | null | undefined,
    customerId: string,
    overrideDossierRepository?: Repository<Dossier>,
  ): Promise<Customer> {
    const notFoundMessage = `Không tìm thấy khách hàng với ID "${customerId}" trong doanh nghiệp của bạn`;

    if (!customer || customer.organizationId !== user.organizationId) {
      throw new NotFoundException(notFoundMessage);
    }

    if (this.hasViewAllCustomers(user)) {
      return customer;
    }

    if (!this.hasOwnCustomerAccess(user)) {
      throw new NotFoundException(notFoundMessage);
    }

    if (customer.assignedSalesId === user.id) {
      return customer;
    }

    const dossierRepo = overrideDossierRepository ?? this.dossierRepository;
    if (!dossierRepo || typeof dossierRepo.createQueryBuilder !== 'function') {
      throw new NotFoundException(notFoundMessage);
    }

    const linkedDossier = await dossierRepo
      .createQueryBuilder('dossier')
      .select('dossier.id')
      .where('dossier.organizationId = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('dossier.customerId = :customerId', {
        customerId: customer.id,
      })
      .andWhere('dossier.deletedAt IS NULL')
      .andWhere(
        '(dossier.salesUserId = :userId OR dossier.createdBy = :userId)',
        { userId: user.id },
      )
      .getOne();

    if (!linkedDossier) {
      throw new NotFoundException(notFoundMessage);
    }

    return customer;
  }
}
