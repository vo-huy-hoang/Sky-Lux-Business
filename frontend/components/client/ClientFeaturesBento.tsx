'use client';

import React, { useState } from 'react';
import { ArrowRightOutlined } from '@ant-design/icons';
import { ClientSectionHeader } from './ClientSectionHeader';
import { RevealBlock } from './RevealBlock';

interface FeaturePillar {
  id: 'excel' | 'lock' | 'supplier' | 'finance';
  num: string;
  tag: string;
  title: string;
  summary: string;
  orbitTitle: string;
  orbitMetric: string;
  orbitSub: string;
  nodes: readonly [string, string, string];
}

const PILLARS: readonly FeaturePillar[] = [
  {
    id: 'excel',
    num: '01',
    tag: 'SheetJS · BullMQ Queue',
    title: 'Bóc tách dự toán Excel tự động',
    summary:
      'Tải lên file dự toán quen thuộc — hệ thống tự động tách doanh thu, chi phí và đối soát tổng lệch trước khi lưu.',
    orbitTitle: 'Tự động chuẩn hóa bảng tính',
    orbitMetric: '1.2s',
    orbitSub: 'Bóc tách & đối soát đồng thời doanh thu – chi phí',
    nodes: ['Excel Đầu vào', 'Kiểm tra & Cảnh báo', 'Dự toán Chuẩn'],
  },
  {
    id: 'lock',
    num: '02',
    tag: 'Immutable State Lock',
    title: 'Phê duyệt giá & khóa sổ bất biến',
    summary:
      'Ngay khi Ban Giám Đốc bấm duyệt, dự toán tự động đóng băng và ghi vết Audit Trail, triệt tiêu chỉnh sửa trái phép.',
    orbitTitle: 'Khóa trạng thái 6 lớp',
    orbitMetric: 'APPROVED',
    orbitSub: 'Đóng băng giá bán thương mại & lưu vết kiểm toán',
    nodes: ['Nháp (Draft)', 'Thẩm định (Review)', 'Khóa sổ (Locked)'],
  },
  {
    id: 'supplier',
    num: '03',
    tag: 'Supplier Network CRM',
    title: 'Mạng lưới đối tác & cảnh báo hạn cọc',
    summary:
      'Quản lý tập trung khách sạn, nhà xe, vé máy bay và lịch sử giá Net; nhắc hạn đặt cọc tự động trước 48 giờ.',
    orbitTitle: 'Điều phối đối tác tập trung',
    orbitMetric: '48h',
    orbitSub: 'Cảnh báo sớm hạn thanh toán cọc đối tác theo tour',
    nodes: ['Khách sạn & Lưu trú', 'Vận chuyển & Vé', 'Lịch sử Chi phí'],
  },
  {
    id: 'finance',
    num: '04',
    tag: 'NUMERIC(18,2) Precision',
    title: 'Độ chính xác tài chính & biên lợi nhuận',
    summary:
      'Tách bạch giá trước thuế – sau thuế và chi phí đối tác theo chuẩn số thực chính xác cao, loại bỏ sai lệch làm tròn.',
    orbitTitle: 'Kiểm soát biên lợi nhuận thực',
    orbitMetric: '21.4%',
    orbitSub: 'Tính chính xác từng đồng doanh thu, VAT & lãi gộp',
    nodes: ['Doanh thu Net', 'Chi phí Đầu vào', 'Lợi nhuận Thực'],
  },
];

