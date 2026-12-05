import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User, StaffSessionUser } from "../../drizzle/schema";
import { getStaffSession } from "./staffAuth";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  staff: StaffSessionUser | null;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: User | null = null;
  let staff: StaffSessionUser | null = null;
  try { user = await sdk.authenticateRequest(opts.req); } catch { user = null; }
  try { staff = await getStaffSession(opts.req); } catch { staff = null; }
  return { req: opts.req, res: opts.res, user, staff };
}
