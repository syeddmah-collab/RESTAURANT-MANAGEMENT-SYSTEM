import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { StaffRole } from "../../drizzle/schema";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });
export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async ({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  return next({ ctx: { ...ctx, user: ctx.user } });
});
export const protectedProcedure = t.procedure.use(requireUser);
export const adminProcedure = t.procedure.use(t.middleware(async ({ ctx, next }) => {
  if (!ctx.user || ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
  return next({ ctx: { ...ctx, user: ctx.user } });
}));

const requireStaff = t.middleware(async ({ ctx, next }) => {
  if (!ctx.staff) throw new TRPCError({ code: "UNAUTHORIZED", message: "Staff sign-in required." });
  return next({ ctx: { ...ctx, staff: ctx.staff } });
});
export const staffProcedure = t.procedure.use(requireStaff);
export const roleProcedure = (...roles: StaffRole[]) => staffProcedure.use(t.middleware(async ({ ctx, next }) => {
  const staff = ctx.staff;
  if (!staff) throw new TRPCError({ code: "UNAUTHORIZED", message: "Staff sign-in required." });
  if (!roles.includes(staff.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Your staff role cannot perform this action." });
  return next({ ctx: { ...ctx, staff } });
}));
export const ownerProcedure = roleProcedure("owner");
export const cashierProcedure = roleProcedure("owner", "cashier");
export const kitchenProcedure = roleProcedure("owner", "kitchen");
export const waiterProcedure = roleProcedure("owner", "waiter");
