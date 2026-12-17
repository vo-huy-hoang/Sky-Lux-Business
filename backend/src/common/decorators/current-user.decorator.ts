import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface CurrentUserPayload {
  id: string;
  authVersion?: number;
  familyId?: string;
  organizationId: string;
  departmentId?: string;
  employeeCode: string;
  fullName: string;
  email: string;
  roles: string[];
  permissions: string[];
  isSystem?: boolean;
}

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as CurrentUserPayload;

    return data ? user?.[data] : user;
  },
);
