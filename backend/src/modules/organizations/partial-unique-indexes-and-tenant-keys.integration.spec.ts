import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource, Repository, IsNull } from 'typeorm';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';
import { Organization } from './entities/organization.entity';
import { OrganizationSetting } from './entities/organization-setting.entity';
import { Role } from '../roles/entities/role.entity';
import { RolePermission } from '../permissions/entities/role-permission.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Department } from '../departments/entities/department.entity';
import { User } from '../users/entities/user.entity';
import { CreateOrganizationDto } from './dto/create-organization.dto';

/**
 * Stateful in-memory repository simulating PostgreSQL partial unique indexes
 * where uniqueness is enforced strictly among active records (deletedAt IS NULL).
 */
class InMemoryPartialUniqueRepository<T extends { id?: string; deletedAt?: Date | null }> {
  public items: T[] = [];

  constructor(
    private readonly uniqueFields: Array<{
      fields: (keyof T)[];
      name: string;
      partial: boolean; // if true, applies only when deletedAt IS NULL
    }>,
  ) {}

  async find(options?: any): Promise<T[]> {
    return this.items.filter((item) => {
      // By default, soft-deleted rows are ignored unless withDeleted is specified
      if (!options?.withDeleted && item.deletedAt) {
        return false;
      }
      if (options?.where) {
        const whereClauses = Array.isArray(options.where) ? options.where : [options.where];
        return whereClauses.some((clause: any) => {
          return Object.entries(clause).every(([k, v]) => {
            if (v === null || v instanceof Object && 'value' in v && v.value === null) {
              return item[k as keyof T] === null || item[k as keyof T] === undefined;
            }
            return (item as any)[k] === v;
          });
        });
      }
      return true;
    });
  }

  async findOne(options?: any): Promise<T | null> {
    const results = await this.find(options);
    return results[0] || null;
  }

  create(data: Partial<T>): T {
    return { ...data, id: data.id || `uuid-${Math.random().toString(36).substring(2, 9)}` } as T;
  }

  async save(entityOrEntities: T | T[]): Promise<any> {
    const entities = Array.isArray(entityOrEntities) ? entityOrEntities : [entityOrEntities];
    for (const entity of entities) {
      // Check partial unique constraints
      for (const rule of this.uniqueFields) {
        if (rule.partial && entity.deletedAt) {
          continue; // Soft-deleted row does not conflict in partial index
        }
        const duplicate = this.items.find((existing) => {
          if (existing.id === entity.id) return false;
          if (rule.partial && existing.deletedAt) return false; // Existing soft-deleted row is ignored
          return rule.fields.every((f) => existing[f] !== undefined && existing[f] === entity[f]);
        });

        if (duplicate) {
          throw new ConflictException(
            `Unique constraint violation on ${rule.name}: duplicate (${rule.fields
              .map((f) => String(entity[f]))
              .join(', ')})`,
          );
        }
      }

      const idx = this.items.findIndex((i) => i.id === entity.id);
      if (idx >= 0) {
        this.items[idx] = { ...this.items[idx], ...entity };
      } else {
        this.items.push({ ...entity });
      }
    }
    return Array.isArray(entityOrEntities) ? entities : entities[0];
  }

  async softDelete(id: string): Promise<{ affected: number }> {
    const item = this.items.find((i) => i.id === id);
    if (!item) return { affected: 0 };
    item.deletedAt = new Date();
    return { affected: 1 };
  }
}

