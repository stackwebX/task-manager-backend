
import {
  SecretsManagerClient,
  GetSecretValueCommand
} from "@aws-sdk/client-secrets-manager";

import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const secretsManager = new SecretsManagerClient({});

let pool: Pool | undefined;

export async function getPool(): Promise<Pool> {
  if (pool) {
    return pool;
  }

  const response = await secretsManager.send(
    new GetSecretValueCommand({
      SecretId: process.env.DB_SECRET_NAME
    })
  );

  if (!response.SecretString) {
    throw new Error("Database secret unavailable");
  }

  const credentials = JSON.parse(response.SecretString);

  pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || "postgres",
    user: credentials.username,
    password: credentials.password,
    ssl: {
      rejectUnauthorized: true,
      ca: readFileSync(
        join(__dirname, "../global-bundle.pem"),
        "utf8"
      )
    },
    max: 2,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000
  });

  return pool;
}
