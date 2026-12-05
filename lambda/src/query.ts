
import { getPool } from "./database";

interface QueryEvent {
  operation: "tasks" | "task";
  id?: string;
}

export async function handler(event: QueryEvent) {
  try {
    const pool = await getPool();

    switch (event.operation) {
      case "tasks": {
        const result = await pool.query(
          `SELECT id, title, priority, completed
           FROM tasks
           ORDER BY created_at DESC`
        );

        return result.rows;
      }

      case "task": {
        if (!event.id) {
          throw new Error("Task ID is required");
        }

        const result = await pool.query(
          `SELECT id, title, priority, completed
           FROM tasks
           WHERE id = $1`,
          [event.id]
        );

        return result.rows[0] || null;
      }

      default:
        throw new Error("Unsupported query operation");
    }
  } catch (error) {
    console.error("Query Lambda failed:", error);
    throw new Error("Task query failed");
  }
}
