import { dash } from "@better-auth/infra";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { jwt } from "better-auth/plugins/jwt";
import { z } from "zod";
import { authDatabase } from "./config/auth-database.js";
import { env } from "./config/env.js";

export const auth = betterAuth({
  appName: "KrishiHaat",
  baseURL: env.betterAuthUrl,
  secret: env.betterAuthSecret,
  trustedOrigins: env.clientUrls,
  database: mongodbAdapter(authDatabase),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },
  ...(env.googleClientId && env.googleClientSecret
    ? {
        socialProviders: {
          google: {
            clientId: env.googleClientId,
            clientSecret: env.googleClientSecret,
          },
        },
      }
    : {}),
  plugins: [
    dash({ apiKey: env.betterAuthApiKey }),
    jwt({
      jwt: {
        expirationTime: "15m",
        definePayload: ({ user }) => ({ email: user.email }),
      },
    }),
  ],
  hooks: {
    before: createAuthMiddleware(async (context) => {
      if (context.path === "/update-user" && context.body?.role !== undefined) {
        throw new APIError("BAD_REQUEST", {
          message: "Account role cannot be changed from the profile.",
        });
      }

      if (context.path !== "/sign-up/email") {
        return;
      }

      const password = context.body?.password;
      if (
        typeof password !== "string" ||
        password.length < 6 ||
        !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password)
      ) {
        throw new APIError("BAD_REQUEST", {
          message:
            "Password must be at least 6 characters and include an uppercase and a lowercase letter.",
        });
      }

      if (
        typeof context.body?.phone !== "string" ||
        !context.body.phone.trim() ||
        typeof context.body?.district !== "string" ||
        !context.body.district.trim()
      ) {
        throw new APIError("BAD_REQUEST", {
          message: "Phone number and district are required.",
        });
      }

      const role = context.body?.role === "operator" ? "operator" : "user";
      if (role === "operator" && (
        typeof context.body?.farmName !== "string" ||
        !context.body.farmName.trim()
      )) {
        throw new APIError("BAD_REQUEST", {
          message: "Farm or group name is required for operator accounts.",
        });
      }

      return {
        context: {
          ...context,
          body: {
            ...context.body,
            role,
          },
        },
      };
    }),
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        validator: {
          input: z.enum(["user", "operator"]),
        },
      },
      phone: {
        type: "string",
        required: false,
      },
      district: {
        type: "string",
        required: false,
      },
      address: {
        type: "string",
        required: false,
      },
      farmName: {
        type: "string",
        required: false,
      },
      isVerified: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
});
