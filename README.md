# HighTeacher

고등부 교사 공간의 로그인 화면입니다. GitHub Pages에서 정적으로 제공하며, Google 로그인과 회원 계정은 Firebase Authentication이 관리합니다.

## 배포와 Google 로그인

1. GitHub 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정합니다.
2. Firebase 콘솔에서 **Authentication → Sign-in method → Google**을 활성화합니다. 프로젝트 지원 이메일을 선택하고 저장합니다.
3. **Authentication → Settings → Authorized domains**에 `sohn0356-git.github.io`를 추가합니다. 커스텀 도메인이 있다면 해당 호스트를 등록합니다.
4. `github-pages` 환경에 Firebase 웹 앱의 `apiKey`, `authDomain`, `projectId`, `appId`를 개별 변수로 등록합니다. GitHub는 변수 이름을 대문자로 표시할 수 있습니다. `storageBucket`, `messagingSenderId`, `measurementId`, `databaseURL`은 선택 사항입니다. 개별 필수 변수가 없으면 JSON 형식의 `FIREBASE_CONFIG`를 사용합니다.
5. **Actions → Deploy HighTeacher to GitHub Pages → Run workflow**에서 배포합니다. Google 로그인은 브라우저 팝업으로 열립니다. 첫 로그인 시 Firebase에 계정이 생성됩니다.

교사 전용 자료를 추가할 경우 Firebase Security Rules 또는 서버에서 승인된 교사의 접근을 제한해야 합니다. 현재 로그인 화면은 교사 자격을 심사하지 않습니다.

[Firebase 웹 Google 로그인 설정](https://firebase.google.com/docs/auth/web/google-signin)

## 설치와 로컬 확인

안드로이드 Chrome에서는 앱 설치, 아이폰 Safari에서는 공유 → 홈 화면에 추가를 선택합니다. 첫 방문 후 오프라인에서 앱의 기본 화면을 열 수 있으며 Google 로그인에는 인터넷 연결이 필요합니다.

Node.js 24에서 `node scripts/build.mjs`를 실행하면 `dist/`에 배포 파일이 만들어집니다. `python3 -m http.server 3000 --directory dist`로 확인할 수 있습니다. 로그인까지 확인하려면 빌드에 공개 웹 앱 설정을 전달하고 로컬 호스트를 Firebase 승인된 도메인에 추가하세요.

## Firestore 교사 명단

1. Firebase 콘솔에서 Cloud Firestore를 생성합니다. 새 데이터베이스에는 저장소의 `firestore.rules`를 적용합니다. 이미 다른 기능의 규칙이 있다면 기존 규칙을 보존하며 `teacherAccess`와 `teachers` 규칙을 합칩니다. 모든 문서에 접근을 허용하는 기존 규칙이 있으면 제거하거나 범위를 좁힙니다.
2. 승인할 교사가 Google로 최초 로그인한 뒤 **Authentication → Users**에서 해당 계정의 UID를 확인합니다. Firestore 콘솔에서 `teacherAccess/{UID}` 문서를 만들고 문자열 필드 `role`에 `teacher` 또는 `admin`을 입력합니다.
3. 관리자 계정의 `teacherAccess/{UID}` 문서에서 `role`을 `admin`으로 설정합니다. `teacherSettings/administrators` 문서의 `uids` 배열에는 승인한 관리자 UID를 한 개 또는 두 개 등록합니다.
4. 관리자 계정으로 HighTeacher에 로그인한 뒤 **관리자 페이지 → 교사 명단 JSON 가져오기**에서 비공개 명단 파일을 선택합니다. JSON은 `id`, `name`, `birth_date`, `phone`, `assigned_class`, `role`을 담은 객체 배열입니다. 같은 ID의 기존 문서는 유지됩니다.

명단 문서의 역할은 화면 표시용입니다. 로그인 계정의 실제 권한은 콘솔에서 관리하는 `teacherAccess` 문서로 제어합니다. 실제 명단 JSON을 저장소나 Pages 배포 폴더에 넣지 마세요.

**주간 마니또**에서는 한국 시간 기준 주간의 출석 교사를 체크하고 추첨합니다. 같은 주의 최초 결과만 저장됩니다. 추첨 결과는 관리자 페이지에서 볼 수 있습니다.

## 주보, 일정, 계정 연결

- 신규 Google 계정은 연결 요청을 만들고, 관리자 페이지의 **Google 계정 연결**에서 기존 교사를 선택합니다. 한 계정과 한 교사 기록을 한 번씩 연결합니다. 기존 관리자의 역할은 유지됩니다.
- **더보기 → 내 페이지**에서 연결된 교사가 이름, 생년월일, 전화번호를 수정합니다. 담당반과 역할은 관리자만 변경합니다. 주보에서 연결된 담당 순서와 일정 탭에서 배정된 할 일도 조회할 수 있습니다.
- 승인된 교사는 **주보** 탭에서 주차별 예배 큐시트를 편집하고 PNG로 저장할 수 있습니다. **일정** 탭에서는 일정과 교사를 지정한 할 일을 올릴 수 있습니다.
- 이 버전의 Firestore 기능을 사용하려면 최신 `firestore.rules`를 Firebase에 게시합니다.
