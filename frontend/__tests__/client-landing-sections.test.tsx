import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

jest.mock('@/hooks/use-is-logged-in', () => ({
  useIsLoggedIn: () => false,
}));

import { RevealBlock } from '@/components/client/RevealBlock';
import { ClientFeaturesBento } from '@/components/client/ClientFeaturesBento';
import { ClientWorkflowSection } from '@/components/client/ClientWorkflowSection';
import { ClientTrustMetrics } from '@/components/client/ClientTrustMetrics';
import { ClientFooter } from '@/components/client/ClientFooter';

describe('Kinetic Editorial Client Landing Page Sections', () => {
  it('switches 4 operational pillars in ClientFeaturesBento and updates the orbital visual stage', () => {
    render(<ClientFeaturesBento />);

    expect(screen.getByText('Bốn trụ cột vận hành')).toBeInTheDocument();
    expect(screen.getByText('1.2s')).toBeInTheDocument();
    expect(screen.getByText('Trụ cột 01')).toBeInTheDocument();

    const financeTab = screen.getByRole('tab', {
      name: /Độ chính xác tài chính/i,
    });
    expect(financeTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(financeTab);

    expect(financeTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Trụ cột 04')).toBeInTheDocument();
    expect(screen.getByText('21.4%')).toBeInTheDocument();
  });

  it('switches workflow steps via horizontal editorial tab rail and advances orbital progress dial', () => {
    render(<ClientWorkflowSection />);

    expect(screen.getByText('Giai đoạn 01 · Kinh doanh (Sales)')).toBeInTheDocument();
    expect(screen.getByText('20%')).toBeInTheDocument();

    const stepThreeTab = screen.getByRole('tab', {
      name: /Ban Giám Đốc/i,
    });
    expect(stepThreeTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(stepThreeTab);
    expect(stepThreeTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Giai đoạn 03 · Ban Giám Đốc (CEO)')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Giai đoạn tiếp theo/i }));
    expect(screen.getByText('Giai đoạn 04 · Điều hành Tour')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
  });

  it('renders RevealBlock deterministically without SSR/client initial class divergence and reveals on mount fallback', async () => {
    const { container } = render(
      <RevealBlock delayMs={80}>
        <span>Nội dung trang chủ</span>
      </RevealBlock>,
    );

    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveClass('transition-all');

    await waitFor(() => {
      expect(wrapper).toHaveClass('opacity-100');
      expect(wrapper).toHaveClass('translate-y-0');
    });
  });

  it('omits stray wavy SVG dash path in ClientFeaturesBento orbital stage', () => {
    const { container } = render(<ClientFeaturesBento />);
    expect(container.querySelector('.orbital-dash-flow')).toBeNull();
  });

  it('renders typographic Trust Metrics strip, numbered pillars, closing orbital CTA, and Footer', () => {
    render(
      <>
        <ClientTrustMetrics />
        <ClientFooter />
      </>,
    );

    expect(screen.getByText('6 Nấc')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('0 VNĐ')).toBeInTheDocument();
    expect(screen.getByText('18,2')).toBeInTheDocument();
    expect(screen.getByText('Hạ tầng tự chủ riêng biệt')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Đăng ký Demo ngay/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/contact@optrip\.vn/i)).toBeInTheDocument();
  });
});
