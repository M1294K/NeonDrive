# Neon Drive

장애물을 피해 끝없이 달리는 브라우저 자동차 게임입니다.

- 다른 차량과 충돌하면 게임 종료
- 도로에 등장하는 연료통을 획득하면 `250점` 보너스
- `2000점`부터 1000점 단위로 속도가 `0.2배`씩 증가하며, `6000점` 이후에는
  최대 `2배속`으로 유지

## 실행

별도 설치나 빌드가 필요 없습니다. `index.html`을 열거나 정적 파일 서버로 실행하세요.

```powershell
node server.mjs
```

그런 다음 `http://localhost:4173`으로 접속합니다.

## 조작

- 키보드: `←` `→` 또는 `A` `D`
- 모바일: 화면 왼쪽/오른쪽 터치
- 재시작: 게임 종료 화면의 버튼 또는 `Space`

## 테스트

```powershell
node tests/game.test.mjs
```

## 배포

1. GitHub에서 영어 이름의 새 저장소를 만듭니다. 예: `neon-drive`
2. 로컬 저장소를 GitHub 저장소에 연결하고 `main` 브랜치를 푸시합니다.

```powershell
git add .
git commit -m "Build Neon Drive"
git branch -M main
git remote add origin https://github.com/USERNAME/neon-drive.git
git push -u origin main
```

3. GitHub 저장소에서 **Settings → Pages**로 이동합니다.
4. **Build and deployment → Source**를 **GitHub Actions**로 설정합니다.
5. **Actions** 탭의 `Deploy to GitHub Pages` 작업이 완료되면 다음 주소로 접속합니다.

```text
https://USERNAME.github.io/neon-drive/
```

이후에는 `main` 브랜치에 푸시할 때마다 테스트 후 자동으로 다시 배포됩니다.
