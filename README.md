# Merge Illust

X 게시물 링크만 입력하면 게시물에 첨부된 이미지를 가져와 하나의 일러스트로 조립하는 웹 서비스.

## Stack

- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express
- Image processing: Canvas (브라우저)

## Development

```bash
npm install
npm run dev
```

Vite 프론트엔드는 `5173`, API 서버는 `3001` 포트에서 실행한다.

## Current implementation

- X 공개 게시물 URL에서 게시물 ID 추출
- FxTwitter API(제3자 서비스)를 통한 게시물 이미지 조회
- 원본 이미지 프록시 및 브라우저에서 PNG 조립
- 배치 선택 (자동, 가로, 세로, 2열 격자)
- 동일한 높이 또는 너비로 분할된 이미지의 기본 조립
- 결과 미리보기 및 PNG 다운로드

## Limitations

현재 초기 버전은 이미지 조각의 실제 위치를 추론하는 퍼즐형 정렬까지 구현하지 않았다. 동일한 높이/너비를 가진 분할 이미지에 대해 기본 정렬을 수행하며, 불규칙한 분할이나 격자형 조각은 다음 단계에서 경계 특징 분석과 조각 배치 알고리즘을 추가해야 한다. FxTwitter가 중단되거나 X가 접근을 제한하는 경우에는 이미지를 가져오지 못할 수 있다.
