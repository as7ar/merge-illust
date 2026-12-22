# Merge Illust

Paste an X post link and merge its split images into one illustration.

## Stack

- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express
- Image processing: browser Canvas

## Development

```bash
npm install
npm run dev
```

The frontend runs on port `5173` and the API server on port `3001`.

## Features

- Reads post images through the FxTwitter API (third-party service)
- Layouts: Auto, Row, Column, Grid (2 columns)
- PNG preview and download

## Limitations

Pieces are placed in post order. Irregular splits are not reconstructed. Loading can fail if FxTwitter is down or X restricts the post.
