'use client';

import React from 'react';
import Link from 'next/link';
import {
  MailOutlined,
  PhoneOutlined,
  EnvironmentOutlined,
} from '@ant-design/icons';
import { BrandLogo } from '@/components/ui';

export function ClientFooter() {
  return (
    <footer className="bg-[var(--color-primary-950)] text-white pt-16 sm:pt-20 pb-10 border-t border-white/10 select-none">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Clean 4-Column Architectural Footer */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-12 pb-14 border-b border-white/10">
          {/* Column 1: Brand & Contact Info */}
          <div className="lg:col-span-5 space-y-5">
            <div className="flex items-center gap-3">
              <BrandLogo variant="full" size="lg" theme="dark" />
            </div>

            <p className="text-xs sm:text-sm text-white/70 leading-relaxed max-w-sm">
              Nền tảng quản trị toàn diện hoạt động kinh doanh và điều hành du lịch cho CEO, Điều hành, Kế toán và Sales.
            </p>

            <div className="space-y-2.5 text-xs text-white/75 pt-1">
              <div className="flex items-start gap-2.5">
                <EnvironmentOutlined
                  aria-hidden="true"
                  className="text-[var(--color-gold)] mt-0.5 shrink-0"
                />
                <span>
                  Tầng 3, Thành Quân Building, Thanh Khê, Đà Nẵng
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <PhoneOutlined
                  aria-hidden="true"
                  className="text-[var(--color-gold)] shrink-0"
                />
                <span>Hotline: 19004343 – Hỗ trợ kỹ thuật: 24/24</span>
              </div>
              <div className="flex items-center gap-2.5">
                <MailOutlined
                  aria-hidden="true"
                  className="text-[var(--color-gold)] shrink-0"
                />
                <span>Email: contact@optrip.vn</span>
              </div>
            </div>
          </div>

          {/* Column 2: Chức năng */}
          <div className="lg:col-span-3 space-y-4">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-gold)]">
              Chức năng chính
            </h4>
            <ul className="space-y-2.5 text-xs text-white/65">
              <li>
                <a href="#features" className="hover:text-white transition-colors">
                  Import và bóc tách dự toán Excel
                </a>
              </li>
              <li>
                <a href="#features" className="hover:text-white transition-colors">
                  Phê duyệt giá &amp; khóa sổ bất biến
                </a>
              </li>
              <li>
                <a href="#features" className="hover:text-white transition-colors">
                  Mạng lưới Khách hàng &amp; NCC
                </a>
              </li>
              <li>
                <a href="#features" className="hover:text-white transition-colors">
                  Độ chính xác tài chính NUMERIC(18,2)
                </a>
              </li>
            </ul>
          </div>

          {/* Column 3: Quy trình */}
          <div className="lg:col-span-2 space-y-4">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-gold)]">
              Theo vai trò
            </h4>
            <ul className="space-y-2.5 text-xs text-white/65">
              <li>
                <a href="#workflow" className="hover:text-white transition-colors">
                  Ban Giám Đốc
                </a>
              </li>
              <li>
                <a href="#workflow" className="hover:text-white transition-colors">
                  Điều Hành Tour
                </a>
              </li>
              <li>
                <a href="#workflow" className="hover:text-white transition-colors">
                  Kinh Doanh (Sales)
                </a>
              </li>
              <li>
                <a href="#workflow" className="hover:text-white transition-colors">
                  Kế Toán Doanh Nghiệp
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Cam kết */}
          <div className="lg:col-span-2 space-y-4">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-gold)]">
              Cam kết
            </h4>
            <ul className="space-y-2.5 text-xs text-white/65">
              <li>100% tự chủ hạ tầng</li>
              <li>0 VNĐ phí bên thứ ba</li>
              <li>Audit Trail bất biến</li>
              <li>Phân quyền RBAC chuẩn</li>
            </ul>
          </div>
        </div>

        {/* Bottom Copyright & Links */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/55">
          <div>
            © {new Date().getFullYear()} OPTRIP Platform. Một nền tảng – Quản trị mọi hành trình.
          </div>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-white transition-colors">
              Đăng nhập nội bộ
            </Link>
            <a href="#trust" className="hover:text-white transition-colors">
              Cam kết nền tảng
            </a>
            <a href="#workflow" className="hover:text-white transition-colors">
              Quy trình
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
