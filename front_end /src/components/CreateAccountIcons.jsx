import { AppleIcon, FacebookIcon, GoogleIcon } from "./AuthIcons.jsx";

const microsoftIcon = (
  <svg width="20" height="20" viewBox="0 0 21 21" aria-hidden="true">
    <rect x="1" y="1" width="9" height="9" fill="#F25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
    <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
  </svg>
);

export function MicrosoftIcon() {
  return microsoftIcon;
}

const lineIcon = (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" rx="5" fill="#06C755" />
    <path
      fill="#FFFFFF"
      d="M19.2 11.2c0-3.2-3.2-5.8-7.2-5.8s-7.2 2.6-7.2 5.8c0 2.9 2.5 5.3 6 5.7.2.1.5.2.6.4.1.2 0 .5 0 .7l-.1.6c0 .2-.2.8.7.4.9-.4 4.7-2.8 6.4-4.8 1.2-1.3 1.8-2.6 1.8-3z"
    />
    <text
      x="12"
      y="12.6"
      textAnchor="middle"
      fill="#06C755"
      fontSize="4.6"
      fontWeight="800"
      fontFamily="Inter, system-ui, sans-serif"
    >
      LINE
    </text>
  </svg>
);

export function LineIcon() {
  return lineIcon;
}

const yahooIcon = (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#6001D2"
      d="M4.2 8.2h3.3l2.1 5.1 2.2-5.1h3.1l-4.5 9.8H7.3l1.1-2.3-4.2-7.5zm12.9-2.7l3.2.8-2.8 6.7-2.6-.7 2.2-6.8zm-2.4 9.5a1.55 1.55 0 1 1 0 3.1 1.55 1.55 0 0 1 0-3.1z"
    />
  </svg>
);

export function YahooIcon() {
  return yahooIcon;
}

const eyeIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle
      cx="12"
      cy="12"
      r="3"
      stroke="currentColor"
      strokeWidth="1.75"
    />
  </svg>
);

export function EyeIcon() {
  return eyeIcon;
}

const eyeOffIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M17.94 17.94A10.6 10.6 0 0 1 12 19.5C5.6 19.5 2 12 2 12a18.2 18.2 0 0 1 4.28-5.18M9.9 5.24A10.2 10.2 0 0 1 12 4.5C18.4 4.5 22 12 22 12a18.4 18.4 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <line
      x1="3"
      y1="3"
      x2="21"
      y2="21"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

export function EyeOffIcon() {
  return eyeOffIcon;
}

export const SOCIAL_PROVIDERS = [
  { id: "Google", label: "Sign up with Google", Icon: GoogleIcon },
  { id: "Facebook", label: "Sign up with Facebook", Icon: FacebookIcon },
  { id: "Apple", label: "Sign up with Apple", Icon: AppleIcon },
  { id: "Microsoft", label: "Sign up with Microsoft", Icon: MicrosoftIcon },
  { id: "LINE", label: "Sign up with LINE", Icon: LineIcon },
  { id: "Yahoo", label: "Sign up with Yahoo", Icon: YahooIcon },
];
