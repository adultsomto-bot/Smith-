// adapt this to the database schema and helpers if necessary
import { db } from "../../helpers/db";
import { sql } from "kysely";
import { schema } from "./register_with_password_POST.schema";
import { randomBytes } from "crypto";
import {
  setServerSession,
  SessionExpirationSeconds,
} from "../../helpers/getSetServerSession";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";
import superjson from "superjson";
import { getAppSettings } from "../../helpers/appSettings";
import { logAccountEvent } from "../../helpers/usageTracking";
import { checkSignup, recordSignup, weakPasswordReason } from "../../helpers/accountGuard";

export async function handle(request: Request) {
  try {
    const json = superjson.parse(await request.text());
    const { email: rawEmail, password, displayName } = schema.parse(json);

    // The owner can close sign-ups from the admin dashboard.
    const settings = await getAppSettings();
    if (!settings.signupsOpen) {
      return new Response(
        superjson.stringify({ message: "New sign-ups are closed right now. Please try again later." }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }
    // One account per address: emails are stored and compared in lowercase.
    const email = rawEmail.trim().toLowerCase();

    const weak = weakPasswordReason(password, email, displayName);
    if (weak) {
      return new Response(superjson.stringify({ message: weak }), { status: 400, headers: { "Content-Type": "application/json" } });
    }
    // One account per person: the real mailbox, throwaway emails, and repeat sign-ups from one phone or connection.
    const verdict = await checkSignup(request, email, request.headers.get("x-smith-device"));
    if (!verdict.ok) {
      return new Response(superjson.stringify({ message: verdict.message }), { status: verdict.status, headers: { "Content-Type": "application/json" } });
    }

    const passwordHash = await generatePasswordHash(password);

    // Create new user
    const newUser = await db.transaction().execute(async (trx) => {
      // Insert the user
      const [user] = await trx
        .insertInto("users")
        .values({
          email,
          displayName,
          role: "user", // Default role
        })
        .returning(["id", "email", "displayName", "createdAt"])
        .execute();

      // Store the password hash in another table
      await trx
        .insertInto("userPasswords")
        .values({
          userId: user.id,
          passwordHash,
        })
        .execute();

      return user;
    });

    await recordSignup(newUser.id, verdict);
    await logAccountEvent("signup", newUser.id);

    // Create a new session
    const sessionId = randomBytes(32).toString("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SessionExpirationSeconds * 1000);

    await db
      .insertInto("sessions")
      .values({
        id: sessionId,
        userId: newUser.id,
        createdAt: now,
        lastAccessed: now,
        expiresAt,
      })
      .execute();

    // Create response with user data
    const response = new Response(
      superjson.stringify({
        user: {
          ...newUser,
          role: "user" as const,
        },
      }),
      {
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    // Set session cookie
    await setServerSession(response, {
      id: sessionId,
      createdAt: now.getTime(),
      lastAccessed: now.getTime(),
    });

    return response;
  } catch (error: unknown) {
    // Two sign-ups for the same address at the same moment: the unique index
    // on lower(email) refuses the second one.
    if ((error as { code?: string } | null)?.code === "23505") {
      return new Response(
        superjson.stringify({ message: "email already in use" }),
        {
          status: 409,
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
    }
    console.error("Registration error:", error);
    const errorMessage =
      "Registration failed. Please check your details and try again.";
    return new Response(
      superjson.stringify({ message: errorMessage }),
      {
        status: 400,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }
}
