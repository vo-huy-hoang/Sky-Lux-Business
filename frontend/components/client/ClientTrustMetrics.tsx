'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRightOutlined } from '@ant-design/icons';
import { useIsLoggedIn } from '@/hooks/use-is-logged-in';
import { ClientSectionHeader } from './ClientSectionHeader';
import { RevealBlock } from './RevealBlock';

const trustMetrics = [
  {
    value: '6 Nấc',
    label: 'Duyệt giá bất biến',
    hint: 'Khóa giá chống gian lận',
    accentClass: 'text-[var(--color-primary-900)]',
  },
  {
    value: '100%',
    label: 'Tự chủ hạ tầng',
    hint: 'On-Premise hoặc Cloud riêng',
    accentClass: 'text-[var(--color-gold)]',
  },
  {
    value: '0 VNĐ',
    label: 'Phí bên thứ ba',
    hint: 'Vận hành độc lập hoàn toàn',
    accentClass: 'text-[var(--color-primary-700)]',
  },
  {
    value: '18,2',
    label: 'NUMERIC(18,2)',
    hint: 'Bảo toàn từng xu lẻ',
    accentClass: 'text-[var(--color-success)]',
  },
];

const architecturalPillars = [
  {
    num: '01',
    title: 'Hạ tầng tự chủ riêng biệt',
    description:
      'Toàn bộ dữ liệu lưu trên máy chủ On-Premise hoặc Cloud riêng, toàn quyền kiểm soát và sao lưu chủ động.',
  },
  {
    num: '02',
    title: 'Bảo toàn số dư NUMERIC(18,2)',
    description:
      'Doanh thu, chi phí đối tác và tỷ giá ngoại tệ xử lý qua kiểu số thực chính xác cao của PostgreSQL.',
  },
  {
    num: '03',
    title: 'Phân quyền RBAC nghiêm ngặt',
    description:
      'Sales quản lý khách hàng phụ trách, Điều hành kiểm soát NCC, Giám đốc nắm trọn bức tranh tài chính.',
  },
];

export function ClientTrustMetrics() {
  const isLoggedIn = useIsLoggedIn();

  return (
    <section
      id="trust"
      className="relative scroll-mt-24 sm:scroll-mt-28 pt-24 pb-24 md:pt-32 md:pb-32 bg-[var(--color-surface)] overflow-hidden select-none"
    >
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <ClientSectionHeader
          eyebrow="Cam kết nền tảng doanh nghiệp"
          titlePrimary="Kiến trúc tự chủ 100%"
          titleAccent="và hiệu năng vận hành bền bỉ"
          description="Xây dựng trên nền tảng công nghệ độc lập, bảo đảm an toàn dữ liệu khách hàng và không phát sinh chi phí duy trì bên thứ ba."
        />

        {/* Pure Symmetrical Typographic Stat Strip */}
        <RevealBlock delayMs={80}>
          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--color-divider)] divide-y sm:divide-y-0 lg:divide-x divide-[var(--color-divider)] mb-14 sm:mb-16">
            {trustMetrics.map((metric) => (
              <div key={metric.label} className="py-8 px-5 text-center">
                <div
                  className={`text-3xl sm:text-4xl lg:text-[48px] font-extrabold tracking-tight leading-none tabular-nums ${metric.accentClass}`}
                >
                  {metric.value}
                </div>
                <div className="text-sm font-bold text-[var(--color-text)] mt-3.5">
                  {metric.label}
                </div>
                <p className="text-xs text-[var(--color-text-muted)] mt-1">
                  {metric.hint}
                </p>
              </div>
            ))}
          </div>
        </RevealBlock>

        {/* 3 Clean Numbered Editorial Pillars (Zero Generic Icon Circles) */}
        <RevealBlock delayMs={140}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-10 pb-20 sm:pb-24 border-b border-[var(--color-divider)]">
            {architecturalPillars.map((pillar) => (
              <div key={pillar.num} className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold tabular-nums text-[var(--color-gold)]">
                    {pillar.num}
                  </span>
                  <span
                    aria-hidden="true"
                    className="w-8 h-[1.5px] bg-[var(--color-gold)]/70 rounded-full"
                  />
                </div>
                <h3 className="font-bold text-base sm:text-lg text-[var(--color-text)] tracking-tight">
                  {pillar.title}
                </h3>
                <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                  {pillar.description}
                </p>
              </div>
            ))}
          </div>
        </RevealBlock>

        {/* Closing Kinetic Orbital Finale (Direct Symmetry with ClientHero) */}
        <RevealBlock delayMs={180}>
          <div className="relative pt-24 sm:pt-28 pb-6 text-center flex flex-col items-center overflow-hidden">
            {/* Dot Matrix + Rotating Concentric Rings Identical in Spirit to Hero */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd4d0_1px,transparent_1px)] [background-size:26px_26px] opacity-30"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="relative w-[420px] h-[420px] sm:w-[500px] sm:h-[500px] rounded-full border border-dashed border-[var(--color-primary-900)]/[0.11] hero-orbit-ccw">
                <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[var(--color-primary-700)]/35" />
              </div>
              <div className="absolute w-[290px] h-[290px] sm:w-[340px] sm:h-[340px] rounded-full border border-[var(--color-primary-900)]/[0.08] hero-orbit-cw">
                <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-2 rounded-full bg-[var(--color-gold)]/85 ring-4 ring-[var(--color-gold)]/15" />
              </div>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(255,255,255,0.92)_100%)]"
            />

            <div className="relative z-10 max-w-2xl mx-auto flex flex-col items-center">
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--color-primary-700)] mb-3">
                OPTRIP · One Platform. Every Trip
              </span>
              <h3 className="text-2xl sm:text-4xl font-extrabold text-[var(--color-text)] tracking-tight leading-snug [text-wrap:balance]">
                Sẵn sàng vận hành đồng bộ trên{' '}
                <span className="text-[var(--color-primary-900)]">
                  một nền tảng duy nhất
                </span>
              </h3>
              <div
                aria-hidden="true"
                className="w-14 h-[2px] bg-[var(--color-gold)] rounded-full my-6"
              />
              <p className="text-sm sm:text-base text-[var(--color-text-muted)] mb-9 max-w-xl">
                Kết nối xuyên suốt Sales, Điều hành, Kế toán và Ban Giám Đốc ngay hôm nay.
              </p>
              <Link href={isLoggedIn ? '/dashboard' : '/login'}>
                <button
                  type="button"
                  className="relative overflow-hidden min-h-[48px] pl-7 pr-2.5 py-2 rounded-full bg-[var(--color-primary-900)] hover:bg-[var(--color-primary-800)] text-white font-bold text-sm sm:text-[15px] shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-200 inline-flex items-center gap-3.5 group cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out bg-[linear-gradient(105deg,transparent_25%,rgba(255,255,255,0.16)_50%,transparent_75%)]"
                  />
                  <span className="relative z-10">
                    {isLoggedIn ? 'Vào Bảng Điều Khiển' : 'Đăng ký Demo ngay'}
                  </span>
                  <span className="relative z-10 w-8 h-8 rounded-full bg-white/15 flex items-center justify-center transition-all duration-200 group-hover:translate-x-0.5 group-hover:bg-white/25">
                    <ArrowRightOutlined aria-hidden="true" className="text-[13px]" />
                  </span>
                </button>
              </Link>
            </div>
          </div>
        </RevealBlock>
      </div>
    </section>
  );
}
