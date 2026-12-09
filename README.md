# 纸径 · Papertrail Quest

一本会翻开的立体书：提灯的旅人、会弹起的纸片立牌、从纸页里渗出来的墨怪。
纯前端 Three.js 单页游戏，**没有构建步骤、没有外部资源**——所有贴图（纸纤维、笔触云纹、角色剪影、地面插画）和音效都在运行时程序化生成。

![游戏截图](docs/screenshot.png)

## 跑起来

```bash
node serve.mjs 5173      # 然后打开 http://127.0.0.1:5173/
```

任意静态服务器都行（ES module + importmap，不能用 `file://` 直接打开）。

## 操作

| 按键 | 作用 |
| --- | --- |
| `W A S D` / 方向键 | 走（相对镜头方向） |
| `Shift` | 跑 |
| `C` | 慢走 |
| 鼠标左键 / `J` | 挥杖（连挥三下，第三下是回旋斩） |
| `空格` | 翻滚（有无敌帧） |
| 鼠标右键 / `Q` | 扔纸飞机 |
| `E` | 挂灯笼（回一颗心）/ 与纸上小人交谈 |
| `Tab` | 地图 |
| `N` | 昼夜切换 |
| `V` | 视角 |
| `M` | 音乐开关 |
| `Esc` / `P` | 暂停 |

触屏：左半屏拖动摇杆移动，其它手指点击挥杖。

## 玩法

翻开纸页后，墨怪分三波从四周的纸边爬进空地，第三波有重甲「墨团」；清完三波，**墨王**从你身旁的纸面站起来。它血量掉到一半会进入暴怒，出手更快。
沿空地边上的六根灯柱挂满灯笼可以回血、加分。倒下或被墨王打死都会结算，`R` 重开。

## 代码结构

```
index.html          页面骨架、纸质 HUD 样式（纸标签 + 图钉 + 手绘阴影）
js/main.js          启动、主循环、波次导演、昼夜光照、结算
js/world.js         翻开的纸页：地面插画、弹起的纸片景物、灯柱、碰撞
js/player.js        纸偶旅人：移动/翻滚/三连击/纸飞机/受击
js/monsters.js      墨怪 AI（墨团/飞蛾/重甲/墨王）与命中判定
js/art.js           程序化剪影贴图（角色、怪物、树、房子……）
js/paper.js         纸质材质 shader、纸纤维贴图、后处理
js/mesh.js          立牌/翅膀/贴地阴影等纸片网格
js/fx.js            纸屑、墨点、斩击、飘字
js/audio.js         WebAudio 合成音效与音乐
js/hud.js           纸标签 HUD、地图、卡片
js/camera.js        跟随镜头、拾取射线
js/input.js         键鼠/触摸输入
js/util.js          数学与缓动
vendor/             three.js（本地化，MIT）
tools/              serve + 自检脚本（见下）
```

## 自检

没有测试框架，靠两个脚本：`tools/check.mjs` 做模块与 DOM id 的静态校验，`tools/qa.mjs` 用无头 Chrome 真按键跑流程。

```bash
node tools/check.mjs        # 静态校验：模块可解析、import/export 对得上、HUD 引用的 id 都存在
node tools/qa.mjs all       # 真流程：挥杖能打死怪 → 1/2/3 波 → 墨王 → 胜利卡 → R 重开；以及死亡走失败卡
```

`qa.mjs` 需要 `puppeteer-core` 与本机 Chrome；它会在随机端口起一个临时静态服务，跑完自动关闭。

## 说明

- 只用了 three.js 一个运行时依赖（`vendor/three.module.min.js`，MIT）。
- 所有美术资源都是代码生成的，所以仓库里没有图片素材（`docs/screenshot.png` 除外）。
- 世界是一张固定的纸页（直径约 44 单位），不是无限地图；无限地图的版本另作。