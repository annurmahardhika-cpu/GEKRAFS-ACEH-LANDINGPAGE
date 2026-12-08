import { eq } from "drizzle-orm";
import { auditEventsTable, db } from "@workspace/db";

export type AuditOutcome = "pending" | "success" | "failed";

export interface AuditEventInput {
  actorUserId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  details?: Record<string, unknown>;
}

export async function beginAuditEvent(input: AuditEventInput): Promise<number> {
  const [event] = await db
    .insert(auditEventsTable)
    .values({
      ...input,
      targetId: input.targetId ?? null,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      outcome: "pending",
      details: input.details ?? {},
    })
    .returning({ id: auditEventsTable.id });
  return event.id;
}

export async function finishAuditEvent(
  id: number,
  outcome: Exclude<AuditOutcome, "pending">,
  updates: Pick<AuditEventInput, "afterState" | "details"> = {},
): Promise<void> {
  await db
    .update(auditEventsTable)
    .set({
      outcome,
      ...(updates.afterState !== undefined ? { afterState: updates.afterState } : {}),
      ...(updates.details !== undefined ? { details: updates.details } : {}),
    })
    .where(eq(auditEventsTable.id, id));
}

export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  await db.insert(auditEventsTable).values({
    ...input,
    targetId: input.targetId ?? null,
    beforeState: input.beforeState ?? null,
    afterState: input.afterState ?? null,
    outcome: "success",
    details: input.details ?? {},
  });
}
