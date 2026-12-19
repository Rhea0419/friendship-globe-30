# 三十年 · 我们的世界足迹

认识三十周年纪念相册。一座玫瑰金星光地球，按年份串起一起走过的城市，支持照片、视频、鼠标触控与本地手势交互。

## 本地运行

```bash
npm install
npm run dev
```

生产构建：

```bash
npm run build
npm run preview
```

示例照片与视频都在 `public/memories/`。替换同名文件，或在页面右侧「相册管理」里上传自己的照片和视频即可。示例城市与文案在 `src/data/memories.ts`。

手势交互需要摄像头，画面只在浏览器本地处理，不会上传。

## GitHub Pages

构建使用相对路径，可部署在子路径，例如 `https://rhea0419.github.io/friendship-globe-30/`。推送到 `main` 后，`.github/workflows/deploy-pages.yml` 会构建并发布 `dist/`。
