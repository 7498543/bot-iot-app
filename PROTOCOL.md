# BotCar 通信协议 v1

小车（ESP32-S3）与手机 App 之间只通过本协议通信。**App 与固件都以本文件为准**，任何字段变更同时改两端。

- 传输层：普通 HTTP + WebSocket，**无 TLS**；控制/遥测在 **80**，MJPEG 视频在 **81**（长连接推流单独端口，避免占满 `esp_http_server` 的任务）
- AP 直连地址：`http://192.168.4.1`（小车热点 `BotCar-S3-XXXX`，密码 `botcar123`）
- 局域网地址：路由器分配的 IP（显示在小车 OLED 屏上，或访问 AP 后看状态页）
- 所有消息为 **UTF-8 JSON 文本**，一条 WebSocket message 就是一个 JSON 对象
- 数值约定：`l`/`r`/`speed` 为浮点；`dist_mm`、`batt_mv`、`rssi`、`uptime_ms` 为整数

---

## 1. WebSocket：`ws://<car-ip>/ws`

### 1.1 连接后小车先发 `hello`

```json
{"type":"hello","fw":"1.0.0","chip":"esp32s3","mac":"9C:13:9E:92:69:68",
 "ap_ssid":"BotCar-S3-6969","ip":"192.168.4.1","camera":false,"sim":true,
 "mode":"manual"}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `fw` | string | 固件版本 |
| `chip` | string | 芯片型号（`esp32s3`） |
| `mac` | string | 站点 MAC，App 用它做“最近设备”去重 |
| `ap_ssid` | string | 当前热点名 |
| `ip` | string | 小车当前 IP（AP 直连时为 `192.168.4.1`） |
| `camera` | bool | 摄像头是否初始化成功 |
| `sim` | bool | 传感器是否为模拟数据 |
| `mode` | string | 当前模式，App 可用它恢复 UI 状态 |

### 1.2 App → 小车

| 消息 | 示例 | 说明 |
|---|---|---|
| hello | `{"type":"hello","client":"botcar-app","ver":1}` | 可选，连接后发一次 |
| drive | `{"type":"drive","l":0.6,"r":-0.4}` | 左右轮占空比，`-1..1`，正数前进。**最高 20 Hz** |
| stop | `{"type":"stop"}` | 立即停车（手动模式） |
| mode | `{"type":"mode","mode":"avoid"}` | `manual` / `track` / `avoid` |
| speed | `{"type":"speed","value":0.6}` | 全局速度系数 `0..1`，手动与自动模式都乘这个系数；固件同时接受 `speed` 键 |
| ping | `{"type":"ping","t":1690000000000}` | App 每 5 s 一次，用于测 RTT |

手动模式采用**失联保护**：超过 **800 ms** 没收到 `drive`/`stop`，固件自动停车。

### 1.3 小车 → App

`state` 遥测，固定 **10 Hz**：

```json
{"type":"state","mode":"manual","l":0.60,"r":-0.40,"speed":0.6,"sim":true,
 "dist_mm":320,"line":[0,1,0],"batt_mv":4980,"rssi":-52,"uptime_ms":123456,
 "cam":{"ok":true,"w":640,"h":480,"fps":11.2},
 "heap":123456,"psram":6123456,"ap_clients":1,"ws_clients":1}
```

`/status` 返回同样的对象（`"type":"state"`）。

| 字段 | 类型 | 说明 |
|---|---|---|
| `mode` | string | 当前模式 |
| `l` / `r` | float | 当前实际左右轮输出 |
| `speed` | float | 当前速度系数 |
| `sim` | bool | 传感器是否为模拟 |
| `dist_mm` | int | 超声波距离，`65535` 表示无回波 |
| `line` | int[3] | 循迹左/中/右，`1`=压黑线 |
| `batt_mv` | int | 电池电压（mV），`65535` 表示未接电池/读数无效 |
| `rssi` | int | STA RSSI，未连接时 0 |
| `uptime_ms` | int | 运行时长 |
| `cam` | object | 摄像头状态；`ok:false` 时 App 隐藏视频 |
| `heap` / `psram` | int | 剩余内存（调试用） |
| `ap_clients` | int | 连在热点上的客户端数 |
| `ws_clients` | int | 当前 WebSocket 客户端数 |

其他消息：

```json
{"type":"pong","t":1690000000000,"uptime_ms":123456}
{"type":"error","code":"unknown type"}
{"type":"error","code":"invalid json"}
```

错误码：`invalid json`（JSON 解析失败）、`unknown type`（未知消息类型）。固件不发 `ack`；`l`/`r` 越界会被钳到 `-1..1`，不会报错。

### 1.4 模式语义

- `manual`：用 `drive` 的 `l/r` 直接驱动，乘 `speed` 系数；800 ms 没收到 `drive`/`stop` 自动归零
- `avoid`：距离 `< 300 mm` 进入原地右转（`l=+0.55×speed`，`r=-0.55×speed`）；`> 450 mm` 退出转向（滞环，避免抖动）。直行时 `< 600 mm` 用 `0.40×speed`，否则 `0.60×speed`；若 App 最近一次 `drive` 两个方向都为负，则后退。无回波（`65535`）按空旷处理
- `track`：中置压线直行 `0.45×speed`；左压线 `l=-0.25×speed, r=+0.45×speed`；右压线 `l=+0.45×speed, r=-0.25×speed`；三路全丢线立即停车
- `sim:true` 时固件生成模拟距离与循迹值（距离周期摆动、循迹 12 s 循环），逻辑与真实传感器完全一致

---

## 2. HTTP 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/` | 简单状态页（浏览器可看 IP、模式、电量、摄像头），并带 Wi-Fi 配置表单 |
| GET | `/status` | 返回一条 `state` JSON（字段与 WebSocket 相同） |
| GET | `/frame.jpg` | 单帧 JPEG 快照，摄像头不可用时 `503 {"ok":false,"error":"camera not ready"}` |
| GET | `/stream` | 返回 `307` 跳到 `http://<ip>:81/stream`；视频在 81 端口用 `multipart/x-mixed-replace; boundary=frame` 推流，无空闲摄像头时 `503`，已有客户端时 `409` |
| GET | `/api/info` | `{"fw","chip","mac","ap_ssid","ap_ip","sta_ip","sta_connected","camera","sim","ws_clients","stream_url"}` |
| POST | `/api/mode` | `{"mode":"avoid"}`，返回 `{"ok":true,"mode":"avoid"}`；非法模式返回 `400` |
| POST | `/api/wifi` | `{"ssid":"...","password":"..."}`，保存到 NVS 并在 1.5 s 后重启尝试 STA 连接；返回 `{"ok":true,"restart":true}` |

JSON 响应统一带 `Access-Control-Allow-Origin: *`，方便浏览器调试。

---

## 3. App 连接流程

1. 手机连小车热点 `BotCar-S3-XXXX`（密码 `botcar123`），或手机与小车在同一路由器下
2. App 输入/选择地址，默认 `192.168.4.1`
3. 建立 WebSocket，收到 `hello` 后进入控制台
4. 断线自动重连（1 s 起，指数退避到 5 s）
5. 连接后 5 s 内没收到 `state` 视为异常，提示用户检查网络
