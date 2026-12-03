import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { render, RenderOptions, RenderResult } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider, ThemeConfig } from 'antd';
import {
  http,
  HttpTransportOptions,
  IHttpTransport,
  normalizePaginatedResponse,
} from '@/lib/http-transport';
import { PaginatedResponse } from '@/types/api';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface RecordedHttpCall {
  method: HttpMethod;
  url: string;
  data?: unknown;
  options?: HttpTransportOptions;
}

export type FakeHttpHandler = (
  call: RecordedHttpCall,
) => unknown | Promise<unknown>;

export interface FakeHttpTransport extends IHttpTransport {
  calls: RecordedHttpCall[];
  get: jest.Mock<Promise<any>, [string, HttpTransportOptions?]>;
  post: jest.Mock<Promise<any>, [string, unknown?, HttpTransportOptions?]>;
  patch: jest.Mock<Promise<any>, [string, unknown?, HttpTransportOptions?]>;
  put: jest.Mock<Promise<any>, [string, unknown?, HttpTransportOptions?]>;
  delete: jest.Mock<Promise<any>, [string, HttpTransportOptions?]>;
  getPaginated: jest.Mock<
    Promise<PaginatedResponse<any>>,
    [string, HttpTransportOptions?]
  >;
  on: (
    method: HttpMethod,
    matcher: string | RegExp | ((url: string) => boolean),
    handler: FakeHttpHandler,
  ) => FakeHttpTransport;
  reset: () => void;
}

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function createFakeHttpTransport(
  fallbackHandler?: FakeHttpHandler,
): FakeHttpTransport {
  const calls: RecordedHttpCall[] = [];
  const routes: Array<{
    method: HttpMethod;
    matcher: (url: string) => boolean;
    handler: FakeHttpHandler;
  }> = [];

  const dispatch = async (call: RecordedHttpCall): Promise<any> => {
    calls.push(call);
    for (let i = routes.length - 1; i >= 0; i--) {
      const route = routes[i];
      if (route.method === call.method && route.matcher(call.url)) {
        return route.handler(call);
      }
    }
    if (fallbackHandler) {
      return fallbackHandler(call);
    }
    return undefined;
  };

  const transport: FakeHttpTransport = {
    calls,
    get: jest.fn((url: string, options?: HttpTransportOptions) =>
      dispatch({ method: 'GET', url, options }),
    ),
    post: jest.fn(
      (url: string, data?: unknown, options?: HttpTransportOptions) =>
        dispatch({ method: 'POST', url, data, options }),
    ),
    patch: jest.fn(
      (url: string, data?: unknown, options?: HttpTransportOptions) =>
        dispatch({ method: 'PATCH', url, data, options }),
    ),
    put: jest.fn((url: string, data?: unknown, options?: HttpTransportOptions) =>
      dispatch({ method: 'PUT', url, data, options }),
    ),
    delete: jest.fn((url: string, options?: HttpTransportOptions) =>
      dispatch({ method: 'DELETE', url, options }),
    ),
    getPaginated: jest.fn(
      async <T,>(
        url: string,
        options?: HttpTransportOptions,
      ): Promise<PaginatedResponse<T>> => {
        const raw = await transport.get(url, options);
        return normalizePaginatedResponse<T>(raw);
      },
    ),
    on(method, matcher, handler) {
      const matchFn =
        typeof matcher === 'string'
          ? (url: string) => url === matcher
          : matcher instanceof RegExp
            ? (url: string) => matcher.test(url)
            : matcher;
      routes.push({ method, matcher: matchFn, handler });
      return transport;
    },
    reset() {
      calls.length = 0;
      routes.length = 0;
      transport.get.mockClear();
      transport.post.mockClear();
      transport.patch.mockClear();
      transport.put.mockClear();
      transport.delete.mockClear();
      transport.getPaginated.mockClear();
    },
  };

  return transport;
}

export function installFakeHttpTransport(
  transport: FakeHttpTransport = createFakeHttpTransport(),
): {
  transport: FakeHttpTransport;
  restore: () => void;
} {
  const spies = [
    jest
      .spyOn(http, 'get')
      .mockImplementation((url, options) => transport.get(url, options)),
    jest
      .spyOn(http, 'post')
      .mockImplementation((url, data, options) =>
        transport.post(url, data, options),
      ),
    jest
      .spyOn(http, 'patch')
      .mockImplementation((url, data, options) =>
        transport.patch(url, data, options),
      ),
    jest
      .spyOn(http, 'put')
      .mockImplementation((url, data, options) =>
        transport.put(url, data, options),
      ),
    jest
      .spyOn(http, 'delete')
      .mockImplementation((url, options) => transport.delete(url, options)),
    jest
      .spyOn(http, 'getPaginated')
      .mockImplementation((url, options) =>
        transport.getPaginated(url, options),
      ),
  ];

  return {
    transport,
    restore: () => {
      spies.forEach((spy) => spy.mockRestore());
    },
  };
}

const HttpTransportContext = createContext<IHttpTransport>(http);

export function useTestHttpTransport(): IHttpTransport {
  return useContext(HttpTransportContext);
}

export interface TestProvidersProps {
  children: React.ReactNode;
  queryClient?: QueryClient;
  transport?: FakeHttpTransport;
  theme?: ThemeConfig;
}

export function TestProviders({
  children,
  queryClient,
  transport,
  theme,
}: TestProvidersProps) {
  const [client] = useState(() => queryClient ?? createTestQueryClient());
  const installedRef = useRef<{
    transport: FakeHttpTransport;
    restore: () => void;
  } | null>(null);

  if (transport && installedRef.current?.transport !== transport) {
    installedRef.current?.restore();
    installedRef.current = installFakeHttpTransport(transport);
  } else if (!transport && installedRef.current) {
    installedRef.current.restore();
    installedRef.current = null;
  }

  useEffect(() => {
    return () => {
      installedRef.current?.restore();
      installedRef.current = null;
    };
  }, []);

  return (
    <HttpTransportContext.Provider value={transport ?? http}>
      <ConfigProvider wave={{ disabled: true }} theme={theme}>
        <AntApp>
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </AntApp>
      </ConfigProvider>
    </HttpTransportContext.Provider>
  );
}

export interface RenderWithProvidersOptions
  extends Omit<RenderOptions, 'wrapper'> {
  queryClient?: QueryClient;
  transport?: FakeHttpTransport;
  theme?: ThemeConfig;
}

export interface RenderWithProvidersResult extends RenderResult {
  queryClient: QueryClient;
  transport: FakeHttpTransport;
}

export function renderWithProviders(
  ui: React.ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderWithProvidersResult {
  const { queryClient: providedClient, transport: providedTransport, theme, ...renderOptions } =
    options;
  const queryClient = providedClient ?? createTestQueryClient();
  const transport = providedTransport ?? createFakeHttpTransport();

  const result = render(
    <TestProviders
      queryClient={queryClient}
      transport={transport}
      theme={theme}
    >
      {ui}
    </TestProviders>,
    renderOptions,
  );

  return {
    ...result,
    queryClient,
    transport,
  };
}

export function createHookWrapper(options?: {
  queryClient?: QueryClient;
  transport?: FakeHttpTransport;
}) {
  const queryClient = options?.queryClient ?? createTestQueryClient();
  const transport = options?.transport ?? createFakeHttpTransport();

  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <TestProviders queryClient={queryClient} transport={transport}>
      {children}
    </TestProviders>
  );

  return { Wrapper, queryClient, transport };
}
