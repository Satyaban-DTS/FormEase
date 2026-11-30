# FormEase Resources

Place the following files here before packaging:

- `icons/icon.png` — 512×512 app icon (PNG)
- `icons/icon.ico` — Windows multi-size ICO
- `icons/icon.icns` — macOS ICNS

For development, the icon path in `src/main/index.ts` gracefully falls back if the file doesn't exist.
