"""A pretend Supabase connection for tests: it keeps rows in a dict and
records every request, so tests never touch the real database."""

from datetime import datetime
from types import SimpleNamespace


def _time(text):
    return datetime.fromisoformat(text)


class FakeQuery:
    def __init__(self, client, table):
        self.client = client
        self.table = table
        self.checks = []  # (column, test) pairs every matching row passes
        self.action = None

    def select(self, columns):
        self.action = ("select", columns)
        return self

    def eq(self, column, value):
        self.checks.append((column, lambda v: v == value))
        return self

    def in_(self, column, values):
        values = set(values)
        self.checks.append((column, lambda v: v in values))
        return self

    def gte(self, column, value):
        self.checks.append((column, lambda v: v is not None and _time(v) >= _time(value)))
        return self

    def gt(self, column, value):
        self.checks.append((column, lambda v: v is not None and _time(v) > _time(value)))
        return self

    def lt(self, column, value):
        self.checks.append((column, lambda v: v is not None and _time(v) < _time(value)))
        return self

    def is_(self, column, value):
        assert value == "null"
        self.checks.append((column, lambda v: v is None))
        return self

    def limit(self, count):
        return self

    def delete(self):
        self.action = ("delete",)
        return self

    def upsert(self, rows, on_conflict):
        self.action = ("upsert", rows, on_conflict)
        return self

    def update(self, values):
        self.action = ("update", values)
        return self

    def insert(self, rows):
        self.action = ("insert", self.table, rows)
        return self

    def _matching(self):
        return [
            row
            for row in self.client.rows.values()
            if all(test(row.get(column)) for column, test in self.checks)
        ]

    def execute(self):
        self.client.requests.append(self.action)
        kind = self.action[0]
        if kind == "insert":
            _, table, rows = self.action
            self.client.inserted.setdefault(table, []).extend(rows)
            return SimpleNamespace(data=rows)
        if kind == "upsert":
            _, rows, _ = self.action
            for row in rows:
                key = (row["source"], row["source_id"])
                self.client.rows[key] = {**self.client.rows.get(key, {}), **row}
            return SimpleNamespace(data=rows)
        if kind == "delete":
            matching = self._matching()
            self.client.rows = {key: row for key, row in self.client.rows.items() if row not in matching}
            return SimpleNamespace(data=matching)
        if kind == "update":
            matching = self._matching()
            for row in matching:
                row.update(self.action[1])
            return SimpleNamespace(data=matching)
        return SimpleNamespace(data=[dict(row) for row in self._matching()])


class FakeBucket:
    def __init__(self, files):
        self.files = files

    def upload(self, path, body, options):
        self.files[path] = (body, options["content-type"])

    def list(self, folder, options):
        names = sorted(path.split("/", 1)[1] for path in self.files if path.startswith(f"{folder}/"))
        return [{"name": name} for name in names[options["offset"] : options["offset"] + options["limit"]]]

    def remove(self, paths):
        for path in paths:
            self.files.pop(path, None)


class FakeStorage:
    def __init__(self):
        self.files = {}  # path -> (bytes, content type)

    def from_(self, bucket):
        assert bucket == "event-images"
        return FakeBucket(self.files)


class FakeClient:
    def __init__(self, rows=()):
        self.storage = FakeStorage()
        # Saved rows by (source, source_id).
        self.rows = {(row["source"], row["source_id"]): dict(row) for row in rows}
        self.requests = []
        # Rows added to other tables (engine_runs), by table.
        self.inserted = {}

    def table(self, name):
        assert name in ("events", "engine_runs")
        return FakeQuery(self, name)

    def upserts(self):
        return [request for request in self.requests if request[0] == "upsert"]

    def updates(self):
        return [request for request in self.requests if request[0] == "update"]
