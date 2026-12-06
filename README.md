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
