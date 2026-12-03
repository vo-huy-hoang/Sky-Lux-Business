import type {
  EntityManager,
  ObjectLiteral,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { validateUploadFile } from '../../shared/storage/file-validation.util';

export type MockSelectQueryBuilder<T extends ObjectLiteral = ObjectLiteral> = {
  alias: string;
  select: jest.Mock;
  addSelect: jest.Mock;
  leftJoin: jest.Mock;
  leftJoinAndSelect: jest.Mock;
  innerJoin: jest.Mock;
  innerJoinAndSelect: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  orWhere: jest.Mock;
  setParameters: jest.Mock;
  groupBy: jest.Mock;
  addGroupBy: jest.Mock;
  orderBy: jest.Mock;
  addOrderBy: jest.Mock;
  skip: jest.Mock;
  take: jest.Mock;
  offset: jest.Mock;
  limit: jest.Mock;
  withDeleted: jest.Mock;
  setLock: jest.Mock;
  getOne: jest.Mock;
  getMany: jest.Mock;
  getManyAndCount: jest.Mock;
  getRawOne: jest.Mock;
  getRawMany: jest.Mock;
  execute: jest.Mock;
} & Partial<SelectQueryBuilder<T>>;

/**
 * Faithful TypeORM SelectQueryBuilder adapter for unit/integration specs.
 */
export function createMockSelectQueryBuilder<
  T extends ObjectLiteral = ObjectLiteral,
>(
  overrides: Partial<Record<keyof MockSelectQueryBuilder<T>, any>> = {},
): MockSelectQueryBuilder<T> {
  const qb: any = {
    alias: overrides.alias ?? 'entity',
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    innerJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orWhere: jest.fn().mockReturnThis(),
    setParameters: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    addGroupBy: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    withDeleted: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(null),
    getMany: jest.fn().mockResolvedValue([]),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    getRawOne: jest.fn().mockResolvedValue(null),
    getRawMany: jest.fn().mockResolvedValue([]),
    execute: jest.fn().mockResolvedValue({ affected: 0 }),
  };

  Object.assign(qb, overrides);
  return qb;
}

/**
 * Faithful TypeORM Repository adapter for unit/integration specs.
 */
export function createMockRepository<T extends ObjectLiteral = ObjectLiteral>(
  overrides: Record<string, any> = {},
): Repository<T> & Record<string, jest.Mock | any> {
  const defaultQb = createMockSelectQueryBuilder<T>();
  const repo: any = {
    createQueryBuilder: jest.fn(() => defaultQb),
    findOne: jest.fn().mockResolvedValue(null),
    findOneBy: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    findBy: jest.fn().mockResolvedValue([]),
    findAndCount: jest.fn().mockResolvedValue([[], 0]),
    count: jest.fn().mockResolvedValue(0),
    countBy: jest.fn().mockResolvedValue(0),
    create: jest.fn((dto: any) => dto),
    save: jest.fn(async (entity: any) =>
      entity && typeof entity === 'object' && !entity.id
        ? { id: 'saved-entity-id', ...entity }
        : entity,
    ),
    insert: jest.fn().mockResolvedValue({ identifiers: [{ id: 'inserted-id' }] }),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    softDelete: jest.fn().mockResolvedValue({ affected: 1 }),
    softRemove: jest.fn(async (entity: any) => entity),
    remove: jest.fn(async (entity: any) => entity),
    recover: jest.fn(async (entity: any) => entity),
    restore: jest.fn().mockResolvedValue({ affected: 1 }),
    manager: {
      transaction: jest.fn(async (cb: any) => cb(repo)),
    },
  };

  Object.assign(repo, overrides);
  return repo;
}

/**
 * Faithful TypeORM EntityManager adapter for transaction & bootstrap specs.
 */
export function createMockEntityManager(
  overrides: Record<string, any> = {},
): EntityManager & Record<string, jest.Mock | any> {
  let seq = 0;
  const defaultRepo = createMockRepository();
  const manager: any = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((_entity: any, data: any) => ({ ...data })),
    save: jest.fn(async (entityClass: any, data?: any) => {
      const target = data !== undefined ? data : entityClass;
      if (Array.isArray(target)) {
        return target.map((item) =>
          item && typeof item === 'object' && !item.id
            ? { id: `saved-${++seq}`, ...item }
            : item,
        );
      }
      if (target && typeof target === 'object' && !target.id) {
        const prefix =
          typeof entityClass?.name === 'string'
            ? entityClass.name.toLowerCase()
            : 'entity';
        return { id: `${prefix}-${++seq}`, ...target };
      }
      return target;
    }),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    softRemove: jest.fn(async (_target: any, entity?: any) => entity ?? _target),
    recover: jest.fn(async (_target: any, entity?: any) => entity ?? _target),
    createQueryBuilder: jest.fn(() => createMockSelectQueryBuilder()),
    getRepository: jest.fn(() => defaultRepo),
    transaction: jest.fn(async (cb: any) => cb(manager)),
  };

  Object.assign(manager, overrides);
  return manager;
}

/**
 * Faithful StorageService adapter including validateUpload backed by validateUploadFile.
 */
export function createMockStorageService(overrides: Record<string, any> = {}) {
  return {
    validateUpload: jest.fn((file: Express.Multer.File, purpose: any) =>
      validateUploadFile(file, purpose),
    ),
    uploadFile: jest.fn(),
    getSignedDownloadUrl: jest.fn(),
    deleteFile: jest.fn(),
    verifyDownloadToken: jest.fn(),
    ...overrides,
  };
}
