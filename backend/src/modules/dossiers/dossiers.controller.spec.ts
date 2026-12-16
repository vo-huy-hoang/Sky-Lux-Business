import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { DossierStatus } from '../../common/enums';
import { DossiersController } from './dossiers.controller';
import { DossiersService } from './dossiers.service';
import { QueryDossierDto } from './dto/query-dossier.dto';
import { QueryArchivedDossierDto } from './dto/query-archived-dossier.dto';
import { CreateDossierDto } from './dto/create-dossier.dto';
import { UpdateDossierDto } from './dto/update-dossier.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { QueryCommentDto } from './dto/query-comment.dto';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { PERMISSIONS_KEY } from '../../common/decorators/require-permissions.decorator';
import { DossierWorkflowService } from '../approvals/dossier-workflow.service';
import { DocumentsService } from '../documents/documents.service';
import { QueryDocumentDto } from '../documents/dto/query-document.dto';
import { CreateDocumentDto } from '../documents/dto/create-document.dto';

describe('DossiersController', () => {
  let controller: DossiersController;
  let service: DossiersService;
  let documentsService: DocumentsService;

  const mockUserPayload = {
    id: 'user-uuid',
    organizationId: 'org-uuid',
    permissions: ['dossier.view.all', 'dossier.create', 'dossier.update'],
    roles: [],
  } as unknown as CurrentUserPayload;

  const mockDossiersService = {
    findAll: jest.fn(),
    findArchived: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    restore: jest.fn(),
    purge: jest.fn(),
    findComments: jest.fn(),
    createComment: jest.fn(),
  };

  const mockDocumentsService = {
    findByDossier: jest.fn(),
    uploadForDossier: jest.fn(),
  };

  const mockWorkflowService = {
    submit: jest.fn(),
    startReview: jest.fn(),
    returnToOperations: jest.fn(),
    requestChanges: jest.fn(),
    resubmit: jest.fn(),
    approve: jest.fn(),
    complete: jest.fn(),
    lock: jest.fn(),
    getWorkflowHistory: jest.fn(),
    findApprovals: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DossiersController],
      providers: [
        {
          provide: DossiersService,
          useValue: mockDossiersService,
        },
        {
          provide: DossierWorkflowService,
          useValue: mockWorkflowService,
        },
        {
          provide: DocumentsService,
          useValue: mockDocumentsService,
        },
      ],
    }).compile();

    controller = module.get<DossiersController>(DossiersController);
    service = module.get<DossiersService>(DossiersService);
    documentsService = module.get<DocumentsService>(DocumentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should throw ForbiddenException if user lacks view permission', () => {
      const badUser = { permissions: [], roles: [] } as any;
      const queryDto = new QueryDossierDto();

      expect(() => controller.findAll(badUser, queryDto)).toThrow(
        ForbiddenException,
      );
    });

    it('should call service.findAll and return pagination response', async () => {
      const queryDto = new QueryDossierDto();
      const mockResult = {
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
      };
      mockDossiersService.findAll.mockResolvedValue(mockResult);

      const result = await controller.findAll(mockUserPayload, queryDto);

      expect(service.findAll).toHaveBeenCalledWith(mockUserPayload, queryDto);
      expect(result).toEqual(mockResult);
    });

    it('transforms and forwards multi-status, schedule window, and unscheduledOnly query params for Executive Schedule', async () => {
      const pipe = new ValidationPipe({
        transform: true,
        whitelist: true,
      });
      const transformedDto = await pipe.transform(
        {
          statuses: 'COMPLETED,LOCKED',
          scheduleFrom: '2026-12-01',
          scheduleTo: '2026-12-31',
          unscheduledOnly: 'true',
        },
        { type: 'query', metatype: QueryDossierDto },
      );

      expect(transformedDto).toBeInstanceOf(QueryDossierDto);
      expect(transformedDto.statuses).toEqual([
        DossierStatus.COMPLETED,
        DossierStatus.LOCKED,
      ]);
      expect(transformedDto.scheduleFrom).toBe('2026-12-01');
      expect(transformedDto.scheduleTo).toBe('2026-12-31');
      expect(transformedDto.unscheduledOnly).toBe(true);

      mockDossiersService.findAll.mockResolvedValue({
        data: [],
        meta: { total: 0, page: 1, pageSize: 20, totalPages: 0 },
      });

      await controller.findAll(mockUserPayload, transformedDto);
      expect(service.findAll).toHaveBeenCalledWith(
        mockUserPayload,
        expect.objectContaining({
          statuses: [DossierStatus.COMPLETED, DossierStatus.LOCKED],
          scheduleFrom: '2026-12-01',
          scheduleTo: '2026-12-31',
          unscheduledOnly: true,
        }),
      );
    });
  });

  describe('findOne', () => {
    it('should return a single dossier details by ID', async () => {
      const mockDossier = { id: 'dossier-uuid', name: 'VIP Tour' };
      mockDossiersService.findOne.mockResolvedValue(mockDossier);

      const result = await controller.findOne(mockUserPayload, 'dossier-uuid');

      expect(service.findOne).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
      );
      expect(result).toEqual(mockDossier);
    });
  });

  describe('create', () => {
    it('should call service.create and return the new dossier', async () => {
      const createDto: CreateDossierDto = {
        code: 'HS001',
        name: 'New Dossier',
        customerId: 'cust-uuid',
      };
      const mockDossier = { id: 'dossier-uuid', ...createDto };
      mockDossiersService.create.mockResolvedValue(mockDossier);

      const result = await controller.create(mockUserPayload, createDto);

      expect(service.create).toHaveBeenCalledWith(mockUserPayload, createDto);
      expect(result).toEqual(mockDossier);
    });
  });

  describe('update', () => {
    it('should call service.update and return updated dossier', async () => {
      const updateDto: UpdateDossierDto = { name: 'Updated Name' };
      const mockDossier = { id: 'dossier-uuid', name: 'Updated Name' };
      mockDossiersService.update.mockResolvedValue(mockDossier);

      const result = await controller.update(
        mockUserPayload,
        'dossier-uuid',
        updateDto,
      );

      expect(service.update).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        updateDto,
      );
      expect(result).toEqual(mockDossier);
    });
  });

  describe('remove', () => {
    it('should have RequirePermissions metadata for dossier.delete', () => {
      const permissions = Reflect.getMetadata(
        PERMISSIONS_KEY,
        DossiersController.prototype.remove,
      );
      expect(permissions).toEqual(['dossier.delete']);
    });

    it('should call service.remove with reason when provided', async () => {
      mockDossiersService.remove.mockResolvedValue(undefined);

      await controller.remove(
        mockUserPayload,
        'dossier-uuid',
        { reason: 'Tạo nhầm' },
        undefined,
      );

      expect(service.remove).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        'Tạo nhầm',
      );
    });

    it('should call service.remove without reason when omitted', async () => {
      mockDossiersService.remove.mockResolvedValue(undefined);

      await controller.remove(mockUserPayload, 'dossier-uuid');

      expect(service.remove).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        undefined,
      );
    });
  });

  describe('findArchived (API-DOSSIER-ARCHIVED)', () => {
    it('should throw ForbiddenException if user lacks view permission', () => {
      const badUser = { permissions: [], roles: [] } as any;
      const queryDto = new QueryArchivedDossierDto();

      expect(() => controller.findArchived(badUser, queryDto)).toThrow(
        ForbiddenException,
      );
    });

    it('should call service.findArchived and return archived dossiers', async () => {
      const queryDto = new QueryArchivedDossierDto();
      const mockResult = {
        data: [{ id: 'archived-1', code: 'TRASH-01' }],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      };
      mockDossiersService.findArchived.mockResolvedValue(mockResult);

      const result = await controller.findArchived(mockUserPayload, queryDto);

      expect(service.findArchived).toHaveBeenCalledWith(
        mockUserPayload,
        queryDto,
      );
      expect(result).toEqual(mockResult);
    });
  });

  describe('restore (API-DOSSIER-RESTORE)', () => {
    it('should have RequirePermissions metadata for dossier.update', () => {
      const permissions = Reflect.getMetadata(
        PERMISSIONS_KEY,
        DossiersController.prototype.restore,
      );
      expect(permissions).toEqual(['dossier.update']);
    });

    it('should call service.restore with user and dossier id', async () => {
      const mockRestored = { id: 'dossier-restored', code: 'REST-01' };
      mockDossiersService.restore.mockResolvedValue(mockRestored);

      const result = await controller.restore(mockUserPayload, 'dossier-restored');

      expect(service.restore).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-restored',
      );
      expect(result).toEqual(mockRestored);
    });
  });

  describe('purge (API-DOSSIER-PURGE)', () => {
    it('should have RequirePermissions metadata for dossier.delete', () => {
      const permissions = Reflect.getMetadata(
        PERMISSIONS_KEY,
        DossiersController.prototype.purge,
      );
      expect(permissions).toEqual(['dossier.delete']);
    });

    it('should call service.purge with user and dossier id', async () => {
      mockDossiersService.purge.mockResolvedValue(undefined);

      await controller.purge(mockUserPayload, 'dossier-purge');

      expect(service.purge).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-purge',
      );
    });
  });

  describe('findComments (API-COMMENT-001)', () => {
    it('should call service.findComments and return comments', async () => {
      const queryDto = new QueryCommentDto();
      const mockComments = { data: [{ id: 'comm-1', content: 'Test' }] };
      mockDossiersService.findComments.mockResolvedValue(mockComments);

      const result = await controller.findComments(
        mockUserPayload,
        'dossier-uuid',
        queryDto,
      );

      expect(service.findComments).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        queryDto,
      );
      expect(result).toEqual(mockComments);
    });
  });

  describe('createComment (API-COMMENT-002)', () => {
    it('should call service.createComment and return created comment', async () => {
      const createDto: CreateCommentDto = {
        content: 'Bình luận mới về lịch trình tour',
      };
      const mockCreated = {
        data: {
          id: 'comm-uuid',
          content: createDto.content,
          dossierId: 'dossier-uuid',
        },
      };
      mockDossiersService.createComment.mockResolvedValue(mockCreated);

      const result = await controller.createComment(
        mockUserPayload,
        'dossier-uuid',
        createDto,
      );

      expect(service.createComment).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        createDto,
      );
      expect(result).toEqual(mockCreated);
    });
  });

  describe('findDocuments (API-DOCUMENT-001)', () => {
    it('should call documentsService.findByDossier and return documents', async () => {
      const queryDto = new QueryDocumentDto();
      const mockDocs = {
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
      };
      mockDocumentsService.findByDossier.mockResolvedValue(mockDocs);

      const result = await controller.findDocuments(
        mockUserPayload,
        'dossier-uuid',
        queryDto,
      );

      expect(documentsService.findByDossier).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        queryDto,
      );
      expect(result).toEqual(mockDocs);
    });
  });

  describe('uploadDocument (API-DOCUMENT-002)', () => {
    it('should call documentsService.uploadForDossier and return created document', async () => {
      const mockFile = { originalname: 'file.pdf' } as any;
      const createDocDto: CreateDocumentDto = { changeNote: 'Initial' };
      const mockDoc = { id: 'doc-uuid', originalName: 'file.pdf' };
      mockDocumentsService.uploadForDossier.mockResolvedValue(mockDoc);

      const result = await controller.uploadDocument(
        mockUserPayload,
        'dossier-uuid',
        mockFile,
        createDocDto,
      );

      expect(documentsService.uploadForDossier).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        mockFile,
        createDocDto,
      );
      expect(result).toEqual(mockDoc);
    });
  });

  describe('Workflow & Approval Actions (Ticket 06 Characterization)', () => {
    it('forwards submit, startReview, returnToOperations, requestChanges, resubmit, approve, complete, lock, and findApprovals to DossierWorkflowService', async () => {
      const dto = { comment: 'OK' } as any;
      mockWorkflowService.submit.mockResolvedValue({ status: 'SUBMITTED' });
      mockWorkflowService.startReview.mockResolvedValue({ status: 'IN_REVIEW' });
      mockWorkflowService.returnToOperations.mockResolvedValue({ status: 'SUBMITTED' });
      mockWorkflowService.requestChanges.mockResolvedValue({ status: 'NEED_CHANGES' });
      mockWorkflowService.resubmit.mockResolvedValue({ status: 'SUBMITTED' });
      mockWorkflowService.approve.mockResolvedValue({ status: 'APPROVED' });
      mockWorkflowService.complete.mockResolvedValue({ status: 'COMPLETED' });
      mockWorkflowService.lock.mockResolvedValue({ status: 'LOCKED' });
      mockWorkflowService.findApprovals.mockResolvedValue({ data: [] });

      expect(await controller.submit(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'SUBMITTED' });
      expect(await controller.startReview(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'IN_REVIEW' });
      expect(await controller.returnToOperations(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'SUBMITTED' });
      expect(await controller.requestChanges(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'NEED_CHANGES' });
      expect(await controller.resubmit(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'SUBMITTED' });
      expect(await controller.approve(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'APPROVED' });
      expect(await controller.complete(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'COMPLETED' });
      expect(await controller.lock(mockUserPayload, 'dos-1', dto)).toEqual({ status: 'LOCKED' });
      const query = { page: 1, pageSize: 20 };
      expect(await controller.findApprovals(mockUserPayload, 'dos-1', query)).toEqual({ data: [] });

      expect(mockWorkflowService.approve).toHaveBeenCalledWith(mockUserPayload, 'dos-1', dto);
      expect(mockWorkflowService.requestChanges).toHaveBeenCalledWith(mockUserPayload, 'dos-1', dto);
      expect(mockWorkflowService.findApprovals).toHaveBeenCalledWith(mockUserPayload, 'dos-1', query);
    });
  });
});
