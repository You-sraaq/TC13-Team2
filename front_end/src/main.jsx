import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import CreateAccountStep1 from "./pages/CreateAccountStep1.jsx";
import "./styles.css";

function isCreateAccountRoute() {
  const { pathname, hash } = window.location;
  return pathname === "/create-account" || hash === "#create-account";
}

function Root() {
  const [isCreateAccount, setIsCreateAccount] = useState(isCreateAccountRoute);

  useEffect(() => {
    const syncRoute = () => setIsCreateAccount(isCreateAccountRoute());
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("hashchange", syncRoute);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener("hashchange", syncRoute);
    };
  }, []);

  return isCreateAccount ? <CreateAccountStep1 /> : <App />;
}

createRoot(document.getElementById("root")).render(<Root />);
