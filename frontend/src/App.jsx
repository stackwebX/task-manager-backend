
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "react-oidc-context";
import { createClient } from "graphql-ws";
import "./App.css";

const API_URL = import.meta.env.VITE_GRAPHQL_URL;
const WS_URL = import.meta.env.VITE_GRAPHQL_WS_URL;

function App() {
  const auth = useAuth();
  const token = auth.user?.access_token;
  const isAuthenticated = auth.isAuthenticated;

  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState("Connecting");

  // GraphQL API request
  const graphql = useCallback(
    async (query, variables = {}) => {
      if (!token) {
        throw new Error("Authentication required");
      }

      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          query,
          variables
        })
      });

      const result = await response.json();

      if (!response.ok || result.errors?.length) {
        throw new Error(
          result.errors?.[0]?.message ||
          "API request failed"
        );
      }

      return result.data;
    },
    [token]
  );

  // Retrieve tasks from PostgreSQL
  const loadTasks = useCallback(async () => {
    try {
      const data = await graphql(`
        query {
          tasks {
            id
            title
            priority
            completed
          }
        }
      `);

      setTasks(data.tasks || []);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [graphql]);

  // Initialize authenticated WebSocket subscription
  useEffect(() => {
    if (!isAuthenticated || !token) {
      return;
    }

    let active = true;

    // Load initial task data asynchronously
    const initializeTasks = async () => {
      await Promise.resolve();

      if (active) {
        await loadTasks();
      }
    };

    void initializeTasks();

    const client = createClient({
      url: WS_URL,

      connectionParams: {
        Authorization: `Bearer ${token}`
      },

      retryAttempts: 5,
      keepAlive: 30000,

      on: {
        connected: () => {
          if (active) {
            setConnection("Live");
            void loadTasks();
          }
        },

        closed: () => {
          if (active) {
            setConnection("Disconnected");
          }
        },

        error: () => {
          if (active) {
            setConnection("Connection error");
          }
        }
      }
    });

    const unsubscribe = client.subscribe(
      {
        query: `
          subscription {
            taskChanged {
              action
              id
              task {
                id
                title
                priority
                completed
              }
            }
          }
        `
      },
      {
        next: () => {
          if (active) {
            void loadTasks();
          }
        },

        error: () => {
          if (active) {
            setConnection("Subscription error");
          }
        },

        complete: () => {
          if (active) {
            setConnection("Disconnected");
          }
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
      void client.dispose();
    };
  }, [isAuthenticated, token, loadTasks]);

  // Create task
  async function addTask(event) {
    event.preventDefault();

    if (!title.trim() || loading) {
      return;
    }

    setLoading(true);
    setError("");

    try {
      await graphql(
        `
          mutation (
            $title: String!,
            $priority: Priority!
          ) {
            createTask(
              title: $title,
              priority: $priority
            ) {
              id
              title
              priority
              completed
            }
          }
        `,
        {
          title: title.trim(),
          priority
        }
      );

      setTitle("");
      await loadTasks();

    } catch (err) {
      setError(err.message);

    } finally {
      setLoading(false);
    }
  }

  // Update task completion status
  async function toggleTask(task) {
    setError("");

    try {
      await graphql(
        `
          mutation (
            $id: ID!,
            $completed: Boolean!
          ) {
            updateTask(
              id: $id,
              completed: $completed
            ) {
              id
              completed
            }
          }
        `,
        {
          id: task.id,
          completed: !task.completed
        }
      );

      await loadTasks();

    } catch (err) {
      setError(err.message);
    }
  }

  // Delete task
  async function deleteTask(id) {
    setError("");

    try {
      await graphql(
        `
          mutation ($id: ID!) {
            deleteTask(id: $id)
          }
        `,
        { id }
      );

      await loadTasks();

    } catch (err) {
      setError(err.message);
    }
  }

  // Cognito logout
  async function logout() {
    const domain =
      import.meta.env.VITE_COGNITO_DOMAIN;

    const clientId =
      import.meta.env.VITE_COGNITO_CLIENT_ID;

    const redirect =
      import.meta.env.VITE_COGNITO_REDIRECT_URI;

    try {
      await auth.removeUser();

      window.location.href =
        `${domain}/logout` +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&logout_uri=${encodeURIComponent(redirect)}`;

    } catch (err) {
      setError(err.message);
    }
  }

  // Authentication loading screen
  if (auth.isLoading) {
    return (
      <main className="login">
        <div className="login-card">
          <h1>Task Manager</h1>
          <p>Loading application...</p>
        </div>
      </main>
    );
  }

  // Authentication error screen
  if (auth.error) {
    return (
      <main className="login">
        <div className="login-card">
          <h1>Authentication error</h1>
          <p>{auth.error.message}</p>

          <button
            onClick={() => auth.signinRedirect()}
          >
            Sign in again
          </button>
        </div>
      </main>
    );
  }

  // Login screen
  if (!isAuthenticated) {
    return (
      <main className="login">
        <div className="login-card">
          <h1>Task Manager</h1>

          <p>
            Secure cloud-based task management
          </p>

          <button
            onClick={() => auth.signinRedirect()}
          >
            Sign in securely
          </button>

          <small>
            Protected by Amazon Cognito
          </small>
        </div>
      </main>
    );
  }

  const completed = tasks.filter(
    (task) => task.completed
  ).length;

  const pending = tasks.length - completed;

  // Main dashboard
  return (
    <main className="dashboard">

      <header>
        <div>
          <h1>Task Manager</h1>

          <p>
            Organize, track and manage your tasks.
          </p>

          <small>
            {auth.user?.profile.email}
          </small>
        </div>

        <div className="header-actions">

          <span
            className={
              connection === "Live"
                ? "live"
                : "offline"
            }
          >
            ● {connection}
          </span>

          <button
            className="secondary"
            onClick={logout}
          >
            Sign out
          </button>

        </div>
      </header>

      <section className="stats">

        <div className="stat">
          Total Tasks
          <strong>{tasks.length}</strong>
        </div>

        <div className="stat">
          Completed
          <strong className="green">
            {completed}
          </strong>
        </div>

        <div className="stat">
          Pending
          <strong className="orange">
            {pending}
          </strong>
        </div>

      </section>

      {error && (
        <div className="error">
          {error}
        </div>
      )}

      <form
        onSubmit={addTask}
        className="task-form"
      >

        <input
          type="text"
          value={title}
          onChange={(event) =>
            setTitle(event.target.value)
          }
          placeholder="Enter a new task"
          maxLength={255}
          required
        />

        <select
          value={priority}
          onChange={(event) =>
            setPriority(event.target.value)
          }
        >
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
        </select>

        <button
          type="submit"
          disabled={loading}
        >
          {loading ? "Adding..." : "Add Task"}
        </button>

      </form>

      <section className="task-list">

        <h2>My Tasks</h2>

        {tasks.length === 0 && (
          <p>
            No tasks yet. Create your first task.
          </p>
        )}

        {tasks.map((task) => (

          <article
            className="task"
            key={task.id}
          >

            <input
              type="checkbox"
              checked={task.completed}
              onChange={() => toggleTask(task)}
              aria-label={`Complete ${task.title}`}
            />

            <span
              className={
                task.completed ? "done" : ""
              }
            >
              {task.title}
            </span>

            <span
              className={
                `priority ${task.priority.toLowerCase()}`
              }
            >
              {task.priority}
            </span>

            <button
              type="button"
              className="delete"
              onClick={() => deleteTask(task.id)}
            >
              Delete
            </button>

          </article>

        ))}

      </section>

      <footer>
        AWS CloudFront · API Gateway · ECS · Lambda · RDS
      </footer>

    </main>
  );
}

export default App;
