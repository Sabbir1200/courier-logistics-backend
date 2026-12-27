import { Prisma } from "../../generated/prisma/client"
import { prisma } from "../lib/prisma"

const MAX_RETRIES = 5
const RETRYABLE_CODES = new Set(["P2034", "P2028"])

export async function serializable<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  maxRetries = MAX_RETRIES,
): Promise<T> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 10000,
      })
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        RETRYABLE_CODES.has(error.code)

      if (!retryable || attempt === maxRetries) throw error
    }
  }

  throw new Error("serializable transaction exhausted retries")
}
