'use client';

import React, { useState, useEffect } from 'react';
import { Modal } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import { themeTokens } from '@/lib/theme/tokens.config';

const STORAGE_KEY = 'optrip_cookie_consent_v1';
const COOKIE_ACTION_BASE_CLASS =
  'inline-flex min-h-[36px] cursor-pointer items-center justify-center text-xs font-bold transition-all active:scale-95';

export function ClientCookieConsent() {
  const [visible, setVisible] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  useEffect(() => {
    try {
      const consent = localStorage.getItem(STORAGE_KEY);
      if (!consent) {
        const timer = setTimeout(() => setVisible(true), 1200);
        return () => clearTimeout(timer);
      }
    } catch {
      // Fallback nếu localStorage bị chặn
    }
  }, []);

  const handleAccept = () => {
    try {
      localStorage.setItem(STORAGE_KEY, 'accepted');
    } catch {}
    setVisible(false);
  };

  const handleDecline = () => {
    try {
      localStorage.setItem(STORAGE_KEY, 'declined');
    } catch {}
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <>
      {/* Floating Bottom Capsule (centered via flexbox so viewport never overflows) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex justify-center px-3 sm:bottom-6 sm:px-6">
        <div className="pointer-events-auto relative w-full max-w-4xl animate-slide-up-center select-none rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/95 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.12)] backdrop-blur-xl sm:rounded-[1.6rem] sm:p-5">
          {/* Top-Right Close Button */}
          <button
            type="button"
            onClick={handleDecline}
            className="absolute top-3 right-3 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--color-text-soft)] transition-colors hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-primary-900)] sm:top-3.5 sm:right-3.5"
            aria-label="Đóng thông báo"
          >
            <CloseOutlined aria-hidden="true" className="text-[14px]" />
          </button>

          <div className="flex flex-col items-start justify-between gap-3 pr-8 sm:gap-4 lg:flex-row lg:items-center lg:pr-8">
            {/* Left Content */}
            <div className="max-w-2xl space-y-1 text-left">
              <h4 className="text-xs font-extrabold text-[var(--color-text)] sm:text-sm">
                Chúng tôi quan tâm đến sự riêng tư của bạn
              </h4>
              <p className="text-[11px] leading-relaxed font-medium text-[var(--color-text-muted)] sm:text-xs">
                Chúng tôi sử dụng cookie trên trang web của mình để cung cấp cho bạn trải nghiệm phù hợp nhất bằng cách ghi nhớ các sở thích của bạn và truy cập lặp lại. Bằng cách nhấp vào &ldquo;Tôi đồng ý&rdquo;, bạn đồng ý với việc sử dụng TẤT CẢ các cookie.
              </p>
            </div>

            {/* Right Buttons */}
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 self-end sm:gap-2.5 lg:self-center">
              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className={`${COOKIE_ACTION_BASE_CLASS} rounded-md px-2 py-1 text-[var(--color-text-muted)] hover:text-[var(--color-primary-700)] hover:underline`}
              >
                Cài đặt
              </button>

              <button
                type="button"
                onClick={handleDecline}
                className={`${COOKIE_ACTION_BASE_CLASS} rounded-full border border-[var(--color-primary-700)] px-3.5 py-1.5 text-[var(--color-primary-700)] hover:bg-[var(--color-surface-muted)] sm:px-4`}
              >
                Từ chối
              </button>

              <button
                type="button"
                onClick={handleAccept}
                className={`${COOKIE_ACTION_BASE_CLASS} rounded-full px-4 py-1.5 text-[var(--color-surface)] shadow-xs hover:opacity-90 sm:px-5`}
                style={{ backgroundColor: themeTokens.brand.primary[900] }}
              >
                Tôi đồng ý
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Settings Modal */}
      <Modal
        title="Tùy Chọn Quyền Riêng Tư & Cookie"
        open={settingsModalOpen}
        onOk={() => {
          handleAccept();
          setSettingsModalOpen(false);
        }}
        onCancel={() => setSettingsModalOpen(false)}
        okText="Lưu cài đặt"
        cancelText="Đóng"
        okButtonProps={{
          style: {
            backgroundColor: themeTokens.brand.primary[900],
            borderColor: themeTokens.brand.primary[900],
          },
        }}
      >
        <div className="py-3 space-y-3 text-xs text-slate-600 font-medium">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60">
            <div className="flex items-center justify-between mb-1">
              <strong className="text-slate-800 font-bold">Cookie Xác Thực Phiên Làm Việc (Bắt buộc)</strong>
              <span className="text-[10px] font-black text-(--color-success) bg-emerald-50 px-2 py-0.5 rounded">
                LUÔN BẬT
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Cần thiết để duy trì phiên làm việc bảo mật JWT, bảo vệ chống tấn công CSRF và quản lý quyền truy cập.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60">
            <div className="flex items-center justify-between mb-1">
              <strong className="text-slate-800 font-bold">Cookie Tùy Chọn Giao Diện Báo Cáo</strong>
              <span className="text-[10px] font-black text-(--color-info) bg-sky-50 px-2 py-0.5 rounded">
                HOẠT ĐỘNG
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Ghi nhớ bộ lọc tìm kiếm hồ sơ tour, tỷ giá ngoại tệ hiển thị mặc định và phân trang bảng tính.
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}
