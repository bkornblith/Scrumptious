import Link from 'next/link';

export function BackLink() {
  return (
    <Link className="action back" href="/">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 5l-7 7 7 7" />
      </svg>
      All recipes
    </Link>
  );
}
