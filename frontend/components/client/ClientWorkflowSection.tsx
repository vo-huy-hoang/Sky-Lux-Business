'use client';

import React, { useState } from 'react';
import { CheckCircleFilled, ArrowRightOutlined } from '@ant-design/icons';
import { ClientSectionHeader } from './ClientSectionHeader';
import { RevealBlock } from './RevealBlock';

const workflowSteps = [
  {
    step: '01',
    shortLabel: 'Kinh doanh',
    role: 'Kinh doanh (Sales)',
    title: 'Tiếp nhận & bóc tách dự toán Excel',
    description:
      'Chuyên viên kinh doanh tải lên file Excel dự toán mẫu. Hàng đợi BullMQ tự động bóc tách doanh thu, chi phí và khởi tạo hồ sơ tour ở trạng thái DRAFT.',
    deliverable: 'Hồ sơ Tour DRAFT + Bảng dự toán V1',
  },
  {
    step: '02',
    shortLabel: 'Điều hành',
    role: 'Điều hành (Operator)',
    title: 'Khảo giá Net & gán nhà cung cấp',
    description:
      'Điều hành làm việc với khách sạn, nhà xe, nhà hàng và vé tham quan để chốt giá Net, tách VAT và cân đối biên lợi nhuận an toàn trước khi trình duyệt.',
    deliverable: 'Chi phí Cost Lines chi tiết + Gán Nhà cung cấp',
  },
  {
    step: '03',
    shortLabel: 'Ban Giám Đốc',
    role: 'Ban Giám Đốc (CEO)',
    title: 'Phê duyệt giá thương mại & đóng băng',
    description:
      'Ban Giám Đốc đối chiếu biên lợi nhuận gộp (Gross Margin %) so với kế hoạch. Một thao tác phê duyệt sẽ đóng băng giá, kích hoạt ký hợp đồng và thu cọc.',
    deliverable: 'Hồ sơ APPROVED + Khóa sửa số tiền dự toán',
  },
  {
    step: '04',
    shortLabel: 'Triển khai',
    role: 'Điều hành Tour',
    title: 'Điều phối dịch vụ & lịch khởi hành',
    description:
      'Phân công hướng dẫn viên, đặt cọc dịch vụ và theo dõi checklist vận hành; hệ thống tự động nhắc hạn cọc đối tác trước 48 giờ để bảo đảm không trễ giữ chỗ.',
    deliverable: 'Checklist hoàn tất + Lịch khởi hành đoàn tour',
  },
  {
    step: '05',
    shortLabel: 'Kế toán',
    role: 'Kế toán & Giám Đốc',
    title: 'Đối soát thực tế & khóa sổ vĩnh viễn',
    description:
      'Sau khi đoàn hoàn tất, kế toán đối soát toàn bộ phiếu thu từ khách và chứng từ chi đối tác, xác nhận chênh lệch thực tế và khóa hồ sơ (LOCKED) bất biến.',
    deliverable: 'Quyết toán tài chính + Đóng băng chứng từ vĩnh viễn',
  },
];

const DIAL_CIRCUMFERENCE = 2 * Math.PI * 36;

