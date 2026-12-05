'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface RevealBlockProps {
  children: React.ReactNode;
  className?: string;
  /** Độ trễ staggered animation tính theo ms */
  delayMs?: number;
}

/**
 * Khối hiệu ứng xuất hiện đồng bộ với Hero (`0.65s cubic-bezier(0.16, 1, 0.3, 1)`).
 * Khởi tạo trạng thái đồng nhất giữa Server & Client để tránh React hydration mismatch,
 * rồi kích hoạt hiệu ứng qua IntersectionObserver sau khi mount.
 */
export function RevealBlock({
  children,
  className = '',
  delayMs = 0,
}: RevealBlockProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof window.IntersectionObserver !== 'function') {
      const rafId = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(rafId);
    }

    const observer = new window.IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -32px 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-[650ms] ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
      } ${className}`}
    >
      {children}
    </div>
  );
}
