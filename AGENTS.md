# Project instructions

- Project: Korean League of Legends custom-game team builder.
- Source: GitHub `sangbeen0912/LoL-Build-a-team`, hosting: Cloudflare, backend: Firebase Auth + Firestore.
- Keep Korean UI readable and responsive. Show local demo data as demo; never imply cloud synchronization without a successful Firebase connection.
- Support administrator-entered roster and self-entered profiles. Enforce ownership and permissions in Firestore rules, not just UI.
- Balance using the actual assigned lane's tier. Respect registered lanes, locks, same-team and different-team constraints.
- Preserve confirmed match snapshots when profiles change. Archive roster entries rather than erasing match history.
- For requested changes, implement, run appropriate tests, build, push, and verify Cloudflare deployment. The user authorizes this workflow.
- The user chooses each commit message. For the initial implementation use exactly `팀빌드 프로토 타입 생성`.
- Never commit credentials, service-account keys, local Firebase config, generated dist files, or work files.
