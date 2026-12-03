import { ForbiddenException } from '@nestjs/common';
import {
  Brackets,
  DeepPartial,
  DeleteResult,
  EntityManager,
  EntityMetadata,
  EntityTarget,
  FindManyOptions,
  FindOneOptions,
  FindOptionsWhere,
  InsertResult,
  ObjectLiteral,
  QueryRunner,
  Repository,
  SaveOptions,
  SelectQueryBuilder,
  UpdateResult,
} from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { TenantContext } from './tenant-context';

/**
 * TenantScopedRepository wraps TypeORM Repository<T> to enforce tenant isolation
 * automatically at the persistence seam.
 *
 * Guarantees:
 * 1. Reads (find, findOne, findOneBy, findAndCount, count, createQueryBuilder):
 *    - Automatically injects `organizationId = TenantContext.getOrganizationId()`
 *      when caller omits explicit tenant filters.
 *    - Immediately throws ForbiddenException if caller attempts cross-tenant reads.
 * 2. Writes (save, create, insert, update, delete, softDelete, softRemove, remove):
 *    - Automatically assigns `organizationId = TenantContext.getOrganizationId()`.
 *    - Immediately throws ForbiddenException if caller attempts cross-tenant mutations.
 * 3. System bypass:
 *    - When running outside TenantContext (e.g. CLI, seeds, unscoped migrations),
 *      queries execute transparently without injecting filters unless explicit.
 *    - Provides .unscoped() and .rawRepository for explicit system escape hatches.
 */
