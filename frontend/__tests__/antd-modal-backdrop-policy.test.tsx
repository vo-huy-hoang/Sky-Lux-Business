import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Modal } from 'antd';
import { AntdProvider } from '@/components/providers/antd-provider';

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

  const originalGetComputedStyle = window.getComputedStyle;
  window.getComputedStyle = function (elt: Element, pseudoElt?: string | null) {
    if (pseudoElt) {
      return { width: '0px', height: '0px', getPropertyValue: () => '' } as any;
    }
    return originalGetComputedStyle.call(this, elt);
  };
});

describe('Global AntdProvider modal close policy', () => {
  it('prevents closing on backdrop click while allowing close via X button and ESC key', () => {
    const onCancel = jest.fn();

    render(
      <AntdProvider>
        <Modal open title="Thêm công việc" onCancel={onCancel}>
          <div>Nội dung form</div>
        </Modal>
      </AntdProvider>,
    );

    expect(screen.getByText('Thêm công việc')).toBeInTheDocument();

    // 1. Clicking outside on the backdrop wrap must NOT dismiss the modal
    const modalWrap = document.querySelector('.ant-modal-wrap') as HTMLElement;
    expect(modalWrap).toBeInTheDocument();
    fireEvent.mouseDown(modalWrap);
    fireEvent.click(modalWrap);
    expect(onCancel).not.toHaveBeenCalled();

    // 2. Pressing ESC key MUST close the modal
    fireEvent.keyDown(modalWrap, { key: 'Escape', keyCode: 27, which: 27 });
    expect(onCancel).toHaveBeenCalledTimes(1);

    // 3. Clicking the X close button (viVN locale: aria-label="Đóng") MUST close the modal
    const closeButton = screen.getByRole('button', { name: 'Đóng' });
    fireEvent.click(closeButton);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
