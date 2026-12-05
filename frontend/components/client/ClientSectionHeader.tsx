'use client';

import React from 'react';
import { RevealBlock } from './RevealBlock';

export interface ClientSectionHeaderProps {
  /** Nhãn phân mục viết hoa gọn trên tiêu đề chính */
  eyebrow: string;
  /** Dòng tiêu đề thứ nhất */
  titlePrimary: string;
  /** Dòng tiêu đề thứ hai (nhấn màu thương hiệu hoặc vàng champagne trên nền tối) */
  titleAccent: string;
  /** Đoạn mô tả ngắn cân đối */
  description: string;
  /** Chủ đề sáng hoặc nền xanh đậm */
  tone?: 'light' | 'dark';
}

/**
 * Header biên tập căn giữa đồng bộ tỷ lệ chữ, thanh vàng champagne
 * và nhịp reveal của ClientHero trên toàn bộ trang landing.
 */
export function ClientSectionHeader({
  eyebrow,
  titlePrimary,
  titleAccent,
  description,
  tone = 'light',
}: ClientSectionHeaderProps) {
  const isDark = tone === 'dark';

  const eyebrowTextClass = isDark
    ? 'text-[#f0c75e]'
    : 'text-[var(--color-primary-700)]';
  const titleMainClass = isDark ? 'text-white' : 'text-[var(--color-text)]';
  const titleAccentClass = isDark
    ? 'text-[#f0c75e]'
    : 'text-[var(--color-primary-900)]';
  const descClass = isDark
    ? 'text-white/70'
    : 'text-[var(--color-text-muted)]';

  return (
    <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-16">
      <RevealBlock delayMs={0}>
        <div
          className={`inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.22em] mb-4 ${eyebrowTextClass}`}
        >
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 rounded-full bg-[var(--color-gold)]"
          />
          <span>{eyebrow}</span>
        </div>
      </RevealBlock>

      <RevealBlock delayMs={90}>
        <h2
          className={`text-2xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.2] tracking-[-0.025em] [text-wrap:balance] ${titleMainClass}`}
        >
          <span className="block">{titlePrimary}</span>
          <span className={`block ${titleAccentClass}`}>{titleAccent}</span>
        </h2>
      </RevealBlock>

      <RevealBlock delayMs={160}>
        <div
          aria-hidden="true"
          className="w-14 h-[2px] bg-[var(--color-gold)] rounded-full mx-auto my-6"
        />
      </RevealBlock>

      <RevealBlock delayMs={230}>
        <p
          className={`text-sm sm:text-base font-medium leading-relaxed max-w-2xl mx-auto [text-wrap:pretty] ${descClass}`}
        >
          {description}
        </p>
      </RevealBlock>
    </div>
  );
}
