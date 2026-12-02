import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { TenantContext, TenantContextData } from './tenant-context';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const store: TenantContextData = {};
    TenantContext.run(store, () => {
      res.on('finish', () => {
        store.organizationId = undefined;
        store.userId = undefined;
        store.roles = undefined;
        store.isSystem = undefined;
      });
      res.on('close', () => {
        store.organizationId = undefined;
        store.userId = undefined;
        store.roles = undefined;
        store.isSystem = undefined;
      });
      next();
    });
  }
}
