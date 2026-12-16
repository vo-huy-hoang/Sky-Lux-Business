import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ImportUploadZone } from '@/app/main/imports/components/ImportUploadZone';
import { ImportErrorSidebar } from '@/app/main/imports/components/ImportErrorSidebar';
import { UPLOAD_POLICY_CONFIG, isFileWithinPolicySize } from '@/lib/upload-policy';
import {
  ATTACHMENT_ACCEPT_ATTR,
  ATTACHMENT_ALLOWED_EXTENSIONS,
  ATTACHMENT_UPLOAD_LIMITS,
} from '@/types/attachment';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: jest.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    })),
  });
});

describe('Ticket 01: Shared Frontend Upload Policy & Import UI Parity', () => {
  it('defines synchronized upload policy limits matching backend UPLOAD_POLICY_CONFIG', () => {
    expect(UPLOAD_POLICY_CONFIG.import.maxFileSizeBytes).toBe(10 * 1024 * 1024);
    expect(UPLOAD_POLICY_CONFIG.import.maxFileSizeMb).toBe(10);
    expect(UPLOAD_POLICY_CONFIG.import.extensions).toEqual(['.xlsx', '.xls', '.csv']);
    expect(UPLOAD_POLICY_CONFIG.import.accept).toBe('.xlsx,.xls,.csv');

    expect(UPLOAD_POLICY_CONFIG.chat.maxFileSizeBytes).toBe(15 * 1024 * 1024);
    expect(UPLOAD_POLICY_CONFIG.chat.extensions).toEqual(
      expect.arrayContaining(['.doc', '.docx', '.pdf', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.png']),
    );

    expect(UPLOAD_POLICY_CONFIG.document.maxFileSizeBytes).toBe(50 * 1024 * 1024);
    expect(UPLOAD_POLICY_CONFIG.attachment.maxFileSizeBytes).toBe(10 * 1024 * 1024);

    expect(ATTACHMENT_UPLOAD_LIMITS.maxFileSizeBytes).toBe(UPLOAD_POLICY_CONFIG.attachment.maxFileSizeBytes);
    expect(ATTACHMENT_ALLOWED_EXTENSIONS).toEqual(UPLOAD_POLICY_CONFIG.attachment.extensions);
    expect(ATTACHMENT_ACCEPT_ATTR).toBe(UPLOAD_POLICY_CONFIG.attachment.accept);

    expect(isFileWithinPolicySize({ size: 10 * 1024 * 1024 }, 'import')).toBe(true);
    expect(isFileWithinPolicySize({ size: 10 * 1024 * 1024 + 1 }, 'import')).toBe(false);
  });

  it('displays 10MB limit and .xlsx, .xls, .csv extensions in ImportUploadZone', () => {
    const { container } = render(
      <ImportUploadZone
        onDownloadSample={jest.fn()}
        onUploadFile={jest.fn()}
        isUploading={false}
      />,
    );

    expect(screen.getByText(/tối đa 10MB/i)).toBeInTheDocument();
    expect(screen.getByText(/\.xlsx, \.xls, \.csv/i)).toBeInTheDocument();
    expect(screen.queryByText(/20MB/i)).not.toBeInTheDocument();

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).toHaveAttribute('accept', UPLOAD_POLICY_CONFIG.import.accept);
  });

  it('blocks files larger than 10MB client-side without invoking onUploadFile', () => {
    const onUploadFile = jest.fn();
    const { container } = render(
      <ImportUploadZone
        onDownloadSample={jest.fn()}
        onUploadFile={onUploadFile}
        isUploading={false}
      />,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const oversizedFile = new File(['x'], 'too-large.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(oversizedFile, 'size', {
      value: UPLOAD_POLICY_CONFIG.import.maxFileSizeBytes + 1,
    });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });
    expect(onUploadFile).not.toHaveBeenCalled();
  });

  it('displays unified format and 10MB rule in ImportErrorSidebar', () => {
    render(<ImportErrorSidebar />);

    expect(screen.getByText(/\.xlsx, \.xls, \.csv \(tối đa 10MB\)/i)).toBeInTheDocument();
  });
});
