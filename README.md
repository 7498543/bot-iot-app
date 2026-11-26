# BotCar 控制台（bot-iot-app）

ESP32-S3 智能小车的手机控制台：**Expo Go 直接运行**，中文深色界面，WebSocket 实时遥测 + MJPEG 视频 + 虚拟摇杆。协议以仓库根目录的 [`PROTOCOL.md`](PROTOCOL.md) 为唯一权威。

- 技术栈：Expo SDK 58 / expo-router / React 19.3 / React Native 0.88（TypeScript 严格模式）
- 额外依赖仅四个，全部是 Expo Go 内置模块：`react-native-webview`、`@react-native-async-storage/async-storage`、`expo-haptics`、`@expo/vector-icons`
- 不包含 `android/`、`ios/` 目录（CNG 生成），也不需要自定义原生构建
- **本版本不支持 BLE**，只走 Wi-Fi

---

## 快速开始

要求：

- 电脑装有 Node.js（推荐 22 LTS；Node 25 会出现 metro 的 `EBADENGINE` 警告，但能正常打包）
- 手机安装 **Expo Go**（Android 真机是本项目的目标设备）
- 手机与电脑在同一个局域网（首次安装依赖时需要）

```bash
cd bot-iot-app
npm install
npx expo start
```

终端出现二维码后，用 Expo Go 扫码（Android）打开。启动的是 Metro 开发服务器，修改代码会自动热更新。

> 如果手机和电脑不在同一网段，用 `npx expo start --tunnel`（需要 ngrok，速度较慢）。

---

## 连接小车

1. 给小车上电，等待它开热点：SSID 形如 **`BotCar-S3-XXXX`**（XXXX 是 MAC 末四位）。
2. 手机「设置 → WLAN」连接该热点，密码 **`botcar123`**。
3. 系统提示「此 WLAN 无法访问互联网」时选 **保持连接** —— 小车热点本来就不联网。
4. 回到 App，连接页地址保持默认 **`192.168.4.1`**，点「连接小车」。
5. 收到小车的 `hello` 报文后进入控制台；连接页会显示固件、热点、MAC、摄像头/模拟传感器状态。

其他连法：

- **同一路由器**：手机和小车连同一个路由器，在连接页填小车在局域网里的 IP（状态页 `/` 或串口日志会打印）。
- **最近设备**：成功连接过的车会按 MAC 记住（最多 5 台），下次在连接页点一下就能直连。

---

## 页面说明

### 连接页 `/`

- 连接状态：未连接 / 连接中 / 已连接 / 重连中（含重连次数与退避说明）
- 地址输入（默认 `192.168.4.1`）、连接 / 取消 / 断开按钮、立即重试
- 最近设备列表（名称、IP、固件、最后连接时间）
- 「怎么连小车」四步教程与「无互联网」提示
- 设置入口

连接成功后自动跳到控制台；从控制台返回不会反复跳转。

### 控制台 `/console`

- **顶部状态条**：连接、模式、电池电压、摄像头帧率、上行 RTT（ping/pong）、WiFi 信号格数
- **视频面板**：`http://<ip>/stream` 的 MJPEG，通过 WebView 内嵌 `<img>` 渲染（Android WebView 直接打开 multipart 流不可靠）
  - `cam.ok = false` 时显示占位 + 重试
  - Web 平台直接显示占位（`react-native-webview` 在 web 不可靠）
- **运动模式**：手动 / 循迹 / 避障（发送 `mode`）
  - 手动：摇杆直驱 × 速度，松手发 `stop`
  - 循迹：三路循迹，500 ms 全未压黑线停车
  - 避障：< 25 cm 停车 / < 50 cm 减速（固件实现）
  - 非手动模式下摇杆自动禁用，避免误操作
- **虚拟摇杆**：`PanResponder + Animated`，12% 死区 + 径向归一化，输出 `l/r ∈ [-1,1]`；按下有触感反馈；松手回中并发 `stop`
  - `drive` 报文在 hook 内做 **20 Hz 节流**，按住时每 100 ms 补发一次保活（固件 800 ms 收不到 drive/stop 会停车）
- **速度滑杆**：0–100% → 协议 `speed`（0–1），自绘 PanResponder，无额外依赖
- **急停大按钮**：立即发 `stop` 并清零摇杆状态
- **遥测区**：距离（cm，`65535` 无回波显示 `—`）、三路循迹指示灯（左/中/右，亮 = 压黑线）、电压、运行时长、HEAP / PSRAM / 客户端数 / RSSI
  - 协议没有电池串数，电量百分比按 **1S（3.2–4.2 V）估算**，电压是权威值
- **数据中断**：连接后 5 s 没收到 `state` 会显示警示并把摇杆降级禁用，但 **WebSocket 保持**，恢复后自动继续
- **断线重连**：1 s → 2 s → 4 s → 5 s 指数退避，重连成功后自动补发 `hello` / `mode` / `speed` 恢复订阅；重连期间有提示
- **原始 JSON**：在设置里打开后，控制台底部显示最近一条报文

### 设置 `/settings`

