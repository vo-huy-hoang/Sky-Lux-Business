import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Payment } from '../dossiers/entities/payment.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { RedisService } from '../../common/redis/redis.service';
import {
  dispatchNotifications,
  NotificationsService,
} from '../notifications/notifications.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import {
  formatVndCurrency,
  toIsoDateOnly,
  toIsoDateOnlyOrToday,
} from '../../common/utils/formatters.util';
import {
  DossierStatus,
  EstimateStatus,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums';

const PAYMENT_MUTATION_PERMS = [
  'dossier.update',
  'dossier.manage.all',
  'dossier.manage.own',
  'finance.manage',
];

const PAYMENT_STREAM_ALLOWED_ROLES = [
  'SUPER_ADMIN',
  'CEO_ADMIN',
  'DIRECTOR',
  'ADMIN',
  'ACCOUNTANT',
];

const PAYMENT_STREAM_ALLOWED_PERMISSIONS = [
  'dossier.manage.all',
  'finance.view',
  'finance.manage',
];

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(EstimateCostLine)
    private readonly costLineRepository: Repository<EstimateCostLine>,
    @InjectRepository(EstimateRevenueLine)
    private readonly revenueLineRepository: Repository<EstimateRevenueLine>,
    private readonly redisService: RedisService,
    private readonly dossierAccessPolicy: DossierAccessPolicyService,
    private readonly dataSource: DataSource,
    @Optional()
    private readonly notificationsService?: NotificationsService,
  ) {}

  async getPaymentsByDossier(
    user: CurrentUserPayload,
    dossierId: string,
  ): Promise<any> {
    const organizationId = user.organizationId;

    await this.dossierAccessPolicy.assertCanView(user, dossierId);

    const cacheKey = `skylux:dossiers::api:dossiers:${dossierId}:payments:org:${organizationId}:user:${user.id}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      return cached;
    }

    const payments = await this.paymentRepository.find({
      where: { dossierId, organizationId },
      order: { paymentDate: 'DESC', createdAt: 'DESC' },
    });

    const response = {
      data: payments.map((p) => this.toPaymentResponseDto(p)),
      meta: {
        total: payments.length,
      },
    };

    await this.redisService.set(cacheKey, response, 60);
    return response;
  }

  async getPaymentDetail(user: CurrentUserPayload, id: string): Promise<any> {
    const organizationId = user.organizationId;

    const cacheKey = `skylux:payments::api:payments:${id}:org:${organizationId}:user:${user.id}`;
    const cached = await this.redisService.get<{
      data?: { dossierId?: string };
    }>(cacheKey);
    if (cached?.data?.dossierId) {
      await this.dossierAccessPolicy.assertCanView(user, cached.data.dossierId);
      return cached;
    }

    const payment = await this.paymentRepository.findOne({
      where: { id, organizationId },
    });

    if (!payment) {
      throw new NotFoundException(
        `Không tìm thấy khoản thanh toán với ID "${id}"`,
      );
    }

    await this.dossierAccessPolicy.assertCanView(user, payment.dossierId);

    const response = {
      data: this.toPaymentResponseDto(payment),
      meta: {},
    };

    await this.redisService.set(cacheKey, response, 60);
    return response;
  }

  async createPayment(
    user: CurrentUserPayload,
    dossierId: string,
    dto: CreatePaymentDto,
  ): Promise<any> {
    const organizationId = user.organizationId;

    const dossier = await this.dossierAccessPolicy.assertCanView(
      user,
      dossierId,
    );
    this.assertDossierWritableForPayment(user, dossier, dossierId);

    if (!Number.isFinite(Number(dto.amount)) || Number(dto.amount) <= 0) {
      throw new BadRequestException('Số tiền thanh toán phải lớn hơn 0');
    }

    const paymentDirection =
      dto.paymentDirection || PaymentDirection.CUSTOMER_RECEIPT;

    const savedPayment = await this.dataSource.transaction(async (manager) => {
      const lockedDossier = await this.lockParentDossier(
        manager,
        organizationId,
        dossierId,
      );
      this.assertDossierWritableForPayment(
        user,
        { ...dossier, ...lockedDossier },
        dossierId,
      );

      if (paymentDirection === PaymentDirection.CUSTOMER_RECEIPT) {
        const totals = await this.computeFinanceTotals(
          manager.getRepository(Payment),
          manager.getRepository(EstimateCostLine),
          manager.getRepository(EstimateRevenueLine),
          organizationId,
          dossierId,
        );
        if (dto.amount > totals.remainingDebt) {
          throw new BadRequestException(
            `Số tiền thanh toán không được vượt quá công nợ còn lại ${formatVndCurrency(totals.remainingDebt)}.`,
          );
        }
      }

      const txPaymentRepository = manager.getRepository(Payment);
      const payment = txPaymentRepository.create({
        amount: dto.amount,
        dossierId,
        organizationId,
        paymentDate: toIsoDateOnlyOrToday(dto.paidAt),
        paymentMethod:
          (dto.method as PaymentMethod) || PaymentMethod.BANK_TRANSFER,
        paymentDirection,
        status: PaymentStatus.PAID,
        referenceCode: dto.referenceCode,
        note: dto.note,
        createdBy: user.id,
      });

      return txPaymentRepository.save(payment);
    });

    await this.invalidateCaches(
      dossierId,
      savedPayment.id,
      organizationId,
      user.id,
    );

    this.publishScopedPaymentEvent(
      organizationId,
      dossier,
      savedPayment.id,
      user.id,
    );

    await this.notifyPaymentChange(
      organizationId,
      user,
      dossier,
      savedPayment,
      'CREATED',
    );

    return {
      data: this.toPaymentResponseDto(savedPayment),
      meta: {},
    };
  }

  async updatePayment(
    user: CurrentUserPayload,
    id: string,
    dto: UpdatePaymentDto,
  ): Promise<any> {
    const organizationId = user.organizationId;

    const existingPayment = await this.paymentRepository.findOne({
      where: { id, organizationId },
    });

    if (!existingPayment) {
      throw new NotFoundException(
        `Không tìm thấy khoản thanh toán với ID "${id}"`,
      );
    }

    const parentDossier = await this.dossierAccessPolicy.assertCanView(
      user,
      existingPayment.dossierId,
    );
    this.assertDossierWritableForPayment(
      user,
      parentDossier,
      existingPayment.dossierId,
    );

    if (
      dto.amount !== undefined &&
      (!Number.isFinite(Number(dto.amount)) || Number(dto.amount) <= 0)
    ) {
      throw new BadRequestException('Số tiền thanh toán phải lớn hơn 0');
    }

    const savedPayment = await this.dataSource.transaction(async (manager) => {
      // Lock parent Dossier first (consistent lock hierarchy Dossier -> Payment)
      const lockedDossier = await this.lockParentDossier(
        manager,
        organizationId,
        existingPayment.dossierId,
      );
      this.assertDossierWritableForPayment(
        user,
        { ...parentDossier, ...lockedDossier },
        existingPayment.dossierId,
      );

      const txPaymentRepository = manager.getRepository(Payment);
      const payment = await txPaymentRepository
        .createQueryBuilder('payment')
        .setLock('pessimistic_write')
        .where('payment.id = :id', { id })
        .andWhere('payment.organizationId = :organizationId', {
          organizationId,
        })
        .getOne();

      if (!payment) {
        throw new NotFoundException(
          `Không tìm thấy khoản thanh toán với ID "${id}"`,
        );
      }

      if (payment.status === PaymentStatus.PAID) {
        const mutatingAmount =
          dto.amount !== undefined &&
          Number(dto.amount) !== Number(payment.amount);
        const currentPaymentDate = toIsoDateOnly(payment.paymentDate);
        const mutatingDate =
          dto.paidAt !== undefined &&
          toIsoDateOnlyOrToday(dto.paidAt) !== currentPaymentDate;
        const mutatingMethod =
          dto.method !== undefined && dto.method !== payment.paymentMethod;
        const mutatingDirection =
          dto.paymentDirection !== undefined &&
          dto.paymentDirection !== payment.paymentDirection;
        if (
          mutatingAmount ||
          mutatingDate ||
          mutatingMethod ||
          mutatingDirection
        ) {
          throw new BadRequestException(
            'Khoản thanh toán đã xác nhận (PAID) không thể thay đổi số tiền, ngày, phương thức hoặc chiều thanh toán',
          );
        }
      }

      const nextAmount =
        dto.amount !== undefined ? dto.amount : Number(payment.amount);
      const nextDirection = dto.paymentDirection || payment.paymentDirection;
      const shouldCheckReceivable =
        nextDirection === PaymentDirection.CUSTOMER_RECEIPT &&
        (dto.amount !== undefined || dto.paymentDirection !== undefined);
      if (shouldCheckReceivable) {
        const totals = await this.computeFinanceTotals(
          txPaymentRepository,
          manager.getRepository(EstimateCostLine),
          manager.getRepository(EstimateRevenueLine),
          organizationId,
          payment.dossierId,
        );
        const paidWithoutCurrent = Math.max(
          totals.totalPaid -
            (payment.paymentDirection === PaymentDirection.CUSTOMER_RECEIPT &&
            payment.status !== PaymentStatus.CANCELLED
              ? Number(payment.amount || 0)
              : 0),
          0,
        );
        const remainingForCurrent = Math.max(
          totals.totalReceivable - paidWithoutCurrent,
          0,
        );
        if (nextAmount > remainingForCurrent) {
          throw new BadRequestException(
            `Số tiền thanh toán không được vượt quá công nợ còn lại ${formatVndCurrency(remainingForCurrent)}.`,
          );
        }
      }

      if (dto.amount !== undefined) payment.amount = dto.amount;
      if (dto.paidAt !== undefined)
        payment.paymentDate = toIsoDateOnlyOrToday(dto.paidAt);
      if (dto.method !== undefined)
        payment.paymentMethod = dto.method as PaymentMethod;
      if (dto.paymentDirection !== undefined)
        payment.paymentDirection = dto.paymentDirection;
      if (dto.referenceCode !== undefined)
        payment.referenceCode = dto.referenceCode;
      if (dto.note !== undefined) payment.note = dto.note;

      return txPaymentRepository.save(payment);
    });

    await this.invalidateCaches(
      savedPayment.dossierId,
      savedPayment.id,
      organizationId,
      user.id,
    );

    this.publishScopedPaymentEvent(
      organizationId,
      parentDossier,
      savedPayment.id,
      user.id,
    );

    await this.notifyPaymentChange(
      organizationId,
      user,
      parentDossier,
      savedPayment,
      'UPDATED',
    );

    return {
      data: this.toPaymentResponseDto(savedPayment),
      meta: {},
    };
  }

  async getFinanceSummary(
    user: CurrentUserPayload,
    dossierId: string,
  ): Promise<any> {
    const organizationId = user.organizationId;

    const dossier = await this.dossierAccessPolicy.assertCanView(
      user,
      dossierId,
    );

    const totals = await this.computeFinanceTotals(
      this.paymentRepository,
      this.costLineRepository,
      this.revenueLineRepository,
      organizationId,
      dossierId,
    );

    const summary = {
      dossierId: dossier.id,
      totalCost: totals.totalCost,
      totalReceivable: totals.totalReceivable,
      totalPaid: totals.totalPaid,
      remainingDebt: totals.remainingDebt,
      lastCalculatedAt: new Date(),
    };

    const response = {
      data: summary,
      meta: {},
    };

    return response;
  }

  private publishScopedPaymentEvent(
    organizationId: string,
    dossier: Pick<Dossier, 'id' | 'salesUserId' | 'operatorUserId'>,
    paymentId: string,
    actorUserId: string,
  ): void {
    const targetUserIds = [
      ...new Set(
        [dossier.salesUserId, dossier.operatorUserId, actorUserId].filter(
          (uid): uid is string => Boolean(uid),
        ),
      ),
    ];

    this.notificationsService?.publishOrganizationEvent({
      type: 'payment.updated',
      organizationId,
      data: { dossierId: dossier.id, paymentId },
      targetUserIds,
      allowedRoles: PAYMENT_STREAM_ALLOWED_ROLES,
      allowedPermissions: PAYMENT_STREAM_ALLOWED_PERMISSIONS,
    });
  }

  private async notifyPaymentChange(
    organizationId: string,
    actor: CurrentUserPayload,
    dossier: Pick<Dossier, 'id' | 'code' | 'salesUserId' | 'operatorUserId'>,
    payment: Payment,
    action: 'CREATED' | 'UPDATED',
  ): Promise<void> {
    const isSupplierPayment =
      payment.paymentDirection === PaymentDirection.SUPPLIER_PAYMENT;
    const formattedAmount = formatVndCurrency(payment.amount);
    const title = isSupplierPayment
      ? action === 'CREATED'
        ? `Hồ sơ ${dossier.code} ghi nhận chi NCC`
        : `Hồ sơ ${dossier.code} cập nhật phiếu chi NCC`
      : action === 'CREATED'
        ? `Hồ sơ ${dossier.code} ghi nhận thu khách`
        : `Hồ sơ ${dossier.code} cập nhật phiếu thu`;
    const content = isSupplierPayment
      ? action === 'CREATED'
        ? `Khoản chi nhà cung cấp trị giá ${formattedAmount} vừa được ghi nhận cho hồ sơ ${dossier.code}.`
        : `Phiếu chi nhà cung cấp trị giá ${formattedAmount} của hồ sơ ${dossier.code} vừa được cập nhật.`
      : action === 'CREATED'
        ? `Khoản thu khách hàng trị giá ${formattedAmount} vừa được ghi nhận cho hồ sơ ${dossier.code}.`
        : `Phiếu thu khách hàng trị giá ${formattedAmount} của hồ sơ ${dossier.code} vừa được cập nhật.`;

    await dispatchNotifications(
      this.notificationsService,
      {
        organizationId,
        userIds: [dossier.salesUserId, dossier.operatorUserId],
        excludeUserId: actor.id,
        title,
        content,
        type: 'PAYMENT',
        linkUrl: `/dossiers/${dossier.id}`,
        metadata: {
          dossierId: dossier.id,
          paymentId: payment.id,
          paymentDirection: payment.paymentDirection,
          action,
        },
        contextLabel: `thanh toán ${payment.id}`,
      },
      this.logger,
    );
  }

  private async lockParentDossier(
    manager: EntityManager,
    organizationId: string,
    dossierId: string,
  ): Promise<Dossier> {
    const dossier = await manager
      .getRepository(Dossier)
      .createQueryBuilder('dossier')
      .setLock('pessimistic_write')
      .where('dossier.id = :dossierId', { dossierId })
      .andWhere('dossier.organizationId = :organizationId', { organizationId })
      .getOne();

    if (!dossier) {
      throw new NotFoundException(`Không tìm thấy hồ sơ với ID "${dossierId}"`);
    }

    return dossier;
  }

  private assertDossierWritableForPayment(
    user: CurrentUserPayload,
    dossier: Dossier,
    dossierId: string,
  ): void {
    this.dossierAccessPolicy.assertCanMutate(user, dossier, dossierId, {
      allowedPermissions: PAYMENT_MUTATION_PERMS,
      allowFinanceRole: true,
    });
    if (dossier.status === DossierStatus.CANCELLED) {
      throw new BadRequestException(
        'Không thể ghi nhận hoặc cập nhật thanh toán khi hồ sơ đã hủy',
      );
    }
  }

  private async computeFinanceTotals(
    paymentRepo: Repository<Payment>,
    costLineRepo: Repository<EstimateCostLine>,
    revenueLineRepo: Repository<EstimateRevenueLine>,
    organizationId: string,
    dossierId: string,
  ): Promise<{
    totalCost: number;
    totalReceivable: number;
    totalPaid: number;
    remainingDebt: number;
  }> {

    const { totalPaid } =
      (await paymentRepo
        .createQueryBuilder('payment')
        .select('SUM(payment.amount)', 'totalPaid')
        .where('payment.dossier_id = :dossierId', { dossierId })
        .andWhere('payment.organization_id = :organizationId', {
          organizationId,
        })
        .andWhere('payment.payment_direction = :direction', {
          direction: PaymentDirection.CUSTOMER_RECEIPT,
        })
        .andWhere('payment.status != :cancelledStatus', {
          cancelledStatus: PaymentStatus.CANCELLED,
        })
        .getRawOne()) || {};

    const { totalCost } =
      (await costLineRepo
        .createQueryBuilder('estimate')
        .innerJoin('estimate.estimate', 'estimateHeader')
        .select('COALESCE(SUM(estimate.netAmount), 0)', 'totalCost')
        .where('estimate.organizationId = :organizationId', { organizationId })
        .andWhere('estimateHeader.dossierId = :dossierId', { dossierId })
        .andWhere('estimateHeader.organizationId = :organizationId', {
          organizationId,
        })
        .andWhere('estimateHeader.status = :estimateStatus', {
          estimateStatus: EstimateStatus.APPROVED,
        })
        .getRawOne()) || {};

    const { totalReceivable } =
      (await revenueLineRepo
        .createQueryBuilder('estimate')
        .innerJoin('estimate.estimate', 'estimateHeader')
        .select('COALESCE(SUM(estimate.netAmount), 0)', 'totalReceivable')
        .where('estimate.organizationId = :organizationId', { organizationId })
        .andWhere('estimateHeader.dossierId = :dossierId', { dossierId })
        .andWhere('estimateHeader.organizationId = :organizationId', {
          organizationId,
        })
        .andWhere('estimateHeader.status = :estimateStatus', {
          estimateStatus: EstimateStatus.APPROVED,
        })
        .getRawOne()) || {};

    const parsedTotalPaid = Number(
      (totalPaid as string | number | null | undefined) ?? 0,
    );
    const parsedTotalCost = Number(
      (totalCost as string | number | null | undefined) ?? 0,
    );
    const parsedTotalReceivable = Number(
      (totalReceivable as string | number | null | undefined) ?? 0,
    );
    const remainingDebt = Math.max(parsedTotalReceivable - parsedTotalPaid, 0);

    return {
      totalCost: parsedTotalCost,
      totalReceivable: parsedTotalReceivable,
      totalPaid: parsedTotalPaid,
      remainingDebt,
    };
  }

  private async invalidateCaches(
    dossierId: string,
    paymentId: string,
    organizationId: string,
    userId: string,
  ) {
    await Promise.all([
      this.redisService.del(
        `skylux:dossiers::api:dossiers:${dossierId}:payments:org:${organizationId}:user:${userId}`,
      ),
      this.redisService.del(
        `skylux:dossiers::api:dossiers:${dossierId}:finance-summary:org:${organizationId}:user:${userId}`,
      ),
    ]);
    await this.redisService.delByPattern(
      `skylux:dossiers::api:dossiers:${dossierId}:payments:org:${organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:dossiers::api:dossiers:${dossierId}:finance-summary:org:${organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:payments::api:payments:${paymentId}:org:${organizationId}:*`,
    );
  }

  private toPaymentResponseDto(payment: Payment): any {
    return {
      id: payment.id,
      organizationId: payment.organizationId,
      dossierId: payment.dossierId,
      amount: Number(payment.amount),
      // Keep the existing FE contract while exposing the canonical fields.
      paidAt: payment.paymentDate,
      method: payment.paymentMethod,
      paymentDate: payment.paymentDate,
      paymentMethod: payment.paymentMethod,
      paymentDirection: payment.paymentDirection,
      status: payment.status,
      dueDate: payment.dueDate,
      documentId: payment.documentId,
      referenceCode: payment.referenceCode,
      note: payment.note,
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
      createdBy: payment.createdBy,
    };
  }
}
