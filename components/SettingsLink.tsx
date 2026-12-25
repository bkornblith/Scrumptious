import Link from 'next/link';

export function SettingsLink() {
  return (
    <Link className="action settings-link" href="/settings" aria-label="Settings">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" />
      </svg>
    </Link>
  );
}
