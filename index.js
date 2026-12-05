
require("dotenv").config();

const express = require("express");
const { graphql } = require("graphql");
const pool = require("./db");

const {
  schema,
  createResolvers,
  initializeDatabase
} = require("./dist/schema");

const app = express();
const PORT = process.env.PORT || 3000;
const resolvers = createResolvers(pool);

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

app.get("/", (req, res) => {
  res.send("Task Manager Backend is running!");
});

app.get("/db-health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "success",
      message: "Database connected successfully"
    });
  } catch (error) {
    console.error(error.message);

    res.status(503).json({
      status: "error",
      message: "Database connection failed"
    });
  }
});

app.post("/graphql", async (req, res) => {
  try {
    const { query, variables, operationName } = req.body;

    if (typeof query !== "string") {
      return res.status(400).json({
        errors: [{ message: "GraphQL query is required" }]
      });
    }

    const result = await graphql({
      schema,
      source: query,
      rootValue: resolvers,
      variableValues: variables,
      operationName
    });

    if (result.errors) {
      console.error(result.errors.map(e => e.message));

      result.errors = result.errors.map(e => ({
        message: e.originalError
          ? "Operation failed"
          : e.message
      }));
    }

    res.json(result);
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      errors: [{ message: "Internal server error" }]
    });
  }
});

async function startServer() {
  try {
    await initializeDatabase(pool);

    console.log("Database initialized successfully");

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`GraphQL server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Startup failed:", error.message);
    process.exit(1);
  }
}

startServer();
