import { AsyncLocalStorage } from 'node:async_hooks';
import { ForbiddenException } from '@nestjs/common';

export interface TenantContextData {
  organizationId?: string;
  userId?: string;
  roles?: string[];
  isSystem?: boolean;
}

/**
 * TenantContext provides AsyncLocalStorage-backed multi-tenant isolation.
 * Automatically populated for authenticated HTTP requests via TenantMiddleware & JwtAuthGuard,
 * and seamlessly available for background jobs, transactions, and tests via TenantContext.run().
 */
export class TenantContext {
  private static readonly storage = new AsyncLocalStorage<TenantContextData>();

  /**
   * Run a callback within an explicit tenant context.
   */
  static run<R>(data: TenantContextData, callback: () => R): R {
    return this.storage.run(data, callback);
  }

  /**
   * Retrieve the current tenant context data.
   */
  static get(): TenantContextData | undefined {
    return this.storage.getStore();
  }

  /**
   * Retrieve the current organization ID, or undefined if outside tenant scope.
   */
  static getOrganizationId(): string | undefined {
    return this.storage.getStore()?.organizationId;
  }

  /**
   * Require an organization ID from the active tenant context, throwing ForbiddenException if missing.
   */
  static requireOrganizationId(): string {
    const orgId = this.storage.getStore()?.organizationId;
    if (!orgId) {
      throw new ForbiddenException(
        'Tenant context required: organizationId is missing from active context',
      );
    }
    return orgId;
  }

  /**
   * Retrieve the current user ID, or undefined if outside authenticated scope.
   */
  static getUserId(): string | undefined {
    return this.storage.getStore()?.userId;
  }

  /**
   * Retrieve whether the current context is running as system scope.
   */
  static isSystem(): boolean {
    return Boolean(this.storage.getStore()?.isSystem);
  }

  /**
   * Update or populate the current tenant context.
   */
  static setContext(data: Partial<TenantContextData>): void {
    const store = this.storage.getStore();
    if (store) {
      Object.assign(store, data);
    } else {
      this.storage.enterWith(data as TenantContextData);
    }
  }

  /**
   * Set or update organization ID in the current tenant context.
   */
  static setOrganizationId(organizationId: string): void {
    const store = this.storage.getStore();
    if (store) {
      store.organizationId = organizationId;
    } else {
      this.storage.enterWith({ organizationId });
    }
  }

  /**
   * Safely clear the active tenant context.
   */
  static clear(): void {
    const store = this.storage.getStore();
    if (store) {
      store.organizationId = undefined;
      store.userId = undefined;
      store.roles = undefined;
      store.isSystem = undefined;
    }
  }
}