export function ClientWorkflowSection() {
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const currentStep = workflowSteps[activeStepIndex];
  const progressRatio = (activeStepIndex + 1) / workflowSteps.length;
  const dashOffset = DIAL_CIRCUMFERENCE * (1 - progressRatio);

  return (
    <section
      id="workflow"
      className="relative scroll-mt-24 sm:scroll-mt-28 py-24 md:py-32 bg-[var(--color-primary-950)] text-white overflow-hidden select-none"
    >
      {/* Signature Rotating Concentric Orbital Rings (Synced Motion with Hero) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <div className="relative w-[780px] h-[780px] rounded-full border border-dashed border-white/[0.08] hero-orbit-ccw">
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[var(--color-gold)]/70" />
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white/30" />
        </div>
        <div className="absolute w-[520px] h-[520px] rounded-full border border-white/[0.06] hero-orbit-cw">
          <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-2 rounded-full bg-[var(--color-gold)] ring-4 ring-[var(--color-gold)]/15" />
        </div>
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <ClientSectionHeader
          tone="dark"
          eyebrow="Quy trình vận hành khép kín"
          titlePrimary="Năm giai đoạn từ báo giá"
          titleAccent="đến quyết toán khóa sổ hồ sơ tour"
          description="Mọi phòng ban vận hành trên một trục quy trình xuyên suốt, triệt tiêu sai sót chuyển giao và giữ dòng tiền minh bạch."
        />

        <RevealBlock delayMs={100}>
          {/* Symmetrical Horizontal 5-Step Progress Track */}
          <div
            role="tablist"
            aria-label="5 giai đoạn quy trình vận hành"
            className="grid grid-cols-2 sm:grid-cols-5 border-b border-white/15 mb-12 sm:mb-14"
          >
            {workflowSteps.map((item, index) => {
              const isActive = activeStepIndex === index;
              return (
                <button
                  key={item.step}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveStepIndex(index)}
                  className={`group relative py-4 px-3 text-left sm:text-center transition-colors duration-200 cursor-pointer ${
                    isActive ? 'text-white' : 'text-white/50 hover:text-white/85'
                  }`}
                >
                  <div className="text-[11px] font-bold tracking-[0.18em] uppercase tabular-nums text-[#f0c75e]/90 mb-1">
                    Bước {item.step}
                  </div>
                  <div className="text-sm font-bold tracking-tight">
                    {item.shortLabel}
                  </div>
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--color-gold)] rounded-full transition-transform duration-300 origin-center ${
                      isActive ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Open Architectural Stage */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left: Oversized Step Numeral + Animated Crossfade Copy */}
            <div
              key={currentStep.step}
              className="lg:col-span-7 animate-fade-in"
            >
              <div className="flex items-start gap-5 sm:gap-7">
                <div
                  aria-hidden="true"
                  className="hidden sm:block text-[72px] lg:text-[88px] font-extrabold leading-none tracking-tighter text-white/[0.1] tabular-nums select-none pt-1"
                >
                  {currentStep.step}
                </div>

                <div>
                  <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f0c75e] mb-3">
                    Giai đoạn {currentStep.step} · {currentStep.role}
                  </div>

                  <h3 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug mb-4">
                    {currentStep.title}
                  </h3>

                  <p className="text-sm sm:text-base text-white/75 leading-relaxed max-w-xl">
                    {currentStep.description}
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Kinetic Orbital Progress Dial Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/12 bg-white/[0.04] backdrop-blur-xs p-6 sm:p-8 space-y-6">
                <div className="flex items-center gap-5">
                  {/* Animated SVG Ring Dial */}
                  <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                    <svg
                      viewBox="0 0 88 88"
                      className="w-full h-full -rotate-90"
                      aria-hidden="true"
                    >
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="2.5"
                        fill="none"
                      />
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        stroke="var(--color-gold)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={DIAL_CIRCUMFERENCE}
                        strokeDashoffset={dashOffset}
                        className="transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      />
                    </svg>
                    <span className="absolute text-sm font-extrabold text-white tabular-nums">
                      {Math.round(progressRatio * 100)}%
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/50 mb-1.5">
                      Kết quả bàn giao
                    </div>
                    <div className="flex items-start gap-2 text-sm font-semibold text-white leading-snug">
                      <CheckCircleFilled
                        aria-hidden="true"
                        className="text-[var(--color-gold-strong)] mt-0.5 shrink-0"
                      />
                      <span>{currentStep.deliverable}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-5 border-t border-white/10 flex items-center justify-between gap-4">
                  <span className="text-xs font-medium text-white/55 tabular-nums">
                    {activeStepIndex + 1} / {workflowSteps.length} giai đoạn
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveStepIndex((prev) => (prev + 1) % workflowSteps.length)
                    }
                    className="relative overflow-hidden pl-5 pr-2 py-2 rounded-full bg-white hover:bg-[var(--color-primary-soft)] text-[var(--color-primary-950)] text-xs font-bold shadow-sm active:scale-[0.98] transition-all duration-200 cursor-pointer inline-flex items-center gap-2.5 group"
                  >
                    <span className="relative z-10">Giai đoạn tiếp theo</span>
                    <span className="relative z-10 w-6 h-6 rounded-full bg-[var(--color-primary-950)] text-white flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5">
                      <ArrowRightOutlined aria-hidden="true" className="text-[10px]" />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </RevealBlock>
      </div>
    </section>
  );
}
