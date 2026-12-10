# 팀빌드 · LoL Build a Team

라인마다 다른 실력을 반영하는 롤 내전 팀 편성 웹앱입니다. GitHub에서 소스를 관리하고 Cloudflare로 배포하며 Firebase Authentication / Cloud Firestore로 계정과 모임 데이터를 관리합니다.

## 기능

- 모임별 명단, 운영자 대신 등록 / 본인 직접 등록
- 클릭형 라인 추가 탭, 라인별 티어 1~4, 마스터 이상 LP, 선호 라인
- 참가자 10명, 5개 라인에 각 2명, 등록 라인만 배치
- 팀 전력 및 라인 격차를 비교한 최대 3가지 조합
- 라인 고정, 같은 팀 / 다른 팀 조건, 선호도 우선 옵션
- 같은 라인 양 팀 교환 및 전력 재계산, 조건 위반 방지, 결과 복사
- 경기 확정 당시 스냅샷, 승패 기록, 변경 기록
- Google / 이메일 로그인, 모임 생성, 만료되는 초대 코드
- 닉네임·비밀번호 확인을 포함한 회원가입, 이메일 확인 메일, 비밀번호 재설정, 로그인 상태 유지 및 로그아웃
- 운영자 확인 후 기존 프로필과 계정 연결, 본인 스탯 편집
- 모임장 / 운영자 / 일반 멤버 권한과 Firestore 보안 규칙
- 멤버 보관·복원, 데이터 JSON 내보내기, 체험 명단 가져오기
- Firebase 설정 전에는 예시 데이터와 기기 저장으로 명확히 구분되는 체험 모드

## 로컬 실행 및 검증

Node.js 22 이상만 필요합니다. 프런트엔드 빌드에 외부 패키지를 설치하지 않습니다.

```sh
node --test tests/*.test.mjs
node scripts/build.mjs
node scripts/serve.mjs dist
```

개발 서버: `node scripts/serve.mjs` / 주소: `http://127.0.0.1:4173`.

## Firebase 설정

1. Firebase 프로젝트에서 웹 앱을 등록합니다.
2. Authentication에서 Google 및 이메일/비밀번호 로그인 제공자를 활성화합니다.
3. Cloud Firestore 데이터베이스를 만듭니다.
4. 이 저장소의 `firestore.rules`를 배포합니다. 테스트 모드의 공개 규칙을 사용하지 않습니다.
5. 웹 앱의 **공개 클라이언트 설정**을 `firebase.config.local.json`에 넣거나 Cloudflare 빌드 환경변수 `FIREBASE_CONFIG`에 JSON으로 설정합니다. 서비스 계정 키는 넣지 않습니다.
6. Authentication의 승인된 도메인에 실제 Cloudflare 사이트 주소와 사용할 자체 도메인을 등록합니다.
7. 다시 빌드·배포합니다. 로그인 → 모임 생성 → 멤버 등록 순서로 사용합니다.

예시 설정(값은 Firebase 콘솔에서 복사):

```json
{
  "apiKey": "PUBLIC_WEB_API_KEY",
  "authDomain": "PROJECT_ID.firebaseapp.com",
  "projectId": "PROJECT_ID",
  "storageBucket": "PROJECT_ID.firebasestorage.app",
  "messagingSenderId": "PUBLIC_SENDER_ID",
  "appId": "PUBLIC_WEB_APP_ID"
}
```

배포 명령: `npx -y firebase-tools@latest deploy --only firestore --project PROJECT_ID`. Firebase CLI가 설치·인증된 환경에서 실행합니다.

## Cloudflare 배포

현재 운영 주소는 `https://lol-build-a-team.pages.dev/`입니다. 기존 `lol-build-a-team` Pages 프로젝트는 **Direct Upload** 방식입니다. GitHub 푸시 후 테스트·빌드를 통과한 `dist/` 내용물을 ZIP으로 묶어 해당 프로젝트에 새 프로덕션 배포로 업로드합니다. GitHub Actions는 검사만 수행하며 배포를 자동 실행하지 않습니다.

현재 Firebase 프로젝트는 `lol-teambuild-d265e`, Enterprise 네이티브 데이터베이스 ID는 `default`, 위치는 `asia-northeast3`입니다. 실시간 공동 편집을 위해 Core API와 실시간 리스너를 사용합니다. Firebase 공개 웹 설정의 `databaseId`에 `default`를 지정합니다. 실제 웹 설정은 커밋하지 않는 `firebase.config.local.json`에서 읽습니다.

새 Git 연동 프로젝트로 운영할 때의 빌드 설정은 아래와 같습니다.

Cloudflare Pages에 GitHub 저장소를 연결합니다.

| 설정 | 값 |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Build command | `node scripts/build.mjs` |
| Build output directory | `dist` |
| Node.js | 22 이상 |
| 환경변수 | `FIREBASE_CONFIG` (Firebase 웹 설정 JSON) |

Workers Static Assets를 사용한다면 `node scripts/build.mjs` 후 `wrangler deploy`로 배포할 수 있습니다. `wrangler.jsonc`가 포함되어 있습니다. Firebase 웹 설정은 빌드 시 공개 클라이언트 파일로 출력됩니다.

## 밸런스 계산

