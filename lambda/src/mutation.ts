
import { getPool } from "./database";
import { randomUUID } from "node:crypto";

interface MutationEvent {
  operation: "createTask" | "updateTask" | "deleteTask";
  id?: string;
  title?: string;
  priority?: "LOW" | "MEDIUM" | "HIGH";
  completed?: boolean;
}

export async function handler(event: MutationEvent) {
  try {
    const pool = await getPool();

    if (
      event.priority !== undefined &&
      !["LOW", "MEDIUM", "HIGH"].includes(event.priority)
    ) {
      throw new Error("Invalid priority");
    }

    switch (event.operation) {
      case "createTask": {
        const title = event.title?.trim();

        if (!title || title.length > 255 || !event.priority) {
          throw new Error("Invalid title or priority");
        }

        const result = await pool.query(
          `INSERT INTO tasks (id, title, priority)
           VALUES ($1, $2, $3)
           RETURNING *`,
          [randomUUID(), title, event.priority]
        );

        return result.rows[0];
      }

      case "updateTask": {
        if (!event.id) {
          throw new Error("Task ID is required");
        }

        const title = event.title?.trim();

        if (
          title !== undefined &&
          (!title || title.length > 255)
        ) {
          throw new Error("Invalid title");
        }

        const result = await pool.query(
          `UPDATE tasks SET
            title = COALESCE($2, title),
            priority = COALESCE($3, priority),
            completed = COALESCE($4, completed)
           WHERE id = $1
           RETURNING *`,
          [
            event.id,
            title,
            event.priority,
            event.completed
          ]
        );

        return result.rows[0] || null;
      }

      case "deleteTask": {
        if (!event.id) {
          throw new Error("Task ID is required");
        }

        const result = await pool.query(
          "DELETE FROM tasks WHERE id = $1",
          [event.id]
        );

        return (result.rowCount ?? 0) > 0;
      }

      default:
        throw new Error("Unsupported mutation operation");
    }
  } catch (error) {
    console.error("Mutation Lambda failed:", error);
    throw new Error("Task mutation failed");
  }
}
