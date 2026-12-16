import { AxiosInstance, AxiosRequestConfig } from 'axios';
import { apiClient } from './api-client';
import { PaginatedResponse } from '@/types/api';

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface HttpTransportOptions extends RequestOptions {
  params?: Record<string, any>;
  headers?: Record<string, string>;
  responseType?: 'arraybuffer' | 'blob' | 'document' | 'json' | 'text' | 'stream';
  timeout?: number;
}

export interface IHttpTransport {
  get<T>(url: string, options?: HttpTransportOptions): Promise<T>;
  post<T>(url: string, data?: unknown, options?: HttpTransportOptions): Promise<T>;
  patch<T>(url: string, data?: unknown, options?: HttpTransportOptions): Promise<T>;
  put<T>(url: string, data?: unknown, options?: HttpTransportOptions): Promise<T>;
  delete<T>(url: string, options?: HttpTransportOptions): Promise<T>;
  getPaginated<T>(url: string, options?: HttpTransportOptions): Promise<PaginatedResponse<T>>;
}

/**
 * Normalizes diverse backend response shapes (canonical envelope, legacy .items/.total, plain array, etc.)
 * into a single canonical PaginatedResponse<T> at the transport boundary.
 */
export function normalizePaginatedResponse<T>(raw: any): PaginatedResponse<T> {
  if (!raw) {
    return {
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    };
  }

  // Case 1: Already canonical PaginatedResponse ({ data: T[], meta: { page, pageSize, total, totalPages } })
  if (Array.isArray(raw.data) && raw.meta && typeof raw.meta.total === 'number') {
    const total = raw.meta.total;
    const pageSize = raw.meta.pageSize || raw.meta.limit || 20;
    const page = raw.meta.page || 1;
    const totalPages =
      typeof raw.meta.totalPages === 'number'
        ? raw.meta.totalPages
        : pageSize > 0
        ? Math.ceil(total / pageSize)
        : 1;
    return {
      data: raw.data,
      meta: {
        ...raw.meta,
        page,
        pageSize,
        total,
        totalPages,
      },
    };
  }

  // Case 2: Array returned directly
  if (Array.isArray(raw)) {
    return {
      data: raw,
      meta: {
        page: 1,
        pageSize: raw.length || 20,
        total: raw.length,
        totalPages: 1,
      },
    };
  }

  // Case 3: Legacy { items, total, ... } or { data, total, ... }
  const data: T[] = Array.isArray(raw.data)
    ? raw.data
    : Array.isArray(raw.items)
      ? raw.items
      : Array.isArray(raw.rows)
        ? raw.rows
        : [];

  const total: number =
    typeof raw.total === 'number'
      ? raw.total
      : typeof raw.meta?.total === 'number'
        ? raw.meta.total
        : typeof raw.count === 'number'
          ? raw.count
          : data.length;

  const page: number =
    typeof raw.page === 'number'
      ? raw.page
      : typeof raw.meta?.page === 'number'
        ? raw.meta.page
        : 1;

  const pageSize: number =
    typeof raw.pageSize === 'number'
      ? raw.pageSize
      : typeof raw.limit === 'number'
        ? raw.limit
        : typeof raw.meta?.pageSize === 'number'
          ? raw.meta.pageSize
          : 20;

  const totalPages: number =
    typeof raw.totalPages === 'number'
      ? raw.totalPages
      : typeof raw.meta?.totalPages === 'number'
        ? raw.meta.totalPages
        : pageSize > 0
          ? Math.ceil(total / pageSize)
          : 1;

  return {
    data,
    meta: {
      page,
      pageSize,
      total,
      totalPages,
    },
  };
}

export class HttpTransport implements IHttpTransport {
  constructor(private clientInstance?: AxiosInstance) {}

  private get client(): AxiosInstance {
    return this.clientInstance || apiClient;
  }

  private buildConfig(options?: HttpTransportOptions): AxiosRequestConfig | undefined {
    if (!options) return undefined;
    const config: AxiosRequestConfig = {};
    let hasKeys = false;

    if ('params' in options) {
      config.params = options.params;
      hasKeys = true;
    }
    if ('signal' in options) {
      config.signal = options.signal;
      hasKeys = true;
    }
    if (options.headers !== undefined) {
      config.headers = options.headers;
      hasKeys = true;
    }
    if (options.responseType !== undefined) {
      config.responseType = options.responseType;
      hasKeys = true;
    }
    if (options.timeout !== undefined) {
      config.timeout = options.timeout;
      hasKeys = true;
    }

    return hasKeys ? config : undefined;
  }

  async get<T>(url: string, options?: HttpTransportOptions): Promise<T> {
    const config = this.buildConfig(options);
    const res = await (config !== undefined ? this.client.get(url, config) : this.client.get(url));
    return res as T;
  }

  async post<T>(url: string, data?: unknown, options?: HttpTransportOptions): Promise<T> {
    const config = this.buildConfig(options);
    const res = await (config !== undefined
      ? this.client.post(url, data, config)
      : data !== undefined
      ? this.client.post(url, data)
      : this.client.post(url));
    return res as T;
  }

  async patch<T>(url: string, data?: unknown, options?: HttpTransportOptions): Promise<T> {
    const config = this.buildConfig(options);
    const res = await (config !== undefined
      ? this.client.patch(url, data, config)
      : data !== undefined
      ? this.client.patch(url, data)
      : this.client.patch(url));
    return res as T;
  }

  async put<T>(url: string, data?: unknown, options?: HttpTransportOptions): Promise<T> {
    const config = this.buildConfig(options);
    const res = await (config !== undefined
      ? this.client.put(url, data, config)
      : data !== undefined
      ? this.client.put(url, data)
      : this.client.put(url));
    return res as T;
  }

  async delete<T>(url: string, options?: HttpTransportOptions): Promise<T> {
    const config = this.buildConfig(options);
    const res = await (config !== undefined
      ? this.client.delete(url, config)
      : this.client.delete(url));
    return res as T;
  }

  async getPaginated<T>(
    url: string,
    options?: HttpTransportOptions,
  ): Promise<PaginatedResponse<T>> {
    const raw = await this.get<any>(url, options);
    return normalizePaginatedResponse<T>(raw);
  }
}

export const http: IHttpTransport = new HttpTransport();