브라우저 Web Worker에서 라인 배치를 탐색하므로 계산 중에도 화면을 사용할 수 있습니다. 팀 색상만 반대인 조합은 중복으로 세지 않습니다. 다른 팀원 구성의 조합을 최대 3개 제시합니다.

아이언 4 = 100점으로 시작해 단계마다 100점. 다이아몬드 1 = 2800점. 마스터 / 그랜드마스터 / 챌린저는 각각 기본 3000 / 3300 / 3600점 + LP × 0.5를 사용합니다. 초기 모임용 기준이며 공식 MMR이나 실제 승률이 아닙니다.

평가식: 팀 총점 차이 × 3 + 라인 격차 합 × 0.45 + 최대 라인 격차 × 0.25 + 비선호 배치 수 × 가중치. 비선호 가중치는 밸런스 모드 50, 선호 모드 600입니다.

## 변경 작업 규칙

기능 수정 → 관련 테스트 → 빌드 → 사용자가 정한 메시지로 커밋·푸시 순서로 진행합니다. 앱 최신화를 요청한 경우에만 Cloudflare 배포 및 실제 URL 확인까지 진행합니다. 사용자가 지정하지 않은 커밋 메시지는 임의로 확정하지 않습니다. 멤버의 라인별 티어는 사용자가 입력한 평가이며 공식 전적 자동 조회와 구분합니다.


## 시그니쳐·모스트 3·내전 승률

시그니쳐는 프로필에서 직접 선택하는 최대 3명의 선호 챔피언입니다. 기존 프로필의 수동 선택 most3는 signature 필드가 없을 때 시그니쳐로 그대로 읽습니다. 프로필을 저장할 때 signature로 보존하며 기존 필드를 정리합니다. 일괄 초기화나 기존 경기 변경은 하지 않습니다. 실제 모스트 3는 승리 팀이 기록된 경기에서 해당 멤버가 플레이한 챔피언 횟수 순으로 집계합니다. 동률은 승리 횟수, 챔피언 한국어 이름 순으로 정렬합니다. 시그니쳐는 실제 플레이로 자동 입력되지 않습니다. Riot Data Dragon 한국어 목록은 node scripts/update-champions.mjs로 갱신할 수 있습니다.

경기 기록에서 운영자가 각 참가자의 실제 챔피언을 선택하고 저장합니다. 선택적 championPicks 맵은 확정된 경기 스냅샷의 player.id를 챔피언 ID로 연결합니다. 기존 경기에 이 필드가 없어도 그대로 열리고 사람 승률에 포함됩니다. 미기록 챔피언은 챔피언 통계에서 제외합니다. 경기 명단·라인·티어·생성 시점은 수정하지 않습니다.

경기 기록 → 승률 통계에서 사람별, 챔피언별, 사람별 챔피언의 전적·승·패·승률을 확인합니다. 결과 입력 경기만 집계하며 승률은 승리/(승리+패배)로 소수 첫째 자리까지 표시합니다. 같은 챔피언의 중복 픽은 참가자별 플레이 횟수로 각각 집계합니다. 멤버 ID로 구분하므로 동명이인을 합치지 않으며 보관한 멤버의 전적도 유지합니다. 결과/챔피언 수정 및 결과 취소가 즉시 반영됩니다.

현재 모임의 실시간 경기 스냅샷과 로컬 체험 데이터를 같은 순수 집계 함수로 처리합니다. 수정 결과가 즉시 보이는 공동 편집이 필요하여 기존 실시간 구독을 유지합니다. 통계 전용 중복 컬렉션이나 카운터를 저장하지 않으므로 과거 기록을 마이그레이션하거나 결과 취소 때 카운터를 되돌릴 필요가 없습니다.

Firestore 규칙은 기존 모임 멤버만 읽도록 유지하고 운영자만 결과와 championPicks를 변경할 수 있게 제한합니다. 챔피언 맵의 키는 그 경기 참가자 ID만 허용하며 각 값은 최대 40자, 최대 10개입니다. 스냅샷 변경은 허용하지 않습니다. 결과는 해당 필드만 업데이트하고 챔피언 편집은 트랜잭션으로 본인이 변경한 슬롯만 병합합니다. 같은 슬롯의 충돌은 다시 확인하도록 알립니다.

## 내 방 탭

첫 화면 고정과 탭 삭제는 계정 전용입니다. 삭제는 users/{uid}/groups/{g}.hidden만 변경하며 공유 방과 명단·경기 기록은 보존하고 복원할 수 있습니다. 마지막 탭 삭제는 트랜잭션과 보안 규칙에서 다른 살아 있는 탭을 확인하여 차단합니다. 고정한 방은 맨 위에 표시되고 로그인 시 먼저 열립니다. 계정 이름은 Firebase Auth 표시 이름만 변경합니다.

## 배포

Cloudflare Direct Upload 프로젝트 lol-build-a-team의 기존 프로덕션 URL을 유지합니다. 사용자가 앱 최신화를 요청하면 빌드한 dist를 기존 Pages 프로젝트에 Wrangler CLI로 직접 배포합니다. CLI 로그인은 사용자 홈의 Wrangler 저장소에서 관리하며 파일 내용을 읽거나 저장소에 복사하지 않습니다. GitHub Actions는 테스트와 빌드만 실행합니다.
