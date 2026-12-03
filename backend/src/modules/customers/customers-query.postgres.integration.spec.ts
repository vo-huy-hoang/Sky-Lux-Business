import {
  BadRequestException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import * as path from 'node:path';
import type { Server } from 'node:http';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CustomerType, DossierStatus, UserStatus } from '../../common/enums';
import { isolatedIntegrationDatabaseUrl } from '../../database/bootstrap/integration-test-database';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { Organization } from '../organizations/entities/organization.entity';
import { User } from '../users/entities/user.entity';
import { CustomerAccessPolicyService } from './customer-access-policy.service';
import { CustomerActivitiesService } from './customer-activities.service';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { QueryCustomerDto } from './dto/query-customer.dto';
import { CustomerContact } from './entities/customer-contact.entity';
import { Customer } from './entities/customer.entity';

const databaseUrl = isolatedIntegrationDatabaseUrl(
  'CUSTOMERS_TEST_DATABASE_URL',
  'skylux_customers_test',
);
const describeDatabase = databaseUrl ? describe : describe.skip;

describeDatabase('Customers query PostgreSQL integration', () => {
  jest.setTimeout(30000);

  let db: DataSource;
  let httpApp: INestApplication;
  let customersService: CustomersService;
  let customersController: CustomersController;

  let orgId: string;
  let otherOrgId: string;
  let salesAUser: CurrentUserPayload;
  let salesBUser: CurrentUserPayload;
  let ceoUser: CurrentUserPayload;

  beforeAll(async () => {
    if (!databaseUrl) {
      throw new Error('CUSTOMERS_TEST_DATABASE_URL is required.');
    }

    db = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      entities: [path.join(__dirname, '../../modules/**/*.entity{.ts,.js}')],
      migrations: [
        path.join(__dirname, '../../database/migrations/*{.ts,.js}'),
      ],
      migrationsRun: false,
      synchronize: false,
    });
    await db.initialize();
    if (await db.showMigrations()) {
      await db.runMigrations({ transaction: 'all' });
    }

    const moduleRef = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [
        CustomersService,
        CustomerAccessPolicyService,
        DossierAccessPolicyService,
        FinancialReadModelService,
        {
          provide: getRepositoryToken(Customer),
          useValue: db.getRepository(Customer),
        },
        {
          provide: getRepositoryToken(CustomerContact),
          useValue: db.getRepository(CustomerContact),
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: db.getRepository(Dossier),
        },
        {
          provide: getRepositoryToken(User),
          useValue: db.getRepository(User),
        },
        {
          provide: getRepositoryToken(Estimate),
          useValue: db.getRepository(Estimate),
        },
        {
          provide: getRepositoryToken(EstimateRevenueLine),
          useValue: db.getRepository(EstimateRevenueLine),
        },
        {
          provide: getRepositoryToken(EstimateCostLine),
          useValue: db.getRepository(EstimateCostLine),
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: CustomerActivitiesService,
          useValue: { findByCustomer: jest.fn() },
        },
      ],
    }).compile();

    customersService = moduleRef.get(CustomersService);
    customersController = moduleRef.get(CustomersController);

    httpApp = moduleRef.createNestApplication();
    httpApp.use(
      (req: { user?: CurrentUserPayload }, _res: unknown, next: () => void) => {
        req.user = ceoUser;
        next();
      },
    );
    httpApp.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await httpApp.init();
  });

  beforeEach(async () => {
    await db.query(
      'TRUNCATE TABLE dossiers, customer_contacts, customers, users, organizations RESTART IDENTITY CASCADE',
    );

    const orgRepo = db.getRepository(Organization);
    const userRepo = db.getRepository(User);

    const org = await orgRepo.save(
      orgRepo.create({
        code: 'ORG-TEST',
        name: 'Test Org',
        slug: 'org-test',
      }),
    );
    const otherOrg = await orgRepo.save(
      orgRepo.create({
        code: 'ORG-OTHER',
        name: 'Other Org',
        slug: 'org-other',
      }),
    );
    orgId = org.id;
    otherOrgId = otherOrg.id;

    const salesA = await userRepo.save(
      userRepo.create({
        organizationId: orgId,
        employeeCode: 'SALES-A',
        fullName: 'Sales A',
        email: 'sales-a@test.local',
        passwordHash: 'hash',
        status: UserStatus.ACTIVE,
      }),
    );
    const salesB = await userRepo.save(
      userRepo.create({
        organizationId: orgId,
        employeeCode: 'SALES-B',
        fullName: 'Sales B',
        email: 'sales-b@test.local',
        passwordHash: 'hash',
        status: UserStatus.ACTIVE,
      }),
    );
    const ceo = await userRepo.save(
      userRepo.create({
        organizationId: orgId,
        employeeCode: 'CEO-1',
        fullName: 'CEO Admin',
        email: 'ceo@test.local',
        passwordHash: 'hash',
        status: UserStatus.ACTIVE,
      }),
    );

    salesAUser = {
      id: salesA.id,
      organizationId: orgId,
      employeeCode: salesA.employeeCode,
      fullName: salesA.fullName,
      email: salesA.email,
      roles: ['SALES'],
      permissions: ['customer.manage', 'dossier.view.own'],
    };
    salesBUser = {
      id: salesB.id,
      organizationId: orgId,
      employeeCode: salesB.employeeCode,
      fullName: salesB.fullName,
      email: salesB.email,
      roles: ['SALES'],
      permissions: ['customer.manage', 'dossier.view.own'],
    };
    ceoUser = {
      id: ceo.id,
      organizationId: orgId,
      employeeCode: ceo.employeeCode,
      fullName: ceo.fullName,
      email: ceo.email,
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };
  });

  afterAll(async () => {
    if (httpApp) {
      await httpApp.close();
    }
    if (db?.isInitialized) {
      await db.destroy();
    }
  });

  it('computes ALL and OWN scoped summaries against real PostgreSQL enum values and orders newest first', async () => {
    const customerRepo = db.getRepository(Customer);
    const dossierRepo = db.getRepository(Dossier);

    const custOldIndividual = await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-001',
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'Old Individual (Sales A)',
        assignedSalesId: salesAUser.id,
        status: 'ACTIVE',
      }),
    );
    const custMidCompany = await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-002',
        customerType: CustomerType.COMPANY,
        displayName: 'Mid Company (Sales B, shared with A via dossier)',
        assignedSalesId: salesBUser.id,
        status: 'ACTIVE',
      }),
    );
    const custNewOrg = await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-003',
        customerType: CustomerType.ORGANIZATION,
        displayName: 'New Organization (Sales A, inactive)',
        assignedSalesId: salesAUser.id,
        status: 'INACTIVE',
      }),
    );
    const custSalesBOnly = await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-004',
        customerType: CustomerType.COMPANY,
        displayName: 'Sales B Private Company',
        assignedSalesId: salesBUser.id,
        status: 'ACTIVE',
      }),
    );
    await customerRepo.save(
      customerRepo.create({
        organizationId: otherOrgId,
        code: 'KH-OTHER',
        customerType: CustomerType.COMPANY,
        displayName: 'Other Org Company',
        status: 'ACTIVE',
      }),
    );

    // Deterministic timestamps for createdAt DESC ordering check (including tie on same timestamp)
    await db.query(`UPDATE customers SET created_at = $1 WHERE id = $2`, [
      '2026-12-01T08:00:00.000Z',
      custOldIndividual.id,
    ]);
    await db.query(`UPDATE customers SET created_at = $1 WHERE id = $2`, [
      '2026-12-02T08:00:00.000Z',
      custMidCompany.id,
    ]);
    await db.query(`UPDATE customers SET created_at = $1 WHERE id = $2`, [
      '2026-12-03T08:00:00.000Z',
      custNewOrg.id,
    ]);
    await db.query(`UPDATE customers SET created_at = $1 WHERE id = $2`, [
      '2026-12-03T09:00:00.000Z',
      custSalesBOnly.id,
    ]);

    // Link Sales A to custMidCompany via an active dossier, plus a soft-deleted dossier on custSalesBOnly
    await dossierRepo.save(
      dossierRepo.create({
        organizationId: orgId,
        code: 'DOS-A-SHARED',
        name: 'Shared Tour',
        customerId: custMidCompany.id,
        salesUserId: salesAUser.id,
        createdBy: salesAUser.id,
        status: DossierStatus.DRAFT,
      }),
    );
    await dossierRepo.save(
      dossierRepo.create({
        organizationId: orgId,
        code: 'DOS-B-SHARED',
        name: 'Sales B Tour on Shared',
        customerId: custMidCompany.id,
        salesUserId: salesBUser.id,
        createdBy: salesBUser.id,
        status: DossierStatus.DRAFT,
      }),
    );
    const deletedDossier = await dossierRepo.save(
      dossierRepo.create({
        organizationId: orgId,
        code: 'DOS-DELETED',
        name: 'Deleted Tour',
        customerId: custSalesBOnly.id,
        salesUserId: salesAUser.id,
        createdBy: salesAUser.id,
        status: DossierStatus.DRAFT,
      }),
    );
    await dossierRepo.softRemove(deletedDossier);

    // ALL scope (CEO_ADMIN)
    const ceoResult = await customersController.findAll(ceoUser, {
      page: 1,
      limit: 20,
    });
    expect(ceoResult.meta.total).toBe(4);
    expect(ceoResult.meta.summary).toEqual({
      total: 4,
      active: 3,
      business: 3, // 2 COMPANY + 1 ORGANIZATION
      individual: 1,
    });
    expect(ceoResult.data.map((c) => c.id)).toEqual([
      custSalesBOnly.id,
      custNewOrg.id,
      custMidCompany.id,
      custOldIndividual.id,
    ]);

    // OWN scope (SALES A)
    const salesAResult = await customersService.findAll(
      orgId,
      { page: 1, limit: 20 },
      salesAUser,
    );
    expect(salesAResult.meta.total).toBe(3);
    expect(salesAResult.meta.summary).toEqual({
      total: 3,
      active: 2,
      business: 2, // custMidCompany (COMPANY) + custNewOrg (ORGANIZATION)
      individual: 1,
    });
    expect(salesAResult.data.map((c) => c.id)).toEqual([
      custNewOrg.id,
      custMidCompany.id,
      custOldIndividual.id,
    ]);
    expect(
      salesAResult.data.find((c) => c.id === custMidCompany.id)?.dossierCount,
    ).toBe(1);
  });

  it('filters corporate customers (COMPANY + ORGANIZATION) via customerTypeGroup while preserving canonical customerType filter and id DESC tie-breaker', async () => {
    const customerRepo = db.getRepository(Customer);

    const tieOlderId = '00000000-0000-4000-8000-000000000001';
    const tieNewerId = '00000000-0000-4000-8000-000000000002';

    const companyTieLow = await customerRepo.save(
      customerRepo.create({
        id: tieOlderId,
        organizationId: orgId,
        code: 'KH-TIE-1',
        customerType: CustomerType.COMPANY,
        displayName: 'Company Tie Low ID',
        assignedSalesId: salesAUser.id,
        status: 'ACTIVE',
      }),
    );
    const orgTieHigh = await customerRepo.save(
      customerRepo.create({
        id: tieNewerId,
        organizationId: orgId,
        code: 'KH-TIE-2',
        customerType: CustomerType.ORGANIZATION,
        displayName: 'Org Tie High ID',
        assignedSalesId: salesAUser.id,
        status: 'ACTIVE',
      }),
    );
    const individual = await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-IND-1',
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'Individual Customer',
        assignedSalesId: salesAUser.id,
        status: 'ACTIVE',
      }),
    );

    const sameTimestamp = '2026-12-03T10:00:00.000Z';
    await db.query(
      `UPDATE customers SET created_at = $1 WHERE id IN ($2, $3)`,
      [sameTimestamp, companyTieLow.id, orgTieHigh.id],
    );
    await db.query(`UPDATE customers SET created_at = $1 WHERE id = $2`, [
      '2026-12-02T10:00:00.000Z',
      individual.id,
    ]);

    const corporateRes = await customersController.findAll(ceoUser, {
      page: 1,
      limit: 20,
      customerTypeGroup: 'CORPORATE',
    });
    expect(corporateRes.meta.total).toBe(2);
    expect(corporateRes.data.map((c) => c.id)).toEqual([
      orgTieHigh.id,
      companyTieLow.id,
    ]);

    const individualGroupRes = await customersController.findAll(ceoUser, {
      page: 1,
      limit: 20,
      customerTypeGroup: 'INDIVIDUAL',
    });
    expect(individualGroupRes.meta.total).toBe(1);
    expect(individualGroupRes.data.map((c) => c.id)).toEqual([individual.id]);

    const exactOrgRes = await customersController.findAll(ceoUser, {
      page: 1,
      limit: 20,
      customerType: CustomerType.ORGANIZATION,
    });
    expect(exactOrgRes.meta.total).toBe(1);
    expect(exactOrgRes.data.map((c) => c.id)).toEqual([orgTieHigh.id]);
  });

  it('validates QueryCustomerDto via ValidationPipe for corporate group and rejects BUSINESS', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    });

    const validGroup = await pipe.transform(
      { page: '1', limit: '20', customerTypeGroup: 'CORPORATE' },
      { type: 'query', metatype: QueryCustomerDto },
    );
    expect(validGroup).toMatchObject({
      page: 1,
      limit: 20,
      customerTypeGroup: 'CORPORATE',
    });

    const validCanonical = await pipe.transform(
      { customerType: CustomerType.ORGANIZATION },
      { type: 'query', metatype: QueryCustomerDto },
    );
    expect(validCanonical).toMatchObject({
      customerType: CustomerType.ORGANIZATION,
    });

    await expect(
      pipe.transform(
        { customerType: 'BUSINESS' },
        { type: 'query', metatype: QueryCustomerDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { customerTypeGroup: 'BUSINESS' },
        { type: 'query', metatype: QueryCustomerDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when conflicting customerType and customerTypeGroup are combined', async () => {
    await expect(
      customersService.findAll(
        orgId,
        {
          page: 1,
          limit: 20,
          customerType: CustomerType.INDIVIDUAL,
          customerTypeGroup: 'CORPORATE',
        },
        ceoUser,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      customersService.findAll(
        orgId,
        {
          page: 1,
          limit: 20,
          customerType: CustomerType.COMPANY,
          customerTypeGroup: 'INDIVIDUAL',
        },
        ceoUser,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('serves GET /customers over HTTP with ValidationPipe, corporate group filtering, newest-first ordering, and 400 rejections', async () => {
    const customerRepo = db.getRepository(Customer);

    const oldCompany = await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-HTTP-1',
        customerType: CustomerType.COMPANY,
        displayName: 'Old HTTP Company',
        assignedSalesId: salesAUser.id,
        status: 'ACTIVE',
      }),
    );
    const newOrg = await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-HTTP-2',
        customerType: CustomerType.ORGANIZATION,
        displayName: 'New HTTP Organization',
        assignedSalesId: salesAUser.id,
        status: 'ACTIVE',
      }),
    );
    await customerRepo.save(
      customerRepo.create({
        organizationId: orgId,
        code: 'KH-HTTP-3',
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'HTTP Individual',
        assignedSalesId: salesAUser.id,
        status: 'ACTIVE',
      }),
    );

    await db.query(`UPDATE customers SET created_at = $1 WHERE id = $2`, [
      '2026-12-01T08:00:00.000Z',
      oldCompany.id,
    ]);
    await db.query(`UPDATE customers SET created_at = $1 WHERE id = $2`, [
      '2026-12-03T08:00:00.000Z',
      newOrg.id,
    ]);

    const server = httpApp.getHttpServer() as Server;

    const corporateResponse = await request(server)
      .get('/customers?customerTypeGroup=CORPORATE')
      .expect(200);

    const body = corporateResponse.body as {
      data: Array<{ id: string; customerType: string }>;
      meta: { total: number };
    };
    expect(body.meta.total).toBe(2);
    expect(body.data.map((item) => item.id)).toEqual([
      newOrg.id,
      oldCompany.id,
    ]);
    expect(body.data.map((item) => item.customerType)).toEqual([
      CustomerType.ORGANIZATION,
      CustomerType.COMPANY,
    ]);

    await request(server).get('/customers?customerType=BUSINESS').expect(400);
    await request(server)
      .get('/customers?customerTypeGroup=BUSINESS')
      .expect(400);
    await request(server)
      .get('/customers?customerType=INDIVIDUAL&customerTypeGroup=CORPORATE')
      .expect(400);
  });
});
