## 1. 架构设计

```mermaid
graph TB
    subgraph "前端"
        A["原生 HTML/CSS/JS"]
        A --> B["fetch API 调用"]
    end
    subgraph "后端 Python 标准库"
        B --> C["http.server HTTP服务"]
        C --> D["路由分发"]
        D --> E["剧本库 API"]
        D --> F["预约 API"]
        D --> G["排班 API"]
        D --> H["统计 API"]
    end
    subgraph "数据层"
        E --> I[("SQLite 数据库")]
        F --> I
        G --> I
        H --> I
    end
```

## 2. 技术说明

- 前端：原生 HTML + CSS + JavaScript（无框架，无构建工具）
- 后端：Python 标准库 http.server + sqlite3 + json
- 数据库：SQLite（单文件 data.db）
- 启动方式：`python server.py`，监听 localhost:6700
- 不安装任何第三方包

## 3. 路由定义

| 路由 | 用途 |
|------|------|
| / | 主页面（单页应用，前端路由切换） |
| /static/* | 静态资源（CSS、JS） |

## 4. API 定义

### 剧本库 API

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | /api/scripts | 获取剧本列表（支持?type=&difficulty=&keyword=筛选） | - | [{id, name, type, min_players, max_players, duration_hours, difficulty}] |
| POST | /api/scripts | 新增剧本 | {name, type, min_players, max_players, duration_hours, difficulty} | {id, ...} |
| PUT | /api/scripts/{id} | 编辑剧本 | {name, type, min_players, max_players, duration_hours, difficulty} | {id, ...} |
| DELETE | /api/scripts/{id} | 删除剧本 | - | {ok: true} |

### 预约 API

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | /api/reservations | 获取预约列表（支持?date=&script_id=筛选） | - | [{id, customer_name, phone, script_id, script_name, datetime, player_count, is_private}] |
| POST | /api/reservations | 新增预约 | {customer_name, phone, script_id, datetime, player_count, is_private} | {id, ...} |
| PUT | /api/reservations/{id} | 编辑预约 | {customer_name, phone, script_id, datetime, player_count, is_private} | {id, ...} |
| DELETE | /api/reservations/{id} | 取消预约 | - | {ok: true} |

### 排班 API

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | /api/schedules | 获取排班列表（支持?date=筛选） | - | [{id, reservation_id, host_name, script_name, datetime}] |
| POST | /api/schedules | 新增排班 | {reservation_id, host_name} | {id, ...} |
| PUT | /api/schedules/{id} | 编辑排班 | {reservation_id, host_name} | {id, ...} |
| DELETE | /api/schedules/{id} | 删除排班 | - | {ok: true} |

### 统计 API

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | /api/stats/script-ranking | 剧本预约次数排行 | - | [{script_id, script_name, reservation_count}] |
| GET | /api/stats/type-distribution | 类型分布 | - | [{type, count}] |
| GET | /api/stats/private-rate | 包场率统计 | - | [{script_id, script_name, total, private_count, private_rate}] |

### 今日看板 API

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | /api/today | 今日预约看板 | - | [{id, customer_name, script_name, datetime, player_count, is_private, host_name, status}] |

## 5. 服务架构图

```mermaid
graph LR
    A["浏览器"] -->|"HTTP Request"| B["server.py<br/>http.server"]
    B -->|"静态文件"| C["index.html + JS/CSS"]
    B -->|"/api/*"| D["路由处理器"]
    D --> E["剧本处理器"]
    D --> F["预约处理器"]
    D --> G["排班处理器"]
    D --> H["统计处理器"]
    E --> I["SQLite"]
    F --> I
    G --> I
    H --> I
```

## 6. 数据模型

### 6.1 数据模型定义

```mermaid
erDiagram
    "scripts" {
        int id PK
        text name
        text type
        int min_players
        int max_players
        real duration_hours
        text difficulty
    }
    "reservations" {
        int id PK
        text customer_name
        text phone
        int script_id FK
        text datetime
        int player_count
        int is_private
    }
    "schedules" {
        int id PK
        int reservation_id FK
        text host_name
    }
    "scripts" ||--o{ "reservations" : "has"
    "reservations" ||--o| "schedules" : "has"
```

### 6.2 数据定义语言

```sql
CREATE TABLE IF NOT EXISTS scripts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('情感', '悬疑', '欢乐', '恐怖', '历史')),
    min_players INTEGER NOT NULL,
    max_players INTEGER NOT NULL,
    duration_hours REAL NOT NULL,
    difficulty TEXT NOT NULL CHECK(difficulty IN ('简单', '普通', '困难')),
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    script_id INTEGER NOT NULL,
    datetime TEXT NOT NULL,
    player_count INTEGER NOT NULL,
    is_private INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (script_id) REFERENCES scripts(id)
);

CREATE TABLE IF NOT EXISTS schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reservation_id INTEGER NOT NULL,
    host_name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (reservation_id) REFERENCES reservations(id)
);

-- 初始示例剧本数据
INSERT INTO scripts (name, type, min_players, max_players, duration_hours, difficulty) VALUES
('年轮', '情感', 4, 6, 4.0, '困难'),
('剧本杀之迷雾庄园', '悬疑', 5, 7, 3.5, '普通'),
('欢乐大作战', '欢乐', 6, 8, 3.0, '简单'),
('午夜凶铃', '恐怖', 4, 6, 4.0, '困难'),
('长安十二时辰', '历史', 5, 8, 5.0, '困难'),
('拆弹专家', '悬疑', 4, 6, 3.5, '普通'),
('甜蜜暴击', '欢乐', 4, 6, 3.0, '简单'),
('渡头客栈', '恐怖', 4, 5, 3.5, '普通');
```
