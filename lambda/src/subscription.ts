
import { getPool } from "./database";

interface SubscriptionEvent {
  operation: "getChanges";
  after?: string;
}

export async function handler(event: SubscriptionEvent) {
  try {
    const pool = await getPool();

    if (event.operation !== "getChanges") {
      throw new Error("Unsupported subscription operation");
    }

    const result = await pool.query(
      `SELECT id, title, priority, completed, created_at
       FROM tasks
       ORDER BY created_at DESC`
    );

    return {
      event: "TASKS_SNAPSHOT",
      timestamp: new Date().toISOString(),
      tasks: result.rows
    };

  } catch (error) {
    console.error("Subscription Lambda failed:", error);
    throw new Error("Subscription operation failed");
  }
}
