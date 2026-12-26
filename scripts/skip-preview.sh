#!/bin/sh
# Vercel runs this before each build: 0 skips the build, 1 goes ahead.
# The live site always builds. A branch gets a preview only when its last commit's title has [preview] in it,
# because Vercel builds one thing at a time, and a preview nobody opens can hold up the live site.
[ "$VERCEL_ENV" = production ] && exit 1
case "$(printf '%s\n' "$VERCEL_GIT_COMMIT_MESSAGE" | head -n 1)" in
  *'[preview]'*) exit 1 ;;
esac
echo 'No [preview] in the commit title, so there is no preview.'
exit 0
