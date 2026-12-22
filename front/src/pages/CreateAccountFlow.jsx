import { useState } from "react";
import CreateAccountStep1 from "./CreateAccountStep1.jsx";
import CreateAccountStep2 from "./CreateAccountStep2.jsx";

export default function CreateAccountFlow({
  step = 1,
  onNavigateStep2,
  onNavigateSignIn,
}) {
  const [accountEmail, setAccountEmail] = useState("");

  function handleStep1Continue({ email }) {
    setAccountEmail(email);
    onNavigateStep2();
  }

  return step === 2 ? (
    <CreateAccountStep2
      email={accountEmail}
      onNavigateSignIn={onNavigateSignIn}
    />
  ) : (
    <CreateAccountStep1
      initialEmail={accountEmail}
      onContinue={handleStep1Continue}
      onNavigateSignIn={onNavigateSignIn}
    />
  );
}
