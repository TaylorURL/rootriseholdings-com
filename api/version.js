// The commit this deployment was built from. Never cached, or it would report an old build.
// process is read through globalThis so a browser-only linter accepts this server file.
export default function handler(request, response) {
  const build = globalThis.process?.env?.VERCEL_GIT_COMMIT_SHA || 'dev'
  response.setHeader('Cache-Control', 'no-store, max-age=0')
  response.status(200).json({ build })
}
