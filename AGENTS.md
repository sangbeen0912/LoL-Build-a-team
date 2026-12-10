# Project instructions

- Project: Korean League of Legends custom-game team builder.
- Source: GitHub `sangbeen0912/LoL-Build-a-team`, hosting: Cloudflare, backend: Firebase Auth + Firestore.
- Keep Korean UI readable and responsive. Show local demo data as demo; never imply cloud synchronization without a successful Firebase connection.
- Support administrator-entered roster and self-entered profiles. Enforce ownership and permissions in Firestore rules, not just UI.
- Balance using the actual assigned lane's tier. Respect registered lanes, locks, same-team and different-team constraints.
- Preserve confirmed match snapshots when profiles change. Archive roster entries rather than erasing match history.
- For requested changes, implement, test, build and push using the user-chosen commit message. Deploy Cloudflare only when the user also requests app updates (앱 최신화); making changes alone does not authorize deployment.
- The user chooses each commit message. For the initial implementation use exactly `팀빌드 프로토 타입 생성`.
- Never commit credentials, service-account keys, local Firebase config, generated dist files, or work files.
- Firebase project: `lol-teambuild-d265e`; Enterprise native database: `default`; location: `asia-northeast3`; realtime updates enabled.
- Production: `https://lol-build-a-team.pages.dev/`. Cloudflare account: `d1855e6cf036d2a12f1c4be8972b5e2f`; Pages project: `lol-build-a-team`.
- This Pages project uses Direct Upload. After pushing, build with the ignored local Firebase web config and deploy `dist/` to the existing project with the authenticated Wrangler Pages CLI (or upload its contents as a ZIP). Preserve the production URL. GitHub Actions runs tests/builds; it does not deploy automatically.
- Preserve Google + email/password sign-in, Korean account recovery messages, Firebase-managed session persistence, and account/group subscription isolation.

- Manually selected champion preferences are signatures. Read legacy `most3` as signature when `signature` is absent; never infer actual picks from it. Actual most 3 derives only from championPicks in matches with recorded results. Preserve old matches and snapshot participants.
