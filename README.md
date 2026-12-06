# HighTeacher

고등부 교사 공간의 로그인 화면입니다. GitHub Pages에서 정적으로 제공하며, 카카오 OAuth와 회원 계정은 Supabase Auth가 관리합니다.

## 배포와 카카오 로그인

1. GitHub 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정합니다.
2. Supabase에서 HighTeacher용 프로젝트를 준비합니다. **Authentication → URL Configuration**에서 Site URL과 Redirect URLs에 `https://sohn0356-git.github.io/HighTeacher/`를 등록합니다. 커스텀 도메인이 있다면 실제 배포 주소를 사용합니다.
3. [Kakao Developers](https://developers.kakao.com/)에서 앱을 만들고 카카오 로그인을 활성화합니다. **앱 설정 → 플랫폼 키 → REST API 키**의 카카오 로그인 Redirect URI에 Supabase Kakao 제공자가 표시하는 Callback URL을 등록합니다. 일반적으로 `https://<project-ref>.supabase.co/auth/v1/callback`입니다.
4. Kakao Developers의 동의 항목에서 닉네임과 프로필 사진을 설정합니다. Supabase **Authentication → Sign In / Providers → Kakao**에 REST API 키와 활성화된 카카오 로그인 Client Secret을 입력하고 **Allow users without an email**을 켭니다. Supabase의 신규 가입도 활성화합니다.
5. GitHub **Settings → Secrets and variables → Actions → Variables**에 `SUPABASE_URL`과 `SUPABASE_PUBLISHABLE_KEY`를 등록합니다. 두 값은 웹에 공개됩니다. 카카오 Client Secret은 Supabase에만 저장합니다.
6. **Actions → Deploy HighTeacher to GitHub Pages → Run workflow**를 실행합니다. 첫 로그인은 Supabase Auth에 계정을 만들고, 같은 카카오 계정의 다음 로그인은 기존 계정을 사용합니다.

교사 전용 자료를 추가할 경우 승인된 교사만 해당 데이터를 읽을 수 있도록 서버 또는 Supabase RLS에서 권한을 부여해야 합니다. 현재 로그인 화면은 교사 자격을 심사하지 않습니다.

## 설치와 로컬 확인

안드로이드 Chrome에서는 앱 설치, 아이폰 Safari에서는 공유 → 홈 화면에 추가를 선택합니다. 첫 방문 후 오프라인에서 앱의 기본 화면을 열 수 있으며 카카오 로그인에는 인터넷 연결이 필요합니다.

Node.js 24에서 `node scripts/build.mjs`를 실행하면 `dist/`에 배포 파일이 만들어집니다. `python3 -m http.server 3000 --directory dist`로 확인할 수 있습니다. 로그인까지 확인하려면 빌드에 공개 설정값을 전달하고 Supabase Redirect URLs에 로컬 주소를 추가하세요.
