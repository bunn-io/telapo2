import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import prisma from "@/utils/connect";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Accounts are created by scripts/add_user.ts, not by visitors.
    disableSignUp: true,
  },
  user: {
    // The existing User table stores a single name column as firstName.
    fields: { name: "firstName" },
  },
  session: {
    // Database-backed sessions stored in the Session table.
    expiresIn: 60 * 60 * 24 * 7,
  },
  databaseHooks: {
    session: {
      create: {
        // Deactivated users (see /admin/users) cannot start a session.
        before: async (session) => {
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { isActive: true },
          });
          if (!user?.isActive) return false;
        },
      },
    },
  },
});
