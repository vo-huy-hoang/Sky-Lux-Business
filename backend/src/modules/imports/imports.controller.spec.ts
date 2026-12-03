import { Test, TestingModule } from '@nestjs/testing';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';

describe('ImportsController', () => {
  let controller: ImportsController;
  let importsService: jest.Mocked<ImportsService>;

  const mockUser: CurrentUserPayload = {
    id: 'sales-a-uuid',
    organizationId: 'org-a-uuid',
    employeeCode: 'SALES-A',
    fullName: 'Sales A',
    email: 'salesa@skylux.vn',
    roles: ['SALES'],
    permissions: ['import.manage'],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ImportsController],
      providers: [
        {
          provide: ImportsService,
          useValue: {
            upload: jest.fn(),
            findOne: jest.fn(),
            preview: jest.fn(),
            errors: jest.fn(),
            updateRowStaging: jest.fn(),
            validateSession: jest.fn(),
            confirm: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<ImportsController>(ImportsController);
    importsService = module.get(ImportsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('forwards full CurrentUserPayload to all session endpoints', async () => {
    const queryDto = { page: 1, limit: 10 };
    const updateDto = { rawData: { name: 'Tour A' } };

    await controller.findOne(mockUser, 'session-1');
    expect(importsService.findOne).toHaveBeenCalledWith(mockUser, 'session-1');

    await controller.preview(mockUser, 'session-1', queryDto);
    expect(importsService.preview).toHaveBeenCalledWith(
      mockUser,
      'session-1',
      queryDto,
    );

    await controller.errors(mockUser, 'session-1', queryDto);
    expect(importsService.errors).toHaveBeenCalledWith(
      mockUser,
      'session-1',
      queryDto,
    );

    await controller.updateRowStaging(
      mockUser,
      'session-1',
      'row-1',
      updateDto,
    );
    expect(importsService.updateRowStaging).toHaveBeenCalledWith(
      mockUser,
      'session-1',
      'row-1',
      updateDto,
    );

    await controller.validateSession(mockUser, 'session-1');
    expect(importsService.validateSession).toHaveBeenCalledWith(
      mockUser,
      'session-1',
    );

    await controller.confirm(mockUser, 'session-1');
    expect(importsService.confirm).toHaveBeenCalledWith(mockUser, 'session-1');
  });
});
