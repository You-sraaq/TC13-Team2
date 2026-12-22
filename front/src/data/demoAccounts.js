export const DEMO_ACCOUNTS = [
  {
    email: "nassim.b@doxa.com",
    password: "password123",
    name: "Nassim B.",
    role: "Department Manager",
    route: "/manager",
  },
  {
    email: "recruiter@doxa.com",
    password: "password123",
    name: "Nassim B.",
    role: "Recruiter",
    route: "/recruiter",
  },
  {
    email: "evaluator@doxa.com",
    password: "password123",
    name: "Rania Belhadj",
    role: "Internal Evaluator",
    route: "/internal-evaluator",
  },
  {
    email: "hrr.@gmail.com",
    password: "123456",
    name: "Nassim B.",
    role: "HR",
    route: "/hr",
  },
  {
    email: "evaluator@gmail.com",
    password: "123456",
    name: "Rania Belhadj",
    role: "Evaluator",
    route: "/evaluator",
  },
];

export function findDemoAccountByEmail(email) {
  const normalized = email.trim().toLowerCase();
  return DEMO_ACCOUNTS.find((account) => account.email === normalized) || null;
}

export function findDemoAccount(email, password) {
  const account = findDemoAccountByEmail(email);
  if (!account || account.password !== password) {
    return null;
  }
  return account;
}
