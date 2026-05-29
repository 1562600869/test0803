import http.server
import json
import os
import re
import sqlite3
import urllib.parse
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data.db")
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")

VALID_TYPES = ("情感", "悬疑", "欢乐", "恐怖", "历史")
VALID_DIFFICULTIES = ("简单", "普通", "困难")


class ValidationError(Exception):
    pass

SCHEMA_SQL = """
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
    reservation_id INTEGER NOT NULL UNIQUE,
    host_name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (reservation_id) REFERENCES reservations(id)
);
"""

SEED_SQL = """
INSERT OR IGNORE INTO scripts (id, name, type, min_players, max_players, duration_hours, difficulty) VALUES
(1, '年轮', '情感', 4, 6, 4.0, '困难'),
(2, '剧本杀之迷雾庄园', '悬疑', 5, 7, 3.5, '普通'),
(3, '欢乐大作战', '欢乐', 6, 8, 3.0, '简单'),
(4, '午夜凶铃', '恐怖', 4, 6, 4.0, '困难'),
(5, '长安十二时辰', '历史', 5, 8, 5.0, '困难'),
(6, '拆弹专家', '悬疑', 4, 6, 3.5, '普通'),
(7, '甜蜜暴击', '欢乐', 4, 6, 3.0, '简单'),
(8, '渡头客栈', '恐怖', 4, 5, 3.5, '普通');
"""


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_db()
    conn.executescript(SCHEMA_SQL)
    cur = conn.execute("SELECT COUNT(*) FROM scripts")
    if cur.fetchone()[0] == 0:
        conn.executescript(SEED_SQL)
    conn.commit()
    conn.close()


def json_response(handler, data, status=200):
    body = json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.end_headers()
    handler.wfile.write(body)


def read_body(handler):
    length = int(handler.headers.get("Content-Length", 0))
    if length == 0:
        return {}
    raw = handler.rfile.read(length)
    return json.loads(raw.decode("utf-8"))


ROUTES = []


def route(method, pattern):
    def decorator(fn):
        ROUTES.append((method, pattern, fn))
        return fn
    return decorator


@route("GET", r"^/api/scripts$")
def api_list_scripts(handler, params):
    conn = get_db()
    query = "SELECT * FROM scripts WHERE 1=1"
    args = []
    t = params.get("type")
    if t:
        query += " AND type=?"
        args.append(t)
    d = params.get("difficulty")
    if d:
        query += " AND difficulty=?"
        args.append(d)
    kw = params.get("keyword")
    if kw:
        query += " AND name LIKE ?"
        args.append(f"%{kw}%")
    query += " ORDER BY id DESC"
    rows = conn.execute(query, args).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@route("POST", r"^/api/scripts$")
