# HighTeacher

고등부 교사 공간의 로그인 화면입니다. GitHub Pages에서 정적으로 제공하며, 카카오 로그인과 회원 계정은 Firebase Authentication이 관리합니다.

## 배포와 카카오 로그인

1. GitHub 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정합니다.
2. Firebase 프로젝트에 웹 앱을 등록하고 **Authentication with Identity Platform**으로 업그레이드합니다. **Authentication → Settings → Authorized domains**에 `sohn0356-git.github.io`를 추가합니다. 커스텀 도메인이 있다면 해당 호스트를 추가합니다.
3. **Kakao Developers**에서 카카오 로그인과 OpenID Connect를 활성화합니다. REST API 키의 카카오 로그인 리디렉션 URI에 Firebase에서 안내하는 콜백 주소를 등록합니다. 기본 Firebase 인증 도메인을 쓰는 경우 `https://<project-id>.firebaseapp.com/__/auth/handler`입니다.
4. Firebase **Authentication → Sign-in method → Add new provider → OpenID Connect**에서 **Code flow**를 선택합니다. Issuer는 `https://kauth.kakao.com`, Client ID는 카카오 REST API 키, Client Secret은 활성화된 카카오 로그인 Client Secret을 사용합니다. 카카오 Client Secret은 Firebase 제공자 설정에 저장합니다.
5. GitHub **Settings → Secrets and variables → Actions → Variables**에 아래 값을 등록합니다.

   | 변수 | 값 |
   | --- | --- |
   | `FIREBASE_CONFIG` | Firebase 프로젝트 설정의 웹 앱 구성 객체를 JSON으로 입력합니다. `apiKey`, `authDomain`, `projectId`, `appId`가 필요합니다. |
   | `FIREBASE_KAKAO_PROVIDER_ID` | Firebase에 표시되는 제공자 ID입니다. 생략하면 `oidc.kakao`를 사용합니다. |

   빌드는 Firebase의 공개 웹 앱 설정만 배포합니다.

6. **Actions → Deploy HighTeacher to GitHub Pages → Run workflow**를 실행합니다. 첫 로그인은 Firebase Auth에 계정을 만들고, 같은 카카오 계정의 다음 로그인은 기존 계정을 사용합니다. 카카오 로그인은 브라우저 팝업에서 열립니다.

교사 전용 자료를 추가할 경우 Firebase Security Rules 또는 서버에서 승인된 교사의 접근을 제한해야 합니다. 현재 로그인 화면은 교사 자격을 심사하지 않습니다.

[Firebase 웹 OpenID Connect 설정](https://firebase.google.com/docs/auth/web/openid-connect) · [카카오 OpenID Connect 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite)

## 설치와 로컬 확인

안드로이드 Chrome에서는 앱 설치, 아이폰 Safari에서는 공유 → 홈 화면에 추가를 선택합니다. 첫 방문 후 오프라인에서 앱의 기본 화면을 열 수 있으며 카카오 로그인에는 인터넷 연결이 필요합니다.

Node.js 24에서 `node scripts/build.mjs`를 실행하면 `dist/`에 배포 파일이 만들어집니다. `python3 -m http.server 3000 --directory dist`로 확인할 수 있습니다. 로그인까지 확인하려면 빌드에 공개 웹 앱 설정을 전달하고 로컬 호스트를 Firebase 승인된 도메인에 추가하세요.
