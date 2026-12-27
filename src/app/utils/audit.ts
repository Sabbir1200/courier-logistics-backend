import type { Prisma } from "../../generated/prisma/client"

export async function audit(
  tx: Prisma.TransactionClient,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  details?: Prisma.InputJsonValue,
) {
  return tx.auditLog.create({
    data: { actorId, action, entity, entityId, details },
  })
}
