'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Select, Spin, Tag } from 'antd';
import type { DefaultOptionType } from 'antd/es/select';
import { ExportOutlined } from '@ant-design/icons';
import { useDebounce } from '@/hooks/use-debounce';
import {
  getCategoryBadgeColor,
  getCategoryDisplayName,
  isSupplierMatchSection,
  normalizeCategoryKey,
} from '@/components/dossiers/edit-import/utils/supplier-category-matcher';
import {
  mergeSuppliersWithCurrent,
  SupplierOptionItem,
} from '@/components/dossiers/edit-import/utils/supplier-options';

export type { SupplierOptionItem };

export interface SupplierSelectionChange {
  supplierId?: string;
  supplierName?: string;
}

export interface SupplierCategorySelectProps {
  supplierId?: string;
  supplierName?: string;
  categoryTitle?: string;
  defaultOptions: SupplierOptionItem[];
  onSearchSuppliers?: (keyword: string) => Promise<SupplierOptionItem[]>;
  onChange: (selection: SupplierSelectionChange) => void;
  placeholder?: string;
  className?: string;
  size?: 'small' | 'middle' | 'large';
  debounceMs?: number;
}

interface SearchRequestState {
  query: string;
  seq: number;
}

const EMPTY_SEARCH_STATE: SearchRequestState = { query: '', seq: 0 };

/**
 * Deep reusable supplier selector owning debounced remote search,
 * sequence race-condition protection, selected label preservation,
 * and category-aware option grouping behind a compact interface.
 */