export class TenantScopedRepository<T extends ObjectLiteral> {
  constructor(
    public readonly raw: Repository<T>,
    public readonly tenantKey: string = 'organizationId',
  ) {
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (prop in target) {
          return Reflect.get(target, prop, receiver);
        }
        const rawValue = Reflect.get(target.raw, prop);
        if (typeof rawValue === 'function') {
          return rawValue.bind(target.raw);
        }
        return rawValue;
      },
    });
  }

  get rawRepository(): Repository<T> {
    return this.raw;
  }

  get manager(): EntityManager {
    return this.raw.manager;
  }

  get metadata(): EntityMetadata {
    return this.raw.metadata;
  }

  get target(): EntityTarget<T> {
    return this.raw.target;
  }

  unscoped(): Repository<T> {
    return this.raw;
  }

  private scopeWhere<
    W extends FindOptionsWhere<T> | FindOptionsWhere<T>[] | undefined,
  >(where: W): W {
    const contextOrgId = TenantContext.getOrganizationId();
    if (!contextOrgId) {
      return where;
    }

    const scopeCondition = (cond: FindOptionsWhere<T>): FindOptionsWhere<T> => {
      if (!cond || typeof cond !== 'object') {
        return { [this.tenantKey]: contextOrgId } as FindOptionsWhere<T>;
      }
      const explicitOrgId = (cond as Record<string, any>)[this.tenantKey];
      if (
        explicitOrgId !== undefined &&
        explicitOrgId !== null &&
        explicitOrgId !== contextOrgId
      ) {
        throw new ForbiddenException(
          `Cross-tenant access blocked by persistence seam: context=${contextOrgId}, requested=${explicitOrgId}`,
        );
      }
      return {
        ...cond,
        [this.tenantKey]: contextOrgId,
      };
    };

    if (!where) {
      return { [this.tenantKey]: contextOrgId } as W;
    }

    if (Array.isArray(where)) {
      return where.map((cond) => scopeCondition(cond)) as W;
    }

    return scopeCondition(where) as W;
  }

  private checkAndAssignTenant(entity: any, contextOrgId: string): void {
    if (!entity || typeof entity !== 'object') return;
    const explicitOrgId = entity[this.tenantKey];
    if (
      explicitOrgId !== undefined &&
      explicitOrgId !== null &&
      explicitOrgId !== contextOrgId
    ) {
      throw new ForbiddenException(
        `Cross-tenant write blocked by persistence seam: context=${contextOrgId}, requested=${explicitOrgId}`,
      );
    }
    entity[this.tenantKey] = contextOrgId;
  }

  private scopeCriteria(criteria: any, contextOrgId: string): any {
    if (criteria === undefined || criteria === null) {
      return { [this.tenantKey]: contextOrgId };
    }
    if (typeof criteria === 'string' || typeof criteria === 'number') {
      return { id: criteria, [this.tenantKey]: contextOrgId };
    }
    if (Array.isArray(criteria)) {
      return criteria.map((c) => this.scopeCriteria(c, contextOrgId));
    }
    if (typeof criteria === 'object') {
      const explicitOrgId = criteria[this.tenantKey];
      if (
        explicitOrgId !== undefined &&
        explicitOrgId !== null &&
        explicitOrgId !== contextOrgId
      ) {
        throw new ForbiddenException(
          `Cross-tenant mutation criteria blocked by persistence seam: context=${contextOrgId}, requested=${explicitOrgId}`,
        );
      }
      return { ...criteria, [this.tenantKey]: contextOrgId };
    }
    return criteria;
  }

  async find(options?: FindManyOptions<T>): Promise<T[]> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (!contextOrgId && !options) {
      return this.raw.find();
    }
    const scopedOptions = {
      ...options,
      where: this.scopeWhere(options?.where),
    };
    return this.raw.find(scopedOptions);
  }

  async findOne(options: FindOneOptions<T>): Promise<T | null> {
    const scopedOptions = {
      ...options,
      where: this.scopeWhere(options.where),
    };
    return this.raw.findOne(scopedOptions);
  }

  async findOneBy(
    where: FindOptionsWhere<T> | FindOptionsWhere<T>[],
  ): Promise<T | null> {
    return this.raw.findOneBy(this.scopeWhere(where) as any);
  }

  async findBy(
    where: FindOptionsWhere<T> | FindOptionsWhere<T>[],
  ): Promise<T[]> {
    return this.raw.findBy(this.scopeWhere(where) as any);
  }

  async countBy(
    where: FindOptionsWhere<T> | FindOptionsWhere<T>[],
  ): Promise<number> {
    return this.raw.countBy(this.scopeWhere(where) as any);
  }

  async exist(options?: FindManyOptions<T>): Promise<boolean> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (!contextOrgId && !options) {
      return (this.raw as any).exist ? (this.raw as any).exist() : false;
    }
    const scopedOptions = {
      ...options,
      where: this.scopeWhere(options?.where),
    };
    return (this.raw as any).exist ? (this.raw as any).exist(scopedOptions) : false;
  }

  async findAndCount(options?: FindManyOptions<T>): Promise<[T[], number]> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (!contextOrgId && !options) {
      return this.raw.findAndCount();
    }
    const scopedOptions = {
      ...options,
      where: this.scopeWhere(options?.where),
    };
    return this.raw.findAndCount(scopedOptions);
  }

  async count(options?: FindManyOptions<T>): Promise<number> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (!contextOrgId && !options) {
      return this.raw.count();
    }
    const scopedOptions = {
      ...options,
      where: this.scopeWhere(options?.where),
    };
    return this.raw.count(scopedOptions);
  }

  create(entityLike?: DeepPartial<T>): T;
  create(entityLikes: DeepPartial<T>[]): T[];
  create(entityLike?: DeepPartial<T> | DeepPartial<T>[]): T | T[] {
    const contextOrgId = TenantContext.getOrganizationId();
    if (contextOrgId && entityLike) {
      if (Array.isArray(entityLike)) {
        entityLike.forEach((e) => this.checkAndAssignTenant(e, contextOrgId));
      } else {
        this.checkAndAssignTenant(entityLike, contextOrgId);
      }
    }
    return entityLike !== undefined
      ? this.raw.create(entityLike as any)
      : this.raw.create();
  }

  async save<E extends DeepPartial<T>>(
    entity: E,
    options?: SaveOptions,
  ): Promise<E & T>;
  async save<E extends DeepPartial<T>>(
    entities: E[],
    options?: SaveOptions,
  ): Promise<(E & T)[]>;
  async save<E extends DeepPartial<T>>(
    entityOrEntities: E | E[],
    options?: SaveOptions,
  ): Promise<(E & T) | (E & T)[]> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (contextOrgId) {
      if (Array.isArray(entityOrEntities)) {
        entityOrEntities.forEach((e) =>
          this.checkAndAssignTenant(e, contextOrgId),
        );
      } else {
        this.checkAndAssignTenant(entityOrEntities, contextOrgId);
      }
    }
    return (options !== undefined
      ? this.raw.save(entityOrEntities as any, options)
      : this.raw.save(entityOrEntities as any)) as any;
  }

  async insert(
    entity: QueryDeepPartialEntity<T> | QueryDeepPartialEntity<T>[],
  ): Promise<InsertResult> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (contextOrgId) {
      if (Array.isArray(entity)) {
        entity.forEach((e) => this.checkAndAssignTenant(e, contextOrgId));
      } else {
        this.checkAndAssignTenant(entity, contextOrgId);
      }
    }
    return this.raw.insert(entity);
  }

  async update(
    criteria: any,
    partialEntity: QueryDeepPartialEntity<T>,
  ): Promise<UpdateResult> {
    const contextOrgId = TenantContext.getOrganizationId();
    let scopedCriteria = criteria;
    if (contextOrgId) {
      this.checkAndAssignTenant(partialEntity, contextOrgId);
      scopedCriteria = this.scopeCriteria(criteria, contextOrgId);
    }
    return this.raw.update(scopedCriteria, partialEntity);
  }

  async delete(criteria: any): Promise<DeleteResult> {
    const contextOrgId = TenantContext.getOrganizationId();
    const scopedCriteria = contextOrgId
      ? this.scopeCriteria(criteria, contextOrgId)
      : criteria;
    return this.raw.delete(scopedCriteria);
  }

  async softDelete(criteria: any): Promise<UpdateResult> {
    const contextOrgId = TenantContext.getOrganizationId();
    const scopedCriteria = contextOrgId
      ? this.scopeCriteria(criteria, contextOrgId)
      : criteria;
    return this.raw.softDelete(scopedCriteria);
  }

  async restore(criteria: any): Promise<UpdateResult> {
    const contextOrgId = TenantContext.getOrganizationId();
    const scopedCriteria = contextOrgId
      ? this.scopeCriteria(criteria, contextOrgId)
      : criteria;
    return this.raw.restore(scopedCriteria);
  }

  async softRemove<E extends DeepPartial<T>>(
    entity: E,
    options?: SaveOptions,
  ): Promise<E>;
  async softRemove<E extends DeepPartial<T>>(
    entities: E[],
    options?: SaveOptions,
  ): Promise<E[]>;
  async softRemove<E extends DeepPartial<T>>(
    entityOrEntities: E | E[],
    options?: SaveOptions,
  ): Promise<E | E[]> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (contextOrgId) {
      if (Array.isArray(entityOrEntities)) {
        entityOrEntities.forEach((e) =>
          this.checkAndAssignTenant(e, contextOrgId),
        );
      } else {
        this.checkAndAssignTenant(entityOrEntities, contextOrgId);
      }
    }
    return (options !== undefined
      ? this.raw.softRemove(entityOrEntities as any, options)
      : this.raw.softRemove(entityOrEntities as any)) as any;
  }

  async remove<E extends DeepPartial<T>>(
    entity: E,
    options?: SaveOptions,
  ): Promise<E>;
  async remove<E extends DeepPartial<T>>(
    entities: E[],
    options?: SaveOptions,
  ): Promise<E[]>;
  async remove<E extends DeepPartial<T>>(
    entityOrEntities: E | E[],
    options?: SaveOptions,
  ): Promise<E | E[]> {
    const contextOrgId = TenantContext.getOrganizationId();
    if (contextOrgId) {
      if (Array.isArray(entityOrEntities)) {
        entityOrEntities.forEach((e) =>
          this.checkAndAssignTenant(e, contextOrgId),
        );
      } else {
        this.checkAndAssignTenant(entityOrEntities, contextOrgId);
      }
    }
    return (options !== undefined
      ? this.raw.remove(entityOrEntities as any, options)
      : this.raw.remove(entityOrEntities as any)) as any;
  }

  createQueryBuilder(
    alias?: string,
    queryRunner?: QueryRunner,
  ): SelectQueryBuilder<T> {
    const qb = queryRunner
      ? this.raw.createQueryBuilder(alias, queryRunner)
      : alias !== undefined
        ? this.raw.createQueryBuilder(alias)
        : this.raw.createQueryBuilder();
    const contextOrgId = TenantContext.getOrganizationId();
    if (!contextOrgId) {
      return qb;
    }

    const effectiveAlias = alias || qb.alias || 'entity';
    const tenantParam = `__tenant_${effectiveAlias}_${this.tenantKey}`;
    qb.andWhere(`${effectiveAlias}.${this.tenantKey} = :${tenantParam}`, {
      [tenantParam]: contextOrgId,
    });

    const origWhere = qb.where.bind(qb);
    qb.where = (where: any, parameters?: any) => {
      origWhere(where, parameters);
      qb.andWhere(`${effectiveAlias}.${this.tenantKey} = :${tenantParam}`, {
        [tenantParam]: contextOrgId,
      });
      return qb;
    };

    const origOrWhere = qb.orWhere.bind(qb);
    qb.orWhere = (where: any, parameters?: any) => {
      if (parameters && typeof parameters === 'object') {
        const explicitOrgId =
          parameters[this.tenantKey] ?? parameters.organizationId;
        if (
          explicitOrgId !== undefined &&
          explicitOrgId !== null &&
          explicitOrgId !== contextOrgId
        ) {
          throw new ForbiddenException(
            `Cross-tenant query parameters blocked by persistence seam: context=${contextOrgId}, requested=${explicitOrgId}`,
          );
        }
      }
      // Wrap disjunction so tenant isolation is strictly preserved
      qb.andWhere(
        new Brackets((subQb) => {
          subQb.where(where, parameters);
        }),
      );
      qb.andWhere(`${effectiveAlias}.${this.tenantKey} = :${tenantParam}`, {
        [tenantParam]: contextOrgId,
      });
      return qb;
    };

    const origSetParameters = qb.setParameters.bind(qb);
    qb.setParameters = (parameters: any) => {
      if (parameters && typeof parameters === 'object') {
        const explicitOrgId =
          parameters[this.tenantKey] ?? parameters.organizationId;
        if (
          explicitOrgId !== undefined &&
          explicitOrgId !== null &&
          explicitOrgId !== contextOrgId
        ) {
          throw new ForbiddenException(
            `Cross-tenant query parameters blocked by persistence seam: context=${contextOrgId}, requested=${explicitOrgId}`,
          );
        }
      }
      return origSetParameters(parameters);
    };

    return qb;
  }
}

export type TenantScopedRepositoryType<T extends ObjectLiteral> =
  TenantScopedRepository<T> & Repository<T>;

export function createTenantScopedRepository<T extends ObjectLiteral>(
  repository: Repository<T>,
  tenantKey = 'organizationId',
): TenantScopedRepositoryType<T> {
  if (repository instanceof TenantScopedRepository) {
    return repository as unknown as TenantScopedRepositoryType<T>;
  }
  return new TenantScopedRepository<T>(
    repository,
    tenantKey,
  ) as unknown as TenantScopedRepositoryType<T>;
}
