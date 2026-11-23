"""A pretend Supabase connection for tests: it keeps rows in a dict and
records every request, so tests never touch the real database."""

from types import SimpleNamespace


class FakeQuery:
    def __init__(self, client):
        self.client = client
        self.filters = {}
        self.action = None

    def select(self, columns):
        self.action = ("select", columns)
        return self

    def eq(self, column, value):
        self.filters[column] = {value}
        return self

    def in_(self, column, values):
        self.filters[column] = set(values)
        return self

    def upsert(self, rows, on_conflict):
        self.action = ("upsert", rows, on_conflict)
        return self

    def execute(self):
        self.client.requests.append(self.action)
        if self.action[0] == "upsert":
            _, rows, _ = self.action
            for row in rows:
                key = (row["source"], row["source_id"])
                self.client.rows[key] = {**self.client.rows.get(key, {}), **row}
            return SimpleNamespace(data=rows)

        found = [
            row
            for row in self.client.rows.values()
            if all(row.get(column) in values for column, values in self.filters.items())
        ]
        return SimpleNamespace(data=found)


class FakeClient:
    def __init__(self, rows=()):
        # Saved rows by (source, source_id).
        self.rows = {(row["source"], row["source_id"]): dict(row) for row in rows}
        self.requests = []

    def table(self, name):
        assert name == "events"
        return FakeQuery(self)

    def upserts(self):
        return [request for request in self.requests if request[0] == "upsert"]