export const SupplierCategorySelect: React.FC<SupplierCategorySelectProps> = ({
  supplierId,
  supplierName,
  categoryTitle,
  defaultOptions,
  onSearchSuppliers,
  onChange,
  placeholder = 'Chọn nhà cung cấp...',
  className = 'w-full text-xs',
  size = 'small',
  debounceMs = 300,
}) => {
  const [searchRequest, setSearchRequest] = useState<SearchRequestState>(EMPTY_SEARCH_STATE);
  const [remoteOptions, setRemoteOptions] = useState<SupplierOptionItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const latestRequestSeqRef = useRef<number>(0);
  const onSearchSuppliersRef = useRef(onSearchSuppliers);
  onSearchSuppliersRef.current = onSearchSuppliers;

  // Cache metadata for previously seen options so selected labels keep their code/type
  // even when remote search results replace the active page.
  const knownOptionsByIdRef = useRef<Map<string, SupplierOptionItem>>(new Map());

  const debouncedSearch = useDebounce(searchRequest, debounceMs);

  useEffect(() => {
    defaultOptions.forEach((opt) => {
      if (opt.id) knownOptionsByIdRef.current.set(opt.id, opt);
      if (opt.value) knownOptionsByIdRef.current.set(opt.value, opt);
    });
  }, [defaultOptions]);

  useEffect(() => {
    const query = debouncedSearch.query;
    const requestSeq = debouncedSearch.seq;
    const searchFn = onSearchSuppliersRef.current;

    if (!query || requestSeq !== latestRequestSeqRef.current) {
      return;
    }

    if (!searchFn) {
      setRemoteOptions([]);
      setIsSearching(false);
      return;
    }

    let isActive = true;

    (async () => {
      try {
        const results = await searchFn(query);
        if (!isActive || requestSeq !== latestRequestSeqRef.current) {
          return;
        }
        results.forEach((opt) => {
          if (opt.id) knownOptionsByIdRef.current.set(opt.id, opt);
          if (opt.value) knownOptionsByIdRef.current.set(opt.value, opt);
        });
        setRemoteOptions(results);
      } catch (error) {
        console.error('Lỗi tìm kiếm nhà cung cấp từ xa:', error);
        if (isActive && requestSeq === latestRequestSeqRef.current) {
          setRemoteOptions([]);
        }
      } finally {
        if (isActive && requestSeq === latestRequestSeqRef.current) {
          setIsSearching(false);
        }
      }
    })();

    return () => {
      isActive = false;
    };
  }, [debouncedSearch]);

  const handleSearch = useCallback((query: string) => {
    const trimmed = query ? query.trim() : '';

    if (!trimmed) {
      const nextSeq = ++latestRequestSeqRef.current;
      setIsSearching(false);
      setRemoteOptions(null);
      setSearchRequest({ query: '', seq: nextSeq });
      return;
    }

    const nextSeq = ++latestRequestSeqRef.current;
    setIsSearching(Boolean(onSearchSuppliersRef.current));
    setSearchRequest({ query: trimmed, seq: nextSeq });
  }, []);

  const handleOpenChange = useCallback((open: boolean) => {
    if (!open) {
      const nextSeq = ++latestRequestSeqRef.current;
      setIsSearching(false);
      setRemoteOptions(null);
      setSearchRequest({ query: '', seq: nextSeq });
    }
  }, []);

  const baseOptions = remoteOptions !== null ? remoteOptions : defaultOptions;

  const effectiveOptions = useMemo(() => {
    const existingSupplier =
      defaultOptions.find(
        (opt) => opt.id === supplierId || opt.value === supplierId,
      ) ?? (supplierId ? knownOptionsByIdRef.current.get(supplierId) : undefined);

    return mergeSuppliersWithCurrent(baseOptions, {
      supplierId,
      supplierName: supplierName || existingSupplier?.label,
      supplierCode: existingSupplier?.code,
      supplierTypeName: existingSupplier?.supplierTypeName,
    });
  }, [baseOptions, supplierId, supplierName, defaultOptions]);

  const groupedOptions: DefaultOptionType[] = useMemo(() => {
    const normKey = normalizeCategoryKey(categoryTitle);
    const catDisplayName = getCategoryDisplayName(normKey);

    const formatOption = (opt: SupplierOptionItem): DefaultOptionType => ({
      key: opt.key || opt.value || opt.id,
      value: opt.value,
      rawLabel: opt.label,
      code: opt.code,
      supplierTypeName: opt.supplierTypeName,
      label: (
        <div className="flex items-center justify-between gap-1.5 w-full">
          <span className="truncate">{opt.label}</span>
          {opt.supplierTypeName && (
            <Tag
              color={getCategoryBadgeColor(opt.supplierTypeName)}
              className="text-[10px] px-1 py-0 m-0 leading-tight shrink-0 font-normal border-none"
            >
              {opt.supplierTypeName}
            </Tag>
          )}
        </div>
      ),
    });

    if (normKey === 'OTHER') {
      return effectiveOptions.map(formatOption);
    }

    const matchedList: SupplierOptionItem[] = [];
    const otherList: SupplierOptionItem[] = [];

    for (const opt of effectiveOptions) {
      if (isSupplierMatchSection(opt.supplierTypeName, categoryTitle)) {
        matchedList.push(opt);
      } else {
        otherList.push(opt);
      }
    }

    if (matchedList.length > 0) {
      const groups: DefaultOptionType[] = [
        {
          label: `Đúng loại dịch vụ: ${catDisplayName} (${matchedList.length})`,
          title: `matched-${normKey}`,
          options: matchedList.map(formatOption),
        },
      ];

      if (otherList.length > 0) {
        groups.push({
          label: `Các nhà cung cấp khác (${otherList.length})`,
          title: 'all-others',
          options: otherList.map(formatOption),
        });
      }

      return groups;
    }

    return otherList.map(formatOption);
  }, [effectiveOptions, categoryTitle]);

  const selectedValue =
    effectiveOptions.find((option) => option.id === supplierId)?.value ??
    effectiveOptions.find((option) => option.label === supplierName)?.value ??
    (supplierId || supplierName || undefined);

  const handleSelectChange = useCallback(
    (val: string | undefined) => {
      if (!val) {
        onChange({ supplierName: undefined, supplierId: undefined });
        return;
      }

      const matched =
        effectiveOptions.find((s) => s.value === val || s.id === val) ??
        knownOptionsByIdRef.current.get(val);

      onChange({
        supplierName: matched ? matched.label : undefined,
        supplierId: matched?.id || undefined,
      });
    },
    [effectiveOptions, onChange],
  );

  return (
    <Select
      size={size}
      showSearch
      allowClear
      loading={isSearching}
      optionLabelProp="rawLabel"
      value={selectedValue}
      placeholder={placeholder}
      filterOption={false}
      onSearch={handleSearch}
      onOpenChange={handleOpenChange}
      notFoundContent={
        isSearching ? (
          <div className="py-2.5 px-2 text-center text-xs text-[var(--color-text-muted)] flex items-center justify-center gap-2">
            <Spin size="small" />
            <span>Đang tìm kiếm nhà cung cấp...</span>
          </div>
        ) : baseOptions.length === 0 && defaultOptions.length === 0 ? (
          <div className="py-2 px-2 text-center text-xs text-(--color-text-muted)">
            <p className="mb-1 text-slate-600">Chưa có nhà cung cấp nào.</p>
            <a
              href="/suppliers"
              target="_blank"
              rel="noreferrer"
              className="text-(--color-primary-800) hover:text-(--color-primary-900) font-medium underline inline-flex items-center gap-1"
            >
              <span>Tạo nhà cung cấp mới</span>
              <ExportOutlined className="text-[10px]" />
            </a>
          </div>
        ) : (
          <span className="text-xs text-(--color-text-muted)">
            Không tìm thấy nhà cung cấp phù hợp
          </span>
        )
      }
      onChange={handleSelectChange}
      options={groupedOptions}
      className={className}
    />
  );
};

export default SupplierCategorySelect;
