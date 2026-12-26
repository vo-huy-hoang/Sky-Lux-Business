import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { derivePurposeSecret } from '../../common/utils/jwt-purpose.util';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';
import { UPLOAD_POLICY_CONFIG } from './file-validation.util';

describe('StorageService & StorageController (Ticket 03)', () => {
  const jwtMasterSecret = 'super-secret-jwt-key-minimum-16-chars';
  let tempUploadDir: string;
  let storageService: StorageService;
  let controller: StorageController;

  const orgAUser: CurrentUserPayload = {
    id: 'user-a',
    organizationId: 'org-a',
    employeeCode: 'EMP-A',
    fullName: 'User A',
    email: 'a@skylux.vn',
    roles: ['SALES'],
    permissions: ['document.view'],
  };

  const orgBUser: CurrentUserPayload = {
    ...orgAUser,
    id: 'user-b',
    organizationId: 'org-b',
  };

  const createLocalConfigService = (uploadDir: string) =>
    ({
      get: jest.fn((key: string) => {
        if (key === 'storage.uploadDir') return uploadDir;
        if (key === 'JWT_SECRET' || key === 'app.jwtSecret')
          return jwtMasterSecret;
        return undefined;
      }),
    }) as unknown as ConfigService;

  beforeEach(() => {
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skylux-storage-'));
    storageService = new StorageService(
      createLocalConfigService(tempUploadDir),
      new JwtService(),
    );
    controller = new StorageController(storageService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  });

  describe('Allowlist & Magic-Byte Validation', () => {
    it('accepts valid PNG, JPEG, PDF, and XLSX files matching magic bytes', async () => {
      const pngBuffer = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
      ]);
      const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      const pdfBuffer = Buffer.from('%PDF-1.4\n%ValidPDF');
      const xlsxBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

      await expect(
        storageService.uploadFile(
          {
            buffer: pngBuffer,
            originalname: 'passport.png',
            mimetype: 'image/png',
          },
          'org-a/attachments/2026/11/passport.png',
          'attachment',
        ),
      ).resolves.toMatchObject({ objectKey: 'org-a/attachments/2026/11/passport.png' });

      await expect(
        storageService.uploadFile(
          {
            buffer: jpegBuffer,
            originalname: 'ticket.jpg',
            mimetype: 'image/jpeg',
          },
          'org-a/attachments/2026/11/ticket.jpg',
          'attachment',
        ),
      ).resolves.toMatchObject({ objectKey: 'org-a/attachments/2026/11/ticket.jpg' });

      await expect(
        storageService.uploadFile(
          {
            buffer: pdfBuffer,
            originalname: 'contract.pdf',
            mimetype: 'application/pdf',
          },
          'organizations/org-a/dossiers/d-1/contract.pdf',
          'document',
        ),
      ).resolves.toMatchObject({
        objectKey: 'organizations/org-a/dossiers/d-1/contract.pdf',
      });

      expect(() =>
        storageService.validateUpload(
          {
            buffer: xlsxBuffer,
            originalname: 'budget.xlsx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
          'import',
        ),
      ).not.toThrow();
    });

    it('accepts .doc, .ppt, and .pptx under document and attachment policies and rejects spoofed headers or imports', () => {
      const ole2Buffer = Buffer.from([
        0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00,
      ]);
      const zipBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

      expect(
        storageService.validateUpload(
          {
            buffer: ole2Buffer,
            originalname: 'proposal.doc',
            mimetype: 'application/msword',
          },
          'document',
        ),
      ).toEqual({
        extension: '.doc',
        mimeType: 'application/msword',
        isRasterImage: false,
      });

      expect(
        storageService.validateUpload(
          {
            buffer: ole2Buffer,
            originalname: 'slides.ppt',
            mimetype: 'application/vnd.ms-powerpoint',
          },
          'attachment',
        ),
      ).toEqual({
        extension: '.ppt',
        mimeType: 'application/vnd.ms-powerpoint',
        isRasterImage: false,
      });

      expect(
        storageService.validateUpload(
          {
            buffer: zipBuffer,
            originalname: 'deck.pptx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          },
          'document',
        ),
      ).toEqual({
        extension: '.pptx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        isRasterImage: false,
      });

      // Spoofed magic bytes (ZIP bytes disguised as .doc, PE/EXE bytes as .pptx, XML markup)
      expect(() =>
        storageService.validateUpload(
          {
            buffer: zipBuffer,
            originalname: 'not-ole2.doc',
            mimetype: 'application/msword',
          },
          'document',
        ),
      ).toThrow(BadRequestException);

      expect(() =>
        storageService.validateUpload(
          {
            buffer: Buffer.from('MZ\x90\x00fake-exe'),
            originalname: 'malware.pptx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          },
          'document',
        ),
      ).toThrow(BadRequestException);

      expect(() =>
        storageService.validateUpload(
          {
            buffer: ole2Buffer,
            originalname: 'legacy.doc',
            mimetype: 'application/msword',
          },
          'import',
        ),
      ).toThrow(BadRequestException);

      // Zero-byte files and spoofed .exe / .svg masquerading as .docx
      expect(() =>
        storageService.validateUpload(
          {
            buffer: Buffer.alloc(0),
            originalname: 'empty.pdf',
            mimetype: 'application/pdf',
          },
          'document',
        ),
      ).toThrow(BadRequestException);

      expect(() =>
        storageService.validateUpload(
          {
            buffer: Buffer.from('MZ\x90\x00spoofed-pe'),
            originalname: 'trojan.docx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
          'document',
        ),
      ).toThrow(BadRequestException);

      expect(() =>
        storageService.validateUpload(
          {
            buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
            originalname: 'xss.docx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
          'document',
        ),
      ).toThrow(BadRequestException);
    });

    it('rejects .svg, .html, .xml, and disguised PNG/XLSX payloads across policies', async () => {
      await expect(
        storageService.uploadFile(
          {
            buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
            originalname: 'vector.svg',
            mimetype: 'image/svg+xml',
          },
          'org-a/attachments/vector.svg',
          'attachment',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        storageService.uploadFile(
          {
            buffer: Buffer.from('<html><script>alert(1)</script></html>'),
            originalname: 'fake.png',
            mimetype: 'image/png',
          },
          'org-a/attachments/fake.png',
          'attachment',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(() =>
        storageService.validateUpload(
          {
            buffer: Buffer.from('<?xml version="1.0"?><workbook/>'),
            originalname: 'budget.xlsx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
          'import',
        ),
      ).toThrow(BadRequestException);

      expect(() =>
        storageService.validateUpload(
          {
            buffer: Buffer.from('<html><body>xss</body></html>'),
            originalname: 'leads.csv',
            mimetype: 'text/csv',
          },
          'import',
        ),
      ).toThrow(BadRequestException);
    });

    it('blocks path traversal attempts in object keys', async () => {
      const pngBuffer = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);

      await expect(
        storageService.uploadFile(
          {
            buffer: pngBuffer,
            originalname: 'escape.png',
            mimetype: 'image/png',
          },
          'org-a/../../etc/passwd.png',
          'attachment',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Purpose-Bound Download Tokens & Authorized Delivery', () => {
    it('serves signed document downloads to same-org user with nosniff and rejects cross-org & mismatched token secrets', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\n%Contract');
      const objectKey = 'organizations/org-a/dossiers/dos-1/contract.pdf';
      await storageService.uploadFile(
        {
          buffer: pdfBuffer,
          originalname: 'contract.pdf',
          mimetype: 'application/pdf',
        },
        objectKey,
        'document',
      );

      const signedPath = await storageService.getSignedDownloadUrl(
        objectKey,
        'contract.pdf',
        600,
        'org-a',
      );
      expect(signedPath).toMatch(/^\/api\/files\/download\?token=/);

      const token = new URL(`http://localhost${signedPath}`).searchParams.get(
        'token',
      )!;

      // Cross-purpose check: signing with "access" secret must NOT verify as "file-download"
      const wrongPurposeToken = await new JwtService().signAsync(
        { objectKey, organizationId: 'org-a', purpose: 'file-download' },
        { secret: derivePurposeSecret(jwtMasterSecret, 'access') },
      );
      await expect(
        storageService.verifyDownloadToken(wrongPurposeToken),
      ).rejects.toThrow(UnauthorizedException);

      // Cross-org access denied
      const resDenied = {
        setHeader: jest.fn(),
        sendFile: jest.fn(),
        redirect: jest.fn(),
      } as any;
      await expect(
        controller.downloadByToken(orgBUser, token, undefined, resDenied),
      ).rejects.toThrow(ForbiddenException);

      // Same-org download succeeds with security headers
      const resAllowed = {
        setHeader: jest.fn(),
        sendFile: jest.fn(),
        redirect: jest.fn(),
      } as any;
      await controller.downloadByToken(orgAUser, token, 'true', resAllowed);

      expect(resAllowed.setHeader).toHaveBeenCalledWith(
        'X-Content-Type-Options',
        'nosniff',
      );
      expect(resAllowed.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        expect.stringContaining('attachment;'),
      );
      expect(resAllowed.sendFile).toHaveBeenCalledWith(
        expect.stringContaining('contract.pdf'),
      );
    });
  });

  describe('Cloudinary Authenticated Mode', () => {
    it('uploads and signs downloads using type=authenticated rather than public upload', async () => {
      const cloudinaryConfig = {
        get: jest.fn((key: string) => {
          if (key === 'storage.cloudName') return 'demo-cloud';
          if (key === 'storage.apiKey') return 'demo-key';
          if (key === 'storage.apiSecret') return 'demo-secret';
          if (key === 'storage.folder') return 'skylux';
          if (key === 'storage.uploadDir') return tempUploadDir;
          if (key === 'JWT_SECRET' || key === 'app.jwtSecret')
            return jwtMasterSecret;
          return undefined;
        }),
      } as unknown as ConfigService;

      const cloudStorage = new StorageService(
        cloudinaryConfig,
        new JwtService(),
      );
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            secure_url: 'https://res.cloudinary.com/demo/authenticated/doc.pdf',
            public_id: 'skylux/org-a/doc.pdf',
            resource_type: 'raw',
          }),
        } as any);

      const uploadResult = await cloudStorage.uploadFile(
        {
          buffer: Buffer.from('%PDF-1.4\n%Cloud'),
          originalname: 'doc.pdf',
          mimetype: 'application/pdf',
        },
        'organizations/org-a/dossiers/d-1/doc.pdf',
        'document',
      );

      const uploadForm = fetchMock.mock.calls[0][1]?.body as FormData;
      expect(uploadForm.get('type')).toBe('authenticated');
      expect(uploadResult.publicUrl).toBeUndefined();

      const signedUrl = await cloudStorage.getSignedDownloadUrl(
        'organizations/org-a/dossiers/d-1/doc.pdf',
        'doc.pdf',
        300,
        'org-a',
      );
      expect(signedUrl).toContain('type=authenticated');
      expect(signedUrl).toContain('signature=');

      const signedImageUrl = await cloudStorage.getSignedDownloadUrl(
        'organizations/org-a/dossiers/d-1/photo.png',
        'photo.png',
        300,
        'org-a',
      );
      expect(signedImageUrl).toContain('format=png');
    });
  });

  describe('Shared UPLOAD_POLICY_CONFIG & storeValidatedUpload Seam', () => {
    it('defines centralized policy caps and extensions across import, document, and attachment', () => {
      expect(UPLOAD_POLICY_CONFIG.import.maxFileSizeBytes).toBe(10 * 1024 * 1024);
      expect(UPLOAD_POLICY_CONFIG.document.maxFileSizeBytes).toBe(50 * 1024 * 1024);
      expect(UPLOAD_POLICY_CONFIG.attachment.maxFileSizeBytes).toBe(10 * 1024 * 1024);
      expect(UPLOAD_POLICY_CONFIG.attachment.allowedExtensions).toEqual(
        expect.arrayContaining(['.doc', '.ppt', '.pptx']),
      );
    });

    it('rejects files exceeding policy size limit and persists valid uploads via storeValidatedUpload', async () => {
      await expect(
        storageService.storeValidatedUpload({
          file: {
            buffer: Buffer.from('%PDF-1.4\n%Small'),
            originalname: '../report.pdf',
            mimetype: 'application/pdf',
            size: 11 * 1024 * 1024, // exceeds 10MB attachment limit
          },
          policy: 'attachment',
          keyPrefix: 'org-a/attachments/2026/12/user-a',
        }),
      ).rejects.toThrow(BadRequestException);

      const stored = await storageService.storeValidatedUpload({
        file: {
          buffer: Buffer.from('%PDF-1.4\n%ValidUpload'),
          originalname: '../dir/report" final\r\n.pdf',
          mimetype: 'application/pdf',
        },
        policy: 'document',
        keyPrefix: 'org-a/dossiers/dos-1',
      });

      expect(stored.objectKey).toMatch(/^org-a\/dossiers\/dos-1\/.+\.pdf$/);
      expect(stored.originalName).toBe('report final.pdf');
      expect(stored.mimeType).toBe('application/pdf');
      expect(stored.isRasterImage).toBe(false);

      const longBase = 'a'.repeat(270);
      const storedLong = await storageService.storeValidatedUpload({
        file: {
          buffer: Buffer.from('%PDF-1.4\n%ValidLong'),
          originalname: `${longBase}.pdf`,
          mimetype: 'application/pdf',
        },
        policy: 'document',
        keyPrefix: 'org-a/dossiers/dos-1',
      });
      expect(storedLong.originalName.length).toBeLessThanOrEqual(255);
      expect(storedLong.originalName).toMatch(/\.pdf$/);
    });
  });
});