function PillarOrbitalVisual({ pillar }: { pillar: FeaturePillar }) {
  return (
    <div className="relative h-full min-h-[380px] sm:min-h-[430px] rounded-[2rem] border border-[var(--color-border)] bg-[var(--color-surface)] p-8 sm:p-10 flex flex-col justify-between overflow-hidden shadow-[0_24px_60px_-38px_rgba(0,66,48,0.16)]">
      {/* Dot Matrix Surface Echoing Hero */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd4d0_1px,transparent_1px)] [background-size:24px_24px] opacity-35"
      />

      {/* Ambient Edge Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,rgba(248,249,248,0.85)_100%)]"
      />

      {/* Concentric Kinetic Orbital Rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div className="relative w-[380px] h-[380px] sm:w-[450px] sm:h-[450px] rounded-full border border-dashed border-[var(--color-primary-900)]/[0.11] hero-orbit-ccw">
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[var(--color-primary-700)]/45" />
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[var(--color-gold)]/70" />
        </div>
        <div className="absolute w-[280px] h-[280px] sm:w-[330px] sm:h-[330px] rounded-full border border-[var(--color-primary-900)]/[0.09] hero-orbit-cw">
          <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[var(--color-gold)] ring-4 ring-[var(--color-gold)]/15" />
        </div>
      </div>

      {/* Top Architectural Index Bar */}
      <div className="relative z-10 flex items-center justify-between gap-4 border-b border-[var(--color-divider)] pb-4">
        <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-primary-700)] tabular-nums">
          Trụ cột {pillar.num}
        </span>
        <span className="text-[11px] font-medium text-[var(--color-text-muted)]">
          {pillar.tag}
        </span>
      </div>

      {/* Center Kinetic Focal Metric */}
      <div
        key={pillar.id}
        className="relative z-10 py-10 text-center flex flex-col items-center animate-fade-in"
      >
        <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[var(--color-primary-900)] tabular-nums">
          {pillar.orbitMetric}
        </div>
        <div
          aria-hidden="true"
          className="w-10 h-[2px] bg-[var(--color-gold)] rounded-full my-4"
        />
        <div className="text-sm sm:text-base font-bold text-[var(--color-text)]">
          {pillar.orbitTitle}
        </div>
        <p className="mt-1.5 text-xs sm:text-sm text-[var(--color-text-muted)] max-w-xs leading-relaxed">
          {pillar.orbitSub}
        </p>
      </div>

      {/* Bottom Connected 3-Node Track (Always Symmetrical) */}
      <div className="relative z-10 border-t border-[var(--color-divider)] pt-4 grid grid-cols-3 gap-2 text-center">
        {pillar.nodes.map((node, idx) => (
          <div key={node} className="flex flex-col items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${
                idx === 2
                  ? 'bg-[var(--color-primary-800)]'
                  : idx === 1
                    ? 'bg-[var(--color-gold)]'
                    : 'bg-[var(--color-border-input)]'
              }`}
            />
            <span className="text-[11px] font-semibold text-[var(--color-text-muted)] leading-tight">
              {node}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ClientFeaturesBento() {
  const [activeIndex, setActiveIndex] = useState(0);
  const currentPillar = PILLARS[activeIndex];

  return (
    <section
      id="features"
      className="relative scroll-mt-24 sm:scroll-mt-28 py-24 md:py-32 bg-[var(--color-surface)] border-t border-[var(--color-divider)] overflow-hidden select-none"
    >
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <ClientSectionHeader
          eyebrow="Chức năng chính hệ thống"
          titlePrimary="Bốn trụ cột vận hành"
          titleAccent="cho doanh nghiệp lữ hành"
          description="Loại bỏ thao tác phân mảnh giữa Sales, Điều hành và Kế toán bằng một dòng chảy dữ liệu thống nhất và trực quan."
        />

        <RevealBlock delayMs={120}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left: Perfectly Aligned 4-Row Architectural Index */}
            <div
              role="tablist"
              aria-label="4 trụ cột vận hành hệ thống"
              className="lg:col-span-5 flex flex-col justify-between divide-y divide-[var(--color-divider)] border-y border-[var(--color-divider)]"
            >
              {PILLARS.map((pillar, index) => {
                const isActive = activeIndex === index;
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveIndex(index)}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={`group w-full text-left py-6 px-4 sm:px-5 transition-all duration-300 cursor-pointer relative ${
                      isActive
                        ? 'bg-[var(--color-surface-muted)]'
                        : 'hover:bg-[var(--color-surface-hover)]'
                    }`}
                  >
                    {/* Crisp Vertical Gold Indicator Line */}
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-4 bottom-4 w-[2px] rounded-full transition-all duration-300 ${
                        isActive
                          ? 'bg-[var(--color-gold)] opacity-100 scale-y-100'
                          : 'bg-transparent opacity-0 scale-y-50'
                      }`}
                    />

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-baseline gap-3.5 min-w-0">
                        <span
                          className={`text-xs font-bold tabular-nums transition-colors ${
                            isActive
                              ? 'text-[var(--color-gold)]'
                              : 'text-[var(--color-text-soft)]'
                          }`}
                        >
                          {pillar.num}
                        </span>
                        <h3
                          className={`text-base sm:text-lg font-bold tracking-tight transition-colors ${
                            isActive
                              ? 'text-[var(--color-primary-900)]'
                              : 'text-[var(--color-text)] group-hover:text-[var(--color-primary-800)]'
                          }`}
                        >
                          {pillar.title}
                        </h3>
                      </div>

                      <ArrowRightOutlined
                        aria-hidden="true"
                        className={`text-xs shrink-0 transition-all duration-300 ${
                          isActive
                            ? 'text-[var(--color-primary-900)] translate-x-0 opacity-100'
                            : 'text-[var(--color-text-soft)] -translate-x-1 opacity-0 group-hover:opacity-60 group-hover:translate-x-0'
                        }`}
                      />
                    </div>

                    <p
                      className={`mt-2 pl-7 text-xs sm:text-sm leading-relaxed transition-colors duration-300 ${
                        isActive
                          ? 'text-[var(--color-text-muted)]'
                          : 'text-[var(--color-text-soft)] line-clamp-1'
                      }`}
                    >
                      {pillar.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Right: Kinetic Orbital Canvas Visual */}
            <div className="lg:col-span-7">
              <PillarOrbitalVisual pillar={currentPillar} />
            </div>
          </div>
        </RevealBlock>
      </div>
    </section>
  );
}