def api_create_script(handler, _params):
    body = read_body(handler)
    if body.get("type") not in VALID_TYPES:
        raise ValidationError(f"类型必须是以下之一: {', '.join(VALID_TYPES)}")
    if body.get("difficulty") not in VALID_DIFFICULTIES:
        raise ValidationError(f"难度必须是以下之一: {', '.join(VALID_DIFFICULTIES)}")
    conn = get_db()
    cur = conn.execute(
        "INSERT INTO scripts (name, type, min_players, max_players, duration_hours, difficulty) VALUES (?,?,?,?,?,?)",
        (body["name"], body["type"], body["min_players"], body["max_players"], body["duration_hours"], body["difficulty"]),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM scripts WHERE id=?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


@route("PUT", r"^/api/scripts/(\d+)$")
def api_update_script(handler, _params, script_id):
    body = read_body(handler)
    if body.get("type") not in VALID_TYPES:
        raise ValidationError(f"类型必须是以下之一: {', '.join(VALID_TYPES)}")
    if body.get("difficulty") not in VALID_DIFFICULTIES:
        raise ValidationError(f"难度必须是以下之一: {', '.join(VALID_DIFFICULTIES)}")
    conn = get_db()
    conn.execute(
        "UPDATE scripts SET name=?, type=?, min_players=?, max_players=?, duration_hours=?, difficulty=? WHERE id=?",
        (body["name"], body["type"], body["min_players"], body["max_players"], body["duration_hours"], body["difficulty"], script_id),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM scripts WHERE id=?", (script_id,)).fetchone()
    conn.close()
    return dict(row)


@route("DELETE", r"^/api/scripts/(\d+)$")
def api_delete_script(handler, _params, script_id):
    conn = get_db()
    conn.execute("DELETE FROM scripts WHERE id=?", (script_id,))
    conn.commit()
    conn.close()
    return {"ok": True}


@route("GET", r"^/api/reservations$")
def api_list_reservations(handler, params):
    conn = get_db()
    query = """
        SELECT r.*, s.name AS script_name
        FROM reservations r
        JOIN scripts s ON r.script_id = s.id
        WHERE 1=1
    """
    args = []
    d = params.get("date")
    if d:
        query += " AND DATE(r.datetime)=?"
        args.append(d)
    sid = params.get("script_id")
    if sid:
        query += " AND r.script_id=?"
        args.append(sid)
    query += " ORDER BY r.datetime DESC"
    rows = conn.execute(query, args).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def check_reservation_conflict(conn, script_id, datetime_str, duration_hours, exclude_res_id=None):
    try:
        dt = datetime.strptime(datetime_str, "%Y-%m-%dT%H:%M")
    except ValueError:
        return None
    duration_minutes = int(duration_hours * 60)
    new_end = dt + timedelta(minutes=duration_minutes)
    date_str = dt.strftime("%Y-%m-%d")

    query = """
        SELECT r.id, r.datetime, s.duration_hours
        FROM reservations r
        JOIN scripts s ON r.script_id = s.id
        WHERE r.script_id = ?
          AND DATE(r.datetime) = ?
    """
    args = [script_id, date_str]
    if exclude_res_id is not None:
        query += " AND r.id != ?"
        args.append(exclude_res_id)

    rows = conn.execute(query, args).fetchall()
    for row in rows:
        try:
            exist_dt = datetime.strptime(row["datetime"], "%Y-%m-%dT%H:%M")
        except ValueError:
            continue
        exist_duration = int(row["duration_hours"] * 60)
        exist_end = exist_dt + timedelta(minutes=exist_duration)
        if dt < exist_end and new_end > exist_dt:
            return {
                "conflict_time": row["datetime"],
                "conflict_end": exist_end.strftime("%Y-%m-%dT%H:%M"),
            }
    return None


@route("POST", r"^/api/reservations$")
def api_create_reservation(handler, _params):
    body = read_body(handler)
    conn = get_db()

    script = conn.execute(
        "SELECT * FROM scripts WHERE id=?", (body["script_id"],)
    ).fetchone()
    if not script:
        conn.close()
        raise ValidationError("剧本不存在")

    player_count = int(body["player_count"])
    if player_count < script["min_players"] or player_count > script["max_players"]:
        conn.close()
        raise ValidationError(
            f"人数超出范围，该剧本需要 {script['min_players']}-{script['max_players']} 人"
        )

    conflict = check_reservation_conflict(
        conn, body["script_id"], body["datetime"], script["duration_hours"]
    )
    if conflict:
        conn.close()
        raise ValidationError(
            f"该时段与已有预约冲突，冲突时间: {formatDate(conflict['conflict_time'])} - {formatDate(conflict['conflict_end'])}"
        )

    cur = conn.execute(
        "INSERT INTO reservations (customer_name, phone, script_id, datetime, player_count, is_private) VALUES (?,?,?,?,?,?)",
        (body["customer_name"], body["phone"], body["script_id"], body["datetime"], player_count, int(body.get("is_private", 0))),
    )
    conn.commit()
    row = conn.execute(
        "SELECT r.*, s.name AS script_name FROM reservations r JOIN scripts s ON r.script_id=s.id WHERE r.id=?",
        (cur.lastrowid,),
    ).fetchone()
    conn.close()
    return dict(row)


@route("PUT", r"^/api/reservations/(\d+)$")
def api_update_reservation(handler, _params, res_id):
    body = read_body(handler)
    conn = get_db()

    script = conn.execute(
        "SELECT * FROM scripts WHERE id=?", (body["script_id"],)
    ).fetchone()
    if not script:
        conn.close()
        raise ValidationError("剧本不存在")

    player_count = int(body["player_count"])
    if player_count < script["min_players"] or player_count > script["max_players"]:
        conn.close()
        raise ValidationError(
            f"人数超出范围，该剧本需要 {script['min_players']}-{script['max_players']} 人"
        )

    conflict = check_reservation_conflict(
        conn, body["script_id"], body["datetime"], script["duration_hours"], int(res_id)
    )
    if conflict:
        conn.close()
        raise ValidationError(
            f"该时段与已有预约冲突，冲突时间: {formatDate(conflict['conflict_time'])} - {formatDate(conflict['conflict_end'])}"
        )

    conn.execute(
        "UPDATE reservations SET customer_name=?, phone=?, script_id=?, datetime=?, player_count=?, is_private=? WHERE id=?",
        (body["customer_name"], body["phone"], body["script_id"], body["datetime"], player_count, int(body.get("is_private", 0)), res_id),
    )
    conn.commit()
    row = conn.execute(
        "SELECT r.*, s.name AS script_name FROM reservations r JOIN scripts s ON r.script_id=s.id WHERE r.id=?",
        (res_id,),
    ).fetchone()
    conn.close()
    return dict(row)


def formatDate(dt):
    if not dt:
        return ""
    parts = dt.split("T")
    return parts[0] + " " + (parts[1] or "")[:5]


@route("DELETE", r"^/api/reservations/(\d+)$")
def api_delete_reservation(handler, _params, res_id):
    conn = get_db()
    conn.execute("DELETE FROM schedules WHERE reservation_id=?", (res_id,))
    conn.execute("DELETE FROM reservations WHERE id=?", (res_id,))
    conn.commit()
    conn.close()
    return {"ok": True}


@route("GET", r"^/api/schedules$")
def api_list_schedules(handler, params):
    conn = get_db()
    query = """
        SELECT sc.*, r.datetime, r.player_count, r.is_private, r.customer_name,
               s.name AS script_name
        FROM schedules sc
        JOIN reservations r ON sc.reservation_id = r.id
        JOIN scripts s ON r.script_id = s.id
        WHERE 1=1
    """
    args = []
    d = params.get("date")
    if d:
        query += " AND DATE(r.datetime)=?"
        args.append(d)
    query += " ORDER BY r.datetime"
    rows = conn.execute(query, args).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@route("POST", r"^/api/schedules$")
def api_create_schedule(handler, _params):
    body = read_body(handler)
    conn = get_db()
    cur = conn.execute(
        "INSERT OR REPLACE INTO schedules (reservation_id, host_name) VALUES (?,?)",
        (body["reservation_id"], body["host_name"]),
    )
    conn.commit()
    row = conn.execute(
        """SELECT sc.*, r.datetime, r.player_count, r.is_private, r.customer_name,
                  s.name AS script_name
           FROM schedules sc
           JOIN reservations r ON sc.reservation_id = r.id
           JOIN scripts s ON r.script_id = s.id
           WHERE sc.id=?""",
        (cur.lastrowid,),
    ).fetchone()
    conn.close()
    return dict(row)


@route("PUT", r"^/api/schedules/(\d+)$")
def api_update_schedule(handler, _params, sch_id):
    body = read_body(handler)
    conn = get_db()
    conn.execute(
        "UPDATE schedules SET reservation_id=?, host_name=? WHERE id=?",
        (body["reservation_id"], body["host_name"], sch_id),
    )
    conn.commit()
    row = conn.execute(
        """SELECT sc.*, r.datetime, r.player_count, r.is_private, r.customer_name,
                  s.name AS script_name
           FROM schedules sc
           JOIN reservations r ON sc.reservation_id = r.id
           JOIN scripts s ON r.script_id = s.id
           WHERE sc.id=?""",
        (sch_id,),
    ).fetchone()
    conn.close()
    return dict(row)


@route("DELETE", r"^/api/schedules/(\d+)$")
def api_delete_schedule(handler, _params, sch_id):
    conn = get_db()
    conn.execute("DELETE FROM schedules WHERE id=?", (sch_id,))
    conn.commit()
    conn.close()
    return {"ok": True}


@route("GET", r"^/api/today$")
def api_today(handler, _params):
    today = datetime.now().strftime("%Y-%m-%d")
    conn = get_db()
    rows = conn.execute(
        """SELECT r.id, r.customer_name, r.phone, r.datetime, r.player_count, r.is_private,
                  s.name AS script_name, s.duration_hours,
                  sc.host_name
           FROM reservations r
           JOIN scripts s ON r.script_id = s.id
           LEFT JOIN schedules sc ON sc.reservation_id = r.id
           WHERE DATE(r.datetime)=?
           ORDER BY r.datetime""",
        (today,),
    ).fetchall()
    conn.close()
    now = datetime.now()
    result = []
    for r in rows:
        item = dict(r)
        dt = datetime.strptime(r["datetime"], "%Y-%m-%dT%H:%M")
        end_dt = dt.replace(hour=dt.hour + int(r["duration_hours"]), minute=dt.minute)
        if now > end_dt:
            item["status"] = "ended"
        elif now >= dt:
            item["status"] = "ongoing"
        else:
            diff = (dt - now).total_seconds()
            if diff <= 1800:
                item["status"] = "soon"
            else:
                item["status"] = "upcoming"
        result.append(item)
    return result


@route("GET", r"^/api/stats/script-ranking$")
def api_script_ranking(handler, _params):
    conn = get_db()
    rows = conn.execute(
        """SELECT s.id AS script_id, s.name AS script_name, COUNT(r.id) AS reservation_count
           FROM scripts s
           LEFT JOIN reservations r ON r.script_id = s.id
           GROUP BY s.id
           ORDER BY reservation_count DESC"""
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@route("GET", r"^/api/stats/type-distribution$")
def api_type_distribution(handler, _params):
    conn = get_db()
    rows = conn.execute(
        """SELECT s.type, COUNT(r.id) AS count
           FROM scripts s
           LEFT JOIN reservations r ON r.script_id = s.id
           GROUP BY s.type
           ORDER BY count DESC"""
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@route("GET", r"^/api/stats/private-rate$")
def api_private_rate(handler, _params):
    conn = get_db()
    rows = conn.execute(
        """SELECT s.id AS script_id, s.name AS script_name,
                  COUNT(r.id) AS total,
                  SUM(CASE WHEN r.is_private=1 THEN 1 ELSE 0 END) AS private_count
           FROM scripts s
           LEFT JOIN reservations r ON r.script_id = s.id
           GROUP BY s.id
           ORDER BY total DESC"""
    ).fetchall()
    conn.close()
    result = []
    for r in rows:
        item = dict(r)
        total = item["total"] or 0
        priv = item["private_count"] or 0
        item["private_rate"] = round(priv / total * 100, 1) if total > 0 else 0
        result.append(item)
    return result


class RequestHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        params = dict(urllib.parse.parse_qsl(parsed.query))

        for method, pattern, fn in ROUTES:
            if method != "GET":
                continue
            m = re.match(pattern, path)
            if m:
                try:
                    groups = m.groups()
                    if groups:
                        result = fn(self, params, *groups)
                    else:
                        result = fn(self, params)
                    json_response(self, result)
                except ValidationError as e:
                    json_response(self, {"error": str(e)}, 400)
                except Exception as e:
                    json_response(self, {"error": str(e)}, 500)
                return

        if path == "/" or path == "":
            self.serve_file("index.html", "text/html")
            return
        if path.startswith("/static/"):
            filename = path[len("/static/"):]
            mime_map = {
                ".html": "text/html",
                ".css": "text/css",
                ".js": "application/javascript",
                ".png": "image/png",
                ".ico": "image/x-icon",
            }
            ext = os.path.splitext(filename)[1]
            mime = mime_map.get(ext, "application/octet-stream")
            self.serve_file(filename, mime)
            return

        json_response(self, {"error": "Not Found"}, 404)

    def do_POST(self):
        self._handle_mutating("POST")

    def do_PUT(self):
        self._handle_mutating("PUT")

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        for method, pattern, fn in ROUTES:
            if method != "DELETE":
                continue
            m = re.match(pattern, path)
            if m:
                try:
                    groups = m.groups()
                    if groups:
                        result = fn(self, {}, *groups)
                    else:
                        result = fn(self, {})
                    json_response(self, result)
                except Exception as e:
                    json_response(self, {"error": str(e)}, 500)
                return
        json_response(self, {"error": "Not Found"}, 404)

    def _handle_mutating(self, http_method):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        for method, pattern, fn in ROUTES:
            if method != http_method:
                continue
            m = re.match(pattern, path)
            if m:
                try:
                    groups = m.groups()
                    if groups:
                        result = fn(self, {}, *groups)
                    else:
                        result = fn(self, {})
                    json_response(self, result)
                except Exception as e:
                    json_response(self, {"error": str(e)}, 500)
                return
        json_response(self, {"error": "Not Found"}, 404)

    def serve_file(self, filename, mime_type):
        filepath = os.path.join(STATIC_DIR, filename)
        if os.path.isfile(filepath):
            with open(filepath, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", f"{mime_type}; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        else:
            self.send_response(404)
            self.end_headers()


def main():
    init_db()
    port = 6700
    server = http.server.HTTPServer(("127.0.0.1", port), RequestHandler)
    print(f"剧本杀工作室管理系统已启动: http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止")
        server.server_close()


if __name__ == "__main__":
    main()