- 修改并保存默认地址（校验格式，只影响下次连接页的初始值）
- 是否显示原始 JSON（调试）
- 查看 / 清除最近设备（两段式确认，避免误触）
- 关于：版本、Expo SDK、通信方式、Expo Go 限制说明

---

## 协议实现要点（与 PROTOCOL.md 对应）

| 项目 | 实现 |
| --- | --- |
| 连接 | `ws://<ip>/ws`，收到 `hello` 才算连接成功（6 s 收不到 hello 视为失败并重连） |
| 心跳 | 每 5 s 发 `{"type":"ping","t":Date.now()}`，收 `pong` 计算上行 RTT |
| 驾驶 | `drive {l,r}` 最高 20 Hz；松手发 `stop`；固件 800 ms 失联保护 |
| 遥测 | `state` 固定 10 Hz；解析 `mode,l,r,speed,sim,dist_mm,line[3],batt_mv,rssi,uptime_ms,cam{ok,w,h,fps},heap,psram,ap_clients` |
| 模式 | `mode {mode:"manual"|"track"|"avoid"}`，连接后自动同步本地期望模式 |
| 速度 | `speed {value:0..1}`，UI 用 0–100% |
| 错误 | `error {code,msg}` 用 toast / 内联提示展示（`bad_json` / `bad_cmd` / `cam_busy` / `not_allowed`） |
| 失败判定 | 5 s 无 `state` → 数据中断（UI 降级、不禁用 WS） |
| BLE | 本版本不实现，代码中没有蓝牙依赖 |

所有网络逻辑集中在 `src/lib/use-botcar.tsx`（React Context + Provider），页面只消费状态与动作；协议类型与常量在 `src/lib/protocol.ts`。

---

## 常见问题（FAQ）

**一直停在「连接中…」或红屏 Network request failed**

- 确认手机连的是 `BotCar-S3-XXXX` 热点（或与小车同一路由器），地址是 `192.168.4.1`（同一路由下用小车实际 IP）
- 检查地址栏没有多余的空格、`http://` 前缀（App 会自动规整，但写错 IP 仍然连不上）
- 有些 Android 系统在连上无互联网的 WiFi 后会「自动切回移动数据」，请在 WLAN 高级设置里关闭「自动切换到移动数据」

**提示「数据中断」但 WS 还在线**

- 5 s 内没收到 `state`。可能是信号弱、小车在重启、或串口被大量日志占用
- 摇杆会被临时禁用，恢复遥测后自动可用；也可点提示里的「重连」

**视频面板显示「摄像头未就绪」**

- `hello.camera` / `state.cam.ok = false`：摄像头排线、供电或初始化失败
- 若摄像头正常但一直黑屏，确认 `/frame.jpg` 能打开；WebView 拉 MJPEG 依赖 `/stream`
- **Web 端不显示视频** 是预期行为（`react-native-webview` 在 web 不可靠），请在 Expo Go 里看

**Expo Go 的限制**

- 只能使用 Expo Go 内置的原生模块。本项目的四个额外依赖都已内置，可直接扫码运行
- 如果以后新增需要原生代码的库，必须做 development build（`npx expo run:android` 或 EAS Build），Expo Go 跑不了
- 没有 `android/` / `ios/` 目录，原生配置（名称、图标、启动屏、`usesCleartextTraffic`）都在 `app.json` 里，由 CNG 生成

**为什么没有蓝牙？**

协议和本版需求都明确只做 Wi-Fi / WebSocket；BLE 留到后续版本，代码中没有引入任何蓝牙库。

---

## 项目结构

```
src/
  app/
    _layout.tsx      # 深色主题 + BotCarProvider + Stack
    index.tsx        # 连接页
    console.tsx      # 控制台
    settings.tsx     # 设置
  components/
    joystick.tsx     # PanResponder + Animated 虚拟摇杆
    speed-slider.tsx # 自绘速度滑杆
    video-view.tsx   # 原生：WebView 渲染 MJPEG
    video-view.web.tsx # web 平台变体：只显示占位
    video-placeholder.tsx
    ui.tsx           # Card / SectionHeader / StatTile / Badge / Toast / GhostButton
  lib/
    protocol.ts      # 协议常量、类型、解析与格式化
    use-botcar.tsx   # 全部网络逻辑（WS、心跳、重连、节流、状态）
    storage.ts       # AsyncStorage：地址 / 最近设备 / 调试开关
    haptics.ts       # 触感封装（web 安全）
  constants/theme.ts # 颜色、圆角、间距、等宽字体
```

## 开发命令

```bash
npx tsc --noEmit              # 类型检查（必须 0 错误）
npx expo lint                 # ESLint（eslint-config-expo）
npx expo export --platform web  # 验证 web 打包
npx expo-doctor               # 检查依赖 / 配置
npx expo install --fix        # 修复与 SDK 不匹配的依赖
```

样式约定：背景 `#070D18`、卡片 `#111A2B`、主色 `#22D3EE`、警示 `#F59E0B`、危险 `#EF4444`、正文 `#E5E7EB`、次要 `#94A3B8`，圆角 20，卡片间距 12；数字统一 `fontVariant: ['tabular-nums']`。
