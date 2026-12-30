import { RedisService } from '../../common/redis/redis.service';
import {
  FINANCIAL_TAX_SETTING_KEY,
  isFinancialTaxRates,
  resolveFinancialTaxRates,
} from '../../common/utils/financial-tax-settings.util';
import {
  Injectable,
  Optional,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, Repository } from 'typeorm';
import { Organization } from './entities/organization.entity';
import { OrganizationSetting } from './entities/organization-setting.entity';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { Role } from '../roles/entities/role.entity';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { syncBaselinePermissionsForRole } from '../../database/bootstrap/baseline-role-permissions';

const CANONICAL_ROLE_TEMPLATES: Record<
  string,
  { name: string; description: string; isSystem: boolean }
> = {
  SUPER_ADMIN: {
    name: 'Quản trị viên hệ thống',
    description: 'Toàn quyền cấu hình và quản trị hệ thống',
    isSystem: true,
  },
  CEO_ADMIN: {
    name: 'Giám đốc / Điều hành',
    description: 'Quản trị toàn diện hoạt động kinh doanh và điều hành',
    isSystem: true,
  },
  SALES: {
    name: 'Kinh doanh / Sales',
    description: 'Quản lý khách hàng, lập dự toán và theo dõi doanh số',
    isSystem: false,
  },
  OPERATOR: {
    name: 'Điều hành tour',
    description: 'Quản lý nhà cung cấp, chi phí và lịch trình tour',
    isSystem: false,
  },
  ACCOUNTANT: {
    name: 'Kế toán',
    description: 'Theo dõi thanh toán, công nợ và báo cáo tài chính',
    isSystem: false,
  },
};

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(Organization)
    private readonly orgRepository: Repository<Organization>,
    @InjectRepository(OrganizationSetting)
    private readonly settingRepository: Repository<OrganizationSetting>,
    private readonly dataSource: DataSource,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  async findAll(): Promise<Organization[]> {
    return this.orgRepository.find({ order: { name: 'ASC' } });
  }

  async create(dto: CreateOrganizationDto): Promise<Organization> {
    const code = dto.code.trim().toUpperCase();
    const slug = dto.slug.trim().toLowerCase();
    const taxCode = dto.taxCode?.trim();
    const contactEmail = dto.contactEmail?.trim().toLowerCase();
    const phone = dto.phone?.trim();

    return this.dataSource.transaction(async (manager) => {
      const orgRepo = manager.getRepository(Organization);
      const roleRepo = manager.getRepository(Role);

      const duplicate = await orgRepo.findOne({
        where: [{ code }, { slug }],
      });
      if (duplicate) {
        if (duplicate.code?.toUpperCase() === code) {
          throw new ConflictException(
            `Mã doanh nghiệp "${code}" đã tồn tại trong hệ thống`,
          );
        }
        if (duplicate.slug?.toLowerCase() === slug) {
          throw new ConflictException(
            `Tenant key "${slug}" đã tồn tại trong hệ thống`,
          );
        }
        throw new ConflictException('Mã doanh nghiệp hoặc tenant key đã tồn tại');
      }

      if (taxCode) {
        const duplicateTaxCode = await orgRepo.findOne({
          where: { taxCode },
        });
        if (duplicateTaxCode) {
          throw new ConflictException(
            `Mã số thuế "${taxCode}" đã tồn tại trong hệ thống`,
          );
        }
      }

      if (contactEmail) {
        const duplicateContactEmail = await orgRepo.findOne({
          where: { contactEmail: ILike(contactEmail) },
        });
        if (duplicateContactEmail) {
          throw new ConflictException(
            `Email liên hệ "${contactEmail}" đã tồn tại trong hệ thống`,
          );
        }
      }

      if (phone) {
        const duplicatePhone = await orgRepo.findOne({
          where: { phone },
        });
        if (duplicatePhone) {
          throw new ConflictException(
            `Số điện thoại "${phone}" đã tồn tại trong hệ thống`,
          );
        }
      }

      const organization = await orgRepo.save(
        orgRepo.create({
          ...dto,
          code,
          slug,
          taxCode: taxCode || undefined,
          contactEmail: contactEmail || undefined,
          phone: phone || undefined,
          name: dto.name.trim(),
          timezone: dto.timezone ?? 'Asia/Ho_Chi_Minh',
          currency: dto.currency?.trim().toUpperCase() ?? 'VND',
          status: 'ACTIVE',
        }),
      );

      // Scope template role cloning strictly to canonical template scope
      // Never scan arbitrary roles across unrelated tenants!
      const roleCodes = [
        'SUPER_ADMIN',
        'CEO_ADMIN',
        'SALES',
        'OPERATOR',
        'ACCOUNTANT',
      ];
      const createdRoles = await roleRepo.save(
        roleCodes.map((roleCode) => {
          const canonical = CANONICAL_ROLE_TEMPLATES[roleCode];
          return roleRepo.create({
            organizationId: organization.id,
            code: roleCode,
            name: canonical?.name ?? roleCode,
            description: canonical?.description,
            isSystem: canonical?.isSystem ?? false,
          });
        }),
      );

      // Ensure baseline permissions are seeded deterministically
      for (const role of createdRoles) {
        await syncBaselinePermissionsForRole(manager, role);
      }

      return organization;
    });
  }

  async getProfile(organizationId: string): Promise<Organization> {
    const org = await this.orgRepository.findOne({
      where: { id: organizationId },
    });
    if (!org) {
      throw new NotFoundException(
        `Không tìm thấy tổ chức với ID "${organizationId}"`,
      );
    }
    return org;
  }

  async getBranding(organizationId: string): Promise<{
    name: string;
    logoUrl: string | null;
  }> {
    const org = await this.orgRepository.findOne({
      where: { id: organizationId },
      select: { id: true, name: true, logoUrl: true },
    });
    if (!org) {
      throw new NotFoundException(
        `Không tìm thấy tổ chức với ID "${organizationId}"`,
      );
    }
    return {
      name: org.name,
      logoUrl: org.logoUrl ?? null,
    };
  }

  async updateProfile(
    organizationId: string,
    updateDto: UpdateOrganizationDto,
  ): Promise<Organization> {
    const org = await this.getProfile(organizationId);
    Object.assign(org, updateDto);
    return this.orgRepository.save(org);
  }

  async updateOrganization(
    id: string,
    updateDto: UpdateOrganizationDto,
  ): Promise<Organization> {
    const organization = await this.orgRepository.findOne({ where: { id } });
    if (!organization) {
      throw new NotFoundException(`Không tìm thấy doanh nghiệp với ID "${id}"`);
    }
    Object.assign(organization, updateDto);
    return this.orgRepository.save(organization);
  }

  async removeOrganization(id: string) {
    const result = await this.orgRepository.softDelete(id);
    if (!result.affected) {
      throw new NotFoundException(`Không tìm thấy doanh nghiệp với ID "${id}"`);
    }
    return { deleted: true, id };
  }

  async getSettings(organizationId: string): Promise<Record<string, any>> {
    await this.getProfile(organizationId); // Verify organization exists
    const settings = await this.settingRepository.find({
      where: { organizationId },
    });
    const config: Record<string, any> = {};
    for (const setting of settings) {
      config[setting.key] = setting.value;
    }
    return config;
  }

  async getFinancialTaxSettings(organizationId: string) {
    await this.getProfile(organizationId);
    const setting = await this.settingRepository.findOne({
      where: { organizationId, key: FINANCIAL_TAX_SETTING_KEY },
    });
    return resolveFinancialTaxRates(setting?.value);
  }

  async getSetting(organizationId: string, key: string): Promise<any> {
    await this.getProfile(organizationId);
    const setting = await this.settingRepository.findOne({
      where: { organizationId, key },
    });
    if (!setting) {
      throw new NotFoundException(`Setting with key "${key}" not found`);
    }
    return setting.value;
  }

  async updateSetting(
    organizationId: string,
    key: string,
    value: any,
  ): Promise<any> {
    if (key === FINANCIAL_TAX_SETTING_KEY && !isFinancialTaxRates(value)) {
      throw new BadRequestException('Tỷ lệ VAT phải là số từ 0 đến 100');
    }
    await this.getProfile(organizationId); // Verify organization exists
    let setting = await this.settingRepository.findOne({
      where: { organizationId, key },
    });
    if (setting) {
      setting.value = value;
    } else {
      setting = this.settingRepository.create({
        organizationId,
        key,
        value,
      });
    }
    const saved = await this.settingRepository.save(setting);
    if (key === FINANCIAL_TAX_SETTING_KEY) {
      await Promise.all([
        this.redisService?.delByPattern(`dashboard:*:${organizationId}*`),
        this.redisService?.delByPattern(`skylux:reports:*:${organizationId}:*`),
      ]);
    }
    return saved;
  }
}
