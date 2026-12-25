# World Architect

소설 작가와 게임 기획자를 위한 Windows용 세계관 편집기입니다. 직접 그린 지도를 불러와 지역을 나누고, 인물이 어디에 있는지 표시한 뒤 사건과 퀘스트를 연결할 수 있습니다.

**[World Architect 0.12.0 다운로드](https://github.com/jeoung82288626-dev/World-Architect/releases/tag/v0.12.0)** · Windows x64

시작 메뉴에 등록하려면 MSI를, 설치 없이 실행하려면 EXE를 선택하세요. 두 파일 모두 Microsoft Edge WebView2 Runtime을 사용합니다. 이번 빌드에는 코드 서명이 없습니다. 기존 사용자는 업데이트 전에 **서재 전체 백업**을 권장합니다.

![예시 세계관 아르카디아에서 루멘 왕도의 인물과 장소를 살펴보는 화면](WorldArchitect/docs/arcadia-map.png)

## 지도에서 이야기 시작하기

1. **나의 세계관**에서 예시 작품 **아르카디아**를 열거나, 새 세계관을 만들고 지도 이미지를 고릅니다.
2. 다각형이나 브러시로 지역을 그립니다. 도시 평면도처럼 별도 이미지가 있는 지역은 그 이미지를 펼쳐 볼 수 있습니다.
3. 오른쪽 목록의 인물을 지도로 끌어 놓습니다. 지도 위의 핀을 선택하면 배경 이야기, 작가 메모와 직접 만든 항목을 편집할 수 있습니다.
4. **연결 추가**로 인물의 사건과 퀘스트를 이어 놓습니다. **세계관 설정**에서 자주 쓰는 카테고리를 상단에 고정할 수 있습니다.

집필 중에는 `Ctrl+K`로 전체 기록을 검색하고, `F9`로 참고 자료를 열거나 `F8`로 집중 집필을 시작할 수 있습니다. [사용 안내](WorldArchitect/packaging/처음%20읽기.txt)에 단축키와 복구 방법을 정리했습니다.

## AI와 함께 집필하기

0.12.0에서는 **세계관 관리 → AI 그림 보관함 · 작품 화풍**에서 그림체와 색감을 정하고 Codex가 생성한 그림을 앱에서 직접 검토할 수 있습니다. “카이의 초상화 두 장을 그려서 World Architect에 시안으로 보내 줘”라고 요청해 보세요. 마음에 드는 시안을 반영하면 교체 전 그림도 보관함에 남습니다. 그림을 포함한 백업은 0.12.0 이상에서 복원하세요.

이전 버전의 Codex 도구를 등록했다면 **AI 연결 및 수정안 → 처음 연결할 때**에서 새 실행 파일 경로를 확인하고 [등록 안내](WorldArchitect/docs/AI-연결.md)에 따라 갱신하세요.

![AI 그림 시안을 승인하기 전 검토하는 화면](WorldArchitect/docs/ai-images.png)

Windows용 앱에서 작품을 열고 **세계관 관리 → AI 연결 및 수정안 → 이 세계관 연결**을 선택합니다. 로컬 MCP 도구를 등록한 AI에 “루멘 왕도에 있는 인물을 찾아 새벽궁에서 시작하는 퀘스트를 제안해 줘”라고 요청해 보세요.

예시 작품 **아르카디아**에서 다음과 같이 요청해 보세요.

- “카이 에른스트의 이름을 바꾸면 어느 기록을 다시 읽어야 할까? 본문에서 ‘카이’로만 불리는 장면도 찾아 줘.”
- “열세 번째 종에서 갈 수 있는 결말과 각 선택지의 조건을 정리해 줘.”
- “카이의 소개에서 ‘왕궁의 남문’만 ‘새벽궁의 서문’으로 바꾸는 수정안을 보내 줘.”

![카이와 첫 장면의 원문, 바뀌는 구절을 나란히 비교하는 검토 화면](WorldArchitect/docs/ai-passages.png)

상단 **AI** 버튼에서 원문과 제안을 비교하고 선택한 기록만 반영합니다. 앱은 반영 직전의 복구 지점을 만듭니다. 연결 범위와 설정 방법은 [AI 연결 안내](WorldArchitect/docs/AI-연결.md)를 확인하세요.

AI 연결은 기본으로 꺼져 있습니다. 연결한 동안 현재 작품에서 조회한 본문은 사용하는 AI 서비스로 전달될 수 있습니다. 작가 메모, 사용자 지정 항목, 원본 이미지와 다른 작품은 도구에서 제외됩니다.

## 소스에서 실행하기

Windows x64에서 .NET 10 SDK와 Microsoft Edge WebView2 Runtime을 준비합니다. 저장소 최상위 폴더에서 PowerShell을 열어 실행합니다.

```powershell
cd .\WorldArchitect
dotnet restore .\WorldArchitect.csproj --runtime win-x64
dotnet run --project .\WorldArchitect.csproj
```

**작품은 현재 Windows 계정에 저장됩니다.** 소스에서 실행한 앱도 설치된 앱과 같은 서재를 사용합니다. 기존 작품이 있다면 먼저 편집 내용을 저장하고 **서재 전체 백업**으로 사본을 만들어 두세요. 작품 백업 파일에는 이미지와 작가 메모가 포함되므로 공유에 주의하세요.

## 개발과 검증

`WorldArchitect` 폴더에서 Node.js 24로 단위 테스트를 실행할 수 있습니다. 지도 화면 테스트에는 Chrome과 Playwright가 추가로 필요합니다.

```powershell
node --test .\tests\*.test.mjs
npm install --no-save --package-lock=false playwright
node .\qa\desktop.cjs firstMap
```

- [빌드와 검증](WorldArchitect/docs/빌드와검증.md)에서 전체 테스트, 단독 실행 파일과 설치 패키지 제작 과정을 확인할 수 있습니다.
- [외부 구성 요소 고지](WorldArchitect/Web/assets/)에 .NET, WebView2, Pretendard, Lucide의 라이선스와 고지문이 들어 있습니다.
