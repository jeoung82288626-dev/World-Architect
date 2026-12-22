# World Architect

소설 작가와 게임 기획자를 위한 Windows용 세계관 편집기입니다. 직접 그린 지도를 불러와 지역을 나누고, 인물이 어디에 있는지 표시한 뒤 사건과 퀘스트를 연결할 수 있습니다.

![예시 세계관 아르카디아에서 루멘 왕도의 인물과 장소를 살펴보는 화면](WorldArchitect/docs/arcadia-map.png)

## 지도에서 이야기 시작하기

1. **나의 세계관**에서 예시 작품 **아르카디아**를 열거나, 새 세계관을 만들고 지도 이미지를 고릅니다.
2. 다각형이나 브러시로 지역을 그립니다. 도시 평면도처럼 별도 이미지가 있는 지역은 그 이미지를 펼쳐 볼 수 있습니다.
3. 오른쪽 목록의 인물을 지도로 끌어 놓습니다. 지도 위의 핀을 선택하면 배경 이야기, 작가 메모와 직접 만든 항목을 편집할 수 있습니다.
4. **연결 추가**로 인물의 사건과 퀘스트를 이어 놓습니다. **세계관 설정**에서 자주 쓰는 카테고리를 상단에 고정할 수 있습니다.

집필 중에는 `Ctrl+K`로 전체 기록을 검색하고, `F9`로 참고 자료를 열거나 `F8`로 집중 집필을 시작할 수 있습니다. [사용 안내](WorldArchitect/packaging/처음%20읽기.txt)에 단축키와 복구 방법을 정리했습니다.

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
