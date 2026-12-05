
import { buildSchema } from "graphql";
import type { Pool } from "pg";
import { randomUUID } from "node:crypto";

export const schema = buildSchema(`
  enum Priority {
    LOW
    MEDIUM
    HIGH
  }

  type Task {
    id: ID!
    title: String!
    priority: Priority!
    completed: Boolean!
  }

  type Query {
    tasks: [Task!]!
    task(id: ID!): Task
  }

  type Mutation {
    createTask(title: String!, priority: Priority!): Task!
    updateTask(id: ID!, title: String, priority: Priority, completed: Boolean): Task
    deleteTask(id: ID!): Boolean!
  }
`);

export async function initializeDatabase(pool: Pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id UUID PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      priority VARCHAR(10) NOT NULL
        CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
      completed BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export function createResolvers(pool: Pool) {
  return {
    tasks: async () => {
      const result = await pool.query(
        "SELECT * FROM tasks ORDER BY created_at DESC"
      );
      return result.rows;
    },

    task: async ({ id }: { id: string }) => {
      const result = await pool.query(
        "SELECT * FROM tasks WHERE id = $1",
        [id]
      );
      return result.rows[0] || null;
    },

    createTask: async ({
      title,
      priority
    }: {
      title: string;
      priority: string;
    }) => {
      title = title.trim();

      if (!title || title.length > 255) {
        throw new Error("Title must contain 1-255 characters");
      }

      const result = await pool.query(
        `INSERT INTO tasks (id, title, priority)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [randomUUID(), title, priority]
      );

      return result.rows[0];
    },

    updateTask: async ({
      id,
      title,
      priority,
      completed
    }: {
      id: string;
      title?: string;
      priority?: string;
      completed?: boolean;
    }) => {
      if (title != null) {
        title = title.trim();

        if (!title || title.length > 255) {
          throw new Error("Invalid task title");
        }
      }

      const result = await pool.query(
        `UPDATE tasks SET
          title = COALESCE($2, title),
          priority = COALESCE($3, priority),
          completed = COALESCE($4, completed)
         WHERE id = $1
         RETURNING *`,
        [id, title, priority, completed]
      );

      return result.rows[0] || null;
    },

    deleteTask: async ({ id }: { id: string }) => {
      const result = await pool.query(
        "DELETE FROM tasks WHERE id = $1",
        [id]
      );

      return (result.rowCount ?? 0) > 0;
    }
  };
}
