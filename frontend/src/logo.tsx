type P = { className?: string };

/** White shield-check glyph for the gradient brand mark. */
export const LogoGlyph = ({ className }: P) => (
  <svg viewBox="0 0 24 24" width="20" height="20" className={className} aria-hidden>
    <path
      d="M12 3 L18.5 5.6 V11.8 C18.5 16.4 15.6 19.2 12 20.8 C8.4 19.2 5.5 16.4 5.5 11.8 V5.6 Z"
      fill="none"
      stroke="#fff"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path
      d="M8.7 11.9 L11 14.3 L15.4 9.3"
      fill="none"
      stroke="#fff"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const IconGitHub = ({ className }: P) => (
  <svg viewBox="0 0 24 24" width="18" height="18" className={className} fill="currentColor" aria-hidden>
    <path d="M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.8 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17 4.6 18 4.9 18 4.9c.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.5-2.7 5.5-5.3 5.8.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6 4.6-1.5 7.9-5.8 7.9-10.9C23.5 5.7 18.3.5 12 .5z"/>
  </svg>
);

export const IconX = ({ className }: P) => (
  <svg viewBox="0 0 24 24" width="17" height="17" className={className} fill="currentColor" aria-hidden>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"/>
  </svg>
);
