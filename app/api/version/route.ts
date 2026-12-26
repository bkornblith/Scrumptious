export const dynamic = 'force-static';

/** Which build is live. Open apps ask this, and move to it when it isn't theirs. It is a fixed file, so asking costs nothing. */
export const GET = () => new Response(process.env.APP_VERSION);
