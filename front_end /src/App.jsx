import { useEffect, useState } from "react";
import CreateAccountFlow from "./pages/CreateAccountFlow.jsx";
import SignIn from "./pages/SignIn.jsx";

function getRoute() {
  const { pathname, hash } = window.location;
  if (pathname === "/create-account/step-2" || hash === "#create-account-step-2") {
    return "create-account-step-2";
  }
  if (pathname === "/create-account" || hash === "#create-account") {
    return "create-account-step-1";
  }
  return "sign-in";
}

export default function App() {
  const [route, setRoute] = useState(getRoute);

  useEffect(() => {
    const syncRoute = () => setRoute(getRoute());
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("hashchange", syncRoute);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener("hashchange", syncRoute);
    };
  }, []);

  function navigate(path) {
    window.history.pushState({}, "", path);
    setRoute(getRoute());
  }

  if (route === "sign-in") {
    return <SignIn onNavigateCreateAccount={() => navigate("/create-account")} />;
  }

  return (
    <CreateAccountFlow
      step={route === "create-account-step-2" ? 2 : 1}
      onNavigateStep2={() => navigate("/create-account/step-2")}
      onNavigateSignIn={() => navigate("/")}
    />
  );
}
