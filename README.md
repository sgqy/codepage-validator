# Codepage Validator

## 用途

检查文本中的字符能否用目标编码原样保存，并高亮无法保留的字符。例如，Shift JIS 可以保存日文，但不能保存大部分 emoji。

延续原版的判断方法：逐个 Unicode 字符编码，再解码，与原字符比较。扩展只标记问题，不修改文件。状态栏显示目标编码和不兼容字符数，点击可重新检查。

本版面向 [VS Code 1.146](https://code.visualstudio.com/updates/v1_146) 及以上版本，支持桌面版及远程扩展宿主。未提供浏览器扩展入口。

## 使用

安装扩展后，打开任意语言的文本文件即可检查。默认读取文档的实际保存编码，切换标签、编辑文本或更改编码时会刷新标记。

若要检查文本能否转换为其他编码，例如 UTF-8 文件能否转为 Shift JIS，在设置中关闭自动编码并指定目标：

```json
{
  "codepageValidator.UseDocumentEncoding": false,
  "codepageValidator.Charset": "sjis"
}
```

命令面板中的 `Validate Codepage` 可手动检查当前编辑器。关闭实时检查后，此命令仍可使用；再次编辑会清除旧标记。

## 设置

保留原有设置名，支持用户、工作区和文件夹级设置。修改后立即生效。

| 设置 | 默认值 | 作用 |
| --- | --- | --- |
| `codepageValidator.UseDocumentEncoding` | `true` | 使用 `TextDocument.encoding`，无编码时回退到 `Charset` |
| `codepageValidator.Charset` | `sjis` | 手动目标编码，接受 iconv-lite 支持的编码名称 |
| `codepageValidator.RealTime` | `true` | 自动检查；连续编辑时延迟 150 毫秒合并检查 |
| `codepageValidator.Style.Foreground` | `#f00f` | 不兼容字符的前景色 |
| `codepageValidator.Style.Background` | `#fff0` | 不兼容字符的背景色 |

无效的编码名称会显示状态栏警告，并清除旧标记。UTF-8 BOM 使用 UTF-8 字符集检查，不会把正文中的 U+FEFF 当作 BOM 丢弃。

## 上游限制与迁移

旧 README 引用的 [VS Code #824](https://github.com/microsoft/vscode/issues/824) 已关闭。[VS Code 1.100](https://code.visualstudio.com/updates/v1_100#_text-encodings) 正式提供文档编码 API，因此无需猜测 `files.encoding`，也无需访问未公开的属性。

本次迁移合入 `stg` 的自动编码设置及资源释放改进，并使用正式类型。检查按完整 Unicode 字符遍历，避免把 emoji 的代理对拆开；高亮位置仍使用 VS Code 所需的 UTF-16 偏移。各可见编辑器独立维护标记。

检查判断的是编码往返后字符是否完全一致。某些编码虽能写出字节，但解码后会变成其他字符，也会被标记。扩展不检测已有乱码、不推断原始文件编码，也不检查字体是否包含字形。大型文件仍需扫描全文。

## 开发与验证

使用 Node.js 24 或更新版本，以及 npm。依赖版本由 `package-lock.json` 固定。

```sh
npm ci
npm test
npm run test:integration
npm run package
```

单元测试覆盖 Shift JIS、Unicode 补充字符、BOM、换行偏移、不可逆映射及无效编码。集成测试下载 VS Code 1.146.0，在隔离的扩展宿主中检查实际文档编码、命令和设置切换。首次运行需要联网。

按 F5 可启动调试宿主。打包产物为 `codepage-validator-0.2.0.vsix`，可通过 VS Code 的 `Install from VSIX...` 安装。GitHub Actions 执行同样的检查并保存安装包。

打包工具的 `minimatch` 暂时覆盖为修复版本 `^11.0.1`，用于修复 GHSA-g3hv-75wg-m249；上游依赖修复后可移除此覆盖。
