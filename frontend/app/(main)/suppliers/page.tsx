'use client';

import React from 'react';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useRouter } from 'next/navigation';
import { PartnerDirectorySwitcher } from '@/components/common/PartnerDirectorySwitcher';
import { SupplierManagementContent } from './components/SupplierManagementContent';

export default function SuppliersPage() {
  const router = useRouter();
  const isCeoAdmin = useAuthStore((state) => state.isExecutiveAdmin());

  return (
    <div className={isCeoAdmin ? 'space-y-5' : ''} style={isCeoAdmin ? undefined : { padding: '24px' }}>
      {isCeoAdmin && (
        <PartnerDirectorySwitcher
          activeTab="suppliers"
          onChange={(nextTab) => {
            if (nextTab === 'customers') {
              router.push('/customers');
            }
          }}
        />
      )}
      <SupplierManagementContent />
    </div>
  );
}
