import { Request } from "express";

interface RequestUser {
  id: string;
  tenantId: string;
  outletId?: string;
}

export interface AuthenticatedRequest extends Request {
  tenantId: string;
  user: RequestUser;
  outletId?: string;
}
