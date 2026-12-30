'use client';

import React from 'react';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { ConfigProvider, App as AntApp, theme as antTheme } from 'antd';
import viVN from 'antd/locale/vi_VN';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import { antThemeConfig } from '@/lib/theme/tokens.config';

dayjs.locale('vi');

export function AntdProvider({ children }: { children: React.ReactNode }) {
  return (
    <AntdRegistry layer>
      <ConfigProvider
        locale={viVN}
        modal={{
          mask: { closable: false },
        }}
        theme={{
          algorithm: antTheme.defaultAlgorithm,
          ...antThemeConfig,
        }}
      >
        <AntApp>{children}</AntApp>
      </ConfigProvider>
    </AntdRegistry>
  );
}

