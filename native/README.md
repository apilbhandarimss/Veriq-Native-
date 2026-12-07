# Veriq Native (C++17) & Desktop (Electron)

## 1. Native C++17 Offline Binary (Zero Node.js, Zero Internet)
Compile directly with `g++` or `cmake`:
```bash
g++ -std=c++17 -O2 native/veriq_native.cpp -o native/veriq_native
```
Run a fast offline static review in your terminal:
```bash
./native/veriq_native ./demo_repo
./native/veriq_native ./demo_repo --json
./native/veriq_native ./demo_repo --markdown > report.md
```
Or start the standalone C++ offline web UI server:
```bash
./native/veriq_native ./demo_repo --serve 3000
```

## 2. Electron Desktop App (Discord / VS Code style)
Run the full Monaco + AI + Offline IDE in its own native desktop window:
```bash
npm run build
cd electron && npm install && npm start
```
To package a native installer (`.AppImage`/`.deb` on Linux, `.exe` on Windows, `.dmg` on macOS):
```bash
npm run desktop:build
```