describe('Ticket 01: Partial Unique Indexes & Multi-Tenant Keys Integration Suite', () => {
  let orgsService: OrganizationsService;
  let orgsController: OrganizationsController;

  let orgRepo: InMemoryPartialUniqueRepository<Organization>;
  let settingRepo: InMemoryPartialUniqueRepository<OrganizationSetting>;
  let roleRepo: InMemoryPartialUniqueRepository<Role>;
  let rolePermRepo: InMemoryPartialUniqueRepository<RolePermission>;
  let userRepo: InMemoryPartialUniqueRepository<User>;
  let customerRepo: InMemoryPartialUniqueRepository<Customer>;
  let supplierRepo: InMemoryPartialUniqueRepository<Supplier>;
  let departmentRepo: InMemoryPartialUniqueRepository<Department>;

  beforeEach(async () => {
    // 1. Configure stateful repositories with partial unique indexes matching migration
    orgRepo = new InMemoryPartialUniqueRepository<Organization>([
      { fields: ['code'], name: 'idx_organizations_code_partial', partial: true },
      { fields: ['slug'], name: 'idx_organizations_slug_partial', partial: true },
    ]);

    settingRepo = new InMemoryPartialUniqueRepository<OrganizationSetting>([
      { fields: ['organizationId', 'key'], name: 'uq_org_settings_key', partial: false },
    ]);

    roleRepo = new InMemoryPartialUniqueRepository<Role>([
      { fields: ['organizationId', 'code'], name: 'idx_roles_org_code_partial', partial: true },
    ]);

    rolePermRepo = new InMemoryPartialUniqueRepository<RolePermission>([]);
    const permRepo = new InMemoryPartialUniqueRepository<any>([]);

    userRepo = new InMemoryPartialUniqueRepository<User>([
      { fields: ['email'], name: 'idx_users_email_partial', partial: true },
      { fields: ['organizationId', 'employeeCode'], name: 'idx_users_org_employee_code_partial', partial: true },
    ]);

    customerRepo = new InMemoryPartialUniqueRepository<Customer>([
      { fields: ['organizationId', 'code'], name: 'idx_customers_org_code_partial', partial: true },
    ]);

    supplierRepo = new InMemoryPartialUniqueRepository<Supplier>([
      { fields: ['organizationId', 'code'], name: 'idx_suppliers_org_code_partial', partial: true },
    ]);

    departmentRepo = new InMemoryPartialUniqueRepository<Department>([
      { fields: ['organizationId', 'code'], name: 'idx_departments_org_code_partial', partial: true },
    ]);

    const mockDataSource = {
      transaction: jest.fn(async (callback) => {
        const manager = {
          getRepository: (entity: any) => {
            if (entity === Organization) return orgRepo;
            if (entity === Role) return roleRepo;
            if (entity === RolePermission) return rolePermRepo;
            if (entity === Permission) return permRepo;
            if (entity === OrganizationSetting) return settingRepo;
            if (entity === User) return userRepo;
            if (entity === Customer) return customerRepo;
            if (entity === Supplier) return supplierRepo;
            if (entity === Department) return departmentRepo;
            throw new Error(`Unmocked entity in transaction: ${entity.name}`);
          },
        };
        return callback(manager);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrganizationsController],
      providers: [
        OrganizationsService,
        {
          provide: getRepositoryToken(Organization),
          useValue: orgRepo,
        },
        {
          provide: getRepositoryToken(OrganizationSetting),
          useValue: settingRepo,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
      ],
    }).compile();

    orgsService = module.get<OrganizationsService>(OrganizationsService);
    orgsController = module.get<OrganizationsController>(OrganizationsController);
  });

  describe('1. Partial Unique Indexes & Soft-Delete Re-creation Invariants', () => {
    it('cho phép tạo lại người dùng với email hoặc employeeCode cũ sau khi đã xóa mềm', async () => {
      const orgId = 'org-safari-1';
      // Tạo user ban đầu
      const user1 = await userRepo.save(
        userRepo.create({
          organizationId: orgId,
          email: 'sales.hanoi@skylux.vn',
          employeeCode: 'EMP-001',
          fullName: 'Nguyen Van A',
        }),
      );

      // Thử tạo trùng khi đang active -> Phải bị từ chối
      await expect(
        userRepo.save(
          userRepo.create({
            organizationId: orgId,
            email: 'sales.hanoi@skylux.vn',
            employeeCode: 'EMP-002',
            fullName: 'Nguyen Van B',
          }),
        ),
      ).rejects.toThrow(ConflictException);

      // Xóa mềm user1
      await userRepo.softDelete(user1.id);

      // Tạo lại user mới cùng email và employeeCode -> Phải thành công!
      const user2 = await userRepo.save(
        userRepo.create({
          organizationId: orgId,
          email: 'sales.hanoi@skylux.vn',
          employeeCode: 'EMP-001',
          fullName: 'Nguyen Van A - Recreated',
        }),
      );

      expect(user2.id).toBeDefined();
      expect(user2.id).not.toBe(user1.id);
      expect(user2.email).toBe('sales.hanoi@skylux.vn');
      expect(user2.employeeCode).toBe('EMP-001');
    });

    it('cho phép tạo lại tổ chức với code hoặc slug cũ sau khi đã xóa mềm', async () => {
      const org1 = await orgRepo.save(
        orgRepo.create({
          code: 'SAIGONTOUR',
          name: 'Saigon Tour',
          slug: 'saigon-tour',
          status: 'ACTIVE',
        }),
      );

      // Xóa mềm org1
      await orgRepo.softDelete(org1.id);

      // Tạo lại tổ chức mới với cùng code và slug
      const dto: CreateOrganizationDto = {
        code: 'SAIGONTOUR',
        name: 'Saigon Tour 2.0',
        slug: 'saigon-tour',
      };

      const org2 = await orgsService.create(dto);
      expect(org2.id).toBeDefined();
      expect(org2.code).toBe('SAIGONTOUR');
      expect(org2.slug).toBe('saigon-tour');
    });

    it('cho phép tạo lại vai trò với (organizationId, code) sau khi đã xóa mềm', async () => {
      const orgId = 'org-danang-1';
      const role1 = await roleRepo.save(
        roleRepo.create({
          organizationId: orgId,
          code: 'CUSTOM_LEAD',
          name: 'Team Leader',
        }),
      );

      // Tạo trùng khi active -> reject
      await expect(
        roleRepo.save(
          roleRepo.create({
            organizationId: orgId,
            code: 'CUSTOM_LEAD',
            name: 'Another Leader',
          }),
        ),
      ).rejects.toThrow(ConflictException);

      // Xóa mềm role1
      await roleRepo.softDelete(role1.id);

      // Tạo lại role cùng mã code -> thành công
      const role2 = await roleRepo.save(
        roleRepo.create({
          organizationId: orgId,
          code: 'CUSTOM_LEAD',
          name: 'Recreated Leader',
        }),
      );
      expect(role2.id).toBeDefined();
      expect(role2.code).toBe('CUSTOM_LEAD');
    });
  });

  describe('2. Multi-Tenant Composite Keys (customers, suppliers, departments)', () => {
    it('chặn trùng mã khách hàng (organization_id, code) trong cùng 1 tổ chức nhưng cho phép giữa 2 tổ chức khác nhau', async () => {
      const orgA = 'org-company-A';
      const orgB = 'org-company-B';

      // Tạo KH trong Org A
      const custA1 = await customerRepo.save(
        customerRepo.create({
          organizationId: orgA,
          code: 'CUST-VIN-01',
          displayName: 'Vingroup JSC',
        }),
      );
      expect(custA1.id).toBeDefined();

      // Trùng mã trong cùng Org A -> Phải bị từ chối
      await expect(
        customerRepo.save(
          customerRepo.create({
            organizationId: orgA,
            code: 'CUST-VIN-01',
            displayName: 'Vingroup Duplicate',
          }),
        ),
      ).rejects.toThrow(ConflictException);

      // Cùng mã CUST-VIN-01 nhưng ở Org B -> Phải thành công!
      const custB1 = await customerRepo.save(
        customerRepo.create({
          organizationId: orgB,
          code: 'CUST-VIN-01',
          displayName: 'Vingroup in Org B',
        }),
      );
      expect(custB1.id).toBeDefined();

      // Xóa mềm custA1 -> Org A có thể tạo lại CUST-VIN-01
      await customerRepo.softDelete(custA1.id);
      const custA2 = await customerRepo.save(
        customerRepo.create({
          organizationId: orgA,
          code: 'CUST-VIN-01',
          displayName: 'Vingroup Recreated in Org A',
        }),
      );
      expect(custA2.id).toBeDefined();
    });

    it('chặn trùng mã nhà cung cấp (organization_id, code) trong cùng 1 tổ chức nhưng cho phép sau khi xóa mềm', async () => {
      const orgA = 'org-company-A';

      const sup1 = await supplierRepo.save(
        supplierRepo.create({
          organizationId: orgA,
          code: 'SUP-HOTEL-MARRIOTT',
          name: 'JW Marriott Hotel',
        }),
      );
      expect(sup1.id).toBeDefined();

      await expect(
        supplierRepo.save(
          supplierRepo.create({
            organizationId: orgA,
            code: 'SUP-HOTEL-MARRIOTT',
            name: 'Duplicate Marriott',
          }),
        ),
      ).rejects.toThrow(ConflictException);

      await supplierRepo.softDelete(sup1.id);

      const sup2 = await supplierRepo.save(
        supplierRepo.create({
          organizationId: orgA,
          code: 'SUP-HOTEL-MARRIOTT',
          name: 'JW Marriott Recreated',
        }),
      );
      expect(sup2.id).toBeDefined();
    });

    it('chặn trùng mã phòng ban (organization_id, code) trong cùng 1 tổ chức nhưng cho phép sau khi xóa mềm', async () => {
      const orgA = 'org-company-A';

      const dept1 = await departmentRepo.save(
        departmentRepo.create({
          organizationId: orgA,
          code: 'DEPT-SALES-OB',
          name: 'Phòng Outbound',
        }),
      );
      expect(dept1.id).toBeDefined();

      await expect(
        departmentRepo.save(
          departmentRepo.create({
            organizationId: orgA,
            code: 'DEPT-SALES-OB',
            name: 'Phòng Outbound Trùng Mã',
          }),
        ),
      ).rejects.toThrow(ConflictException);

      await departmentRepo.softDelete(dept1.id);

      const dept2 = await departmentRepo.save(
        departmentRepo.create({
          organizationId: orgA,
          code: 'DEPT-SALES-OB',
          name: 'Phòng Outbound Khôi Phục',
        }),
      );
      expect(dept2.id).toBeDefined();
    });
  });

  describe('3. Tenant-Isolated Role Provisioning (OrganizationsService.create)', () => {
    it('chỉ clone vai trò từ template hệ thống chuẩn, không quét chéo vai trò tùy biến của tenant khác', async () => {
      // Giả sử có một tenant cũ A đã tùy biến vai trò (thay đổi tên hoặc thêm role tùy biến)
      const existingTenantId = 'tenant-old-xyz';
      await roleRepo.save(
        roleRepo.create({
          organizationId: existingTenantId,
          code: 'SALES',
          name: 'Tên Sales Tùy Biến Riêng Của Tenant A',
          description: 'Mô tả bí mật nội bộ tenant A',
          isSystem: false,
        }),
      );
      await roleRepo.save(
        roleRepo.create({
          organizationId: existingTenantId,
          code: 'CUSTOM_INTERNAL_ROLE',
          name: 'Role Nội Bộ Riêng Tenant A',
          isSystem: false,
        }),
      );

      // Tạo tenant mới B
      const newOrgDto: CreateOrganizationDto = {
        code: 'TENANTB',
        name: 'Doanh Nghiệp Mới B',
        slug: 'tenant-b',
      };
      const createdOrg = await orgsService.create(newOrgDto);

      // Lấy danh sách vai trò được sinh ra cho Tenant B
      const tenantBRoles = await roleRepo.find({
        where: { organizationId: createdOrg.id },
      });

      // Tenant B phải có đúng 5 role chuẩn hệ thống
      expect(tenantBRoles.length).toBe(5);
      const roleCodes = tenantBRoles.map((r) => r.code);
      expect(roleCodes).toContain('SUPER_ADMIN');
      expect(roleCodes).toContain('CEO_ADMIN');
      expect(roleCodes).toContain('SALES');
      expect(roleCodes).toContain('OPERATOR');
      expect(roleCodes).toContain('ACCOUNTANT');

      // TUYỆT ĐỐI KHÔNG lọt role tùy biến 'CUSTOM_INTERNAL_ROLE' của tenant A
      expect(roleCodes).not.toContain('CUSTOM_INTERNAL_ROLE');

      // Vai trò SALES của Tenant B phải mang tên chuẩn Canonical chứ KHÔNG bị nhiễm tên tùy biến của Tenant A!
      const salesRoleB = tenantBRoles.find((r) => r.code === 'SALES');
      expect(salesRoleB?.name).toBe('Kinh doanh / Sales');
      expect(salesRoleB?.description).not.toBe('Mô tả bí mật nội bộ tenant A');
    });
  });

  describe('4. Shallow Settings Folded into Organizations', () => {
    it('quản lý cấu hình trực tiếp qua OrganizationsService độc lập theo từng tenant', async () => {
      const orgId = 'org-settings-test';
      await orgRepo.save(
        orgRepo.create({
          id: orgId,
          code: 'ORGSETTING',
          name: 'Org Settings Test',
          slug: 'org-settings-test',
        }),
      );

      // Lưu 2 setting
      await orgsService.updateSetting(orgId, 'COMPANY_NAME', 'Sky-Lux Luxury Travel');
      await orgsService.updateSetting(orgId, 'MAX_FILE_SIZE_MB', 50);

      // Lấy danh sách cấu hình
      const settings = await orgsService.getSettings(orgId);
      expect(settings).toEqual({
        COMPANY_NAME: 'Sky-Lux Luxury Travel',
        MAX_FILE_SIZE_MB: 50,
      });

      // Lấy chi tiết 1 setting
      const val = await orgsService.getSetting(orgId, 'MAX_FILE_SIZE_MB');
      expect(val).toBe(50);

      // Cập nhật lại key đã tồn tại -> Phải update giá trị, không tạo thêm dòng mới
      await orgsService.updateSetting(orgId, 'MAX_FILE_SIZE_MB', 100);
      const updatedSettings = await orgsService.getSettings(orgId);
      expect(updatedSettings['MAX_FILE_SIZE_MB']).toBe(100);
      expect(Object.keys(updatedSettings).length).toBe(2);
    });

    it('ném lỗi NotFoundException nếu truy vấn setting của organization không tồn tại', async () => {
      await expect(orgsService.getSettings('non-existent-org-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
