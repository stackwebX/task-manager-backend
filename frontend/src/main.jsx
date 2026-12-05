
import { createRoot } from "react-dom/client";
import { AuthProvider } from "react-oidc-context";
import App from "./App.jsx";
import "./index.css";

const cognitoConfig = {
  authority:
    import.meta.env.VITE_COGNITO_AUTHORITY,

  client_id:
    import.meta.env.VITE_COGNITO_CLIENT_ID,

  redirect_uri:
    import.meta.env.VITE_COGNITO_REDIRECT_URI,

  response_type: "code",

  scope:
    import.meta.env.VITE_COGNITO_SCOPE,

  automaticSilentRenew: true,

  onSigninCallback: () => {
    window.history.replaceState(
      {},
      document.title,
      window.location.pathname
    );
  }
};

createRoot(
  document.getElementById("root")
).render(
  <AuthProvider {...cognitoConfig}>
    <App />
  </AuthProvider>
);
