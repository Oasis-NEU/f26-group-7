"""Sample people, for trying friends and privacy before there are real
users, like seed.sql's sample events.

Makes four made-up accounts (sample-*@example.com: example.com can never
belong to a real person), each with a different privacy setting, a few
friendships between them, and RSVPs to upcoming events:

    ana    Everyone        friends with ben
    ben    Friends only    friends with ana, cleo and dev
    cleo   Only me         friends with ben
    dev    Friends only    friends with ben    an admin (for trying /admin)

and three chats: Ana and Ben one-to-one; a group, "Fenway crew", with
Ana, Ben and Dev (Dev isn't Ana's friend, but Ben added both); and a plan
for the first upcoming event with the same three (Ana is In, Ben is Maybe,
Dev hasn't answered) and a poll, "Where should we meet?", that Ben and Dev
voted in. Ana has unread messages in each. Ana has also posted an event
that's waiting for approval, and Cleo has reported one.

Run from the top of the repo, with the engine's Python and keys:

    engine/.venv/bin/python supabase/sample_people.py           make them (again)
    engine/.venv/bin/python supabase/sample_people.py --remove  delete them

Making them again replaces them. Removing them deletes everything of theirs
(profiles, RSVPs, friendships and chats, including any with you). Their passwords are
random and kept in engine/data/sample-people.json, which git ignores, so
supabase/check_rules.py can sign in as them. Needs migrations up to 0015.
"""

import json
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "engine"))

import database  # noqa: E402  (the engine's connection, with the secret key)

SAVED = REPO / "engine" / "data" / "sample-people.json"

PEOPLE = {
    "ana": {
        "display_name": "Ana Reyes (sample)",
        "school": "Northeastern",
        "favorite_niches": ["Live music", "Records"],
        "privacy": "everyone",
        "home_stop": "Symphony",
        "bio": "A sample person for trying Espial. Shares her plans with everyone.",
    },
    "ben": {
        "display_name": "Ben Okafor (sample)",
        "school": "MassArt",
        "favorite_niches": ["Galleries", "Makers"],
        "privacy": "friends",
        "home_stop": "Longwood",
        "bio": "A sample person. Shares his plans with friends only.",
    },
    "cleo": {
        "display_name": "Cleo Park (sample)",
        "school": "Northeastern",
        "favorite_niches": ["Film", "Books"],
        "privacy": "only_me",
        "home_stop": "Northeastern University",
        "bio": "A sample person. Keeps her plans to herself.",
    },
    "dev": {
        "display_name": "Dev Shah (sample)",
        "school": "Suffolk",
        "favorite_niches": ["Games", "Stage"],
        "privacy": "friends",
        "home_stop": "Park Street",
        "bio": "A sample person. Shares his plans with friends only.",
    },
}

FRIENDS = [("ana", "ben"), ("ben", "cleo"), ("ben", "dev")]

# Which upcoming events (by position, soonest first) each person RSVPs to.
# Ana and Ben share the first two, so suggestions have events in common.
RSVPS = {
    "ana": [(0, "going"), (1, "going"), (2, "interested")],
    "ben": [(0, "going"), (1, "interested"), (3, "going")],
    "cleo": [(0, "going"), (4, "going")],
    "dev": [(2, "going"), (5, "interested")],
}


def email(key):
    return f"sample-{key}@example.com"


def find_users(client):
    """The sample accounts that exist now: {key: user id}."""
    wanted = {email(key): key for key in PEOPLE}
    found, page = {}, 1
    while True:
        users = client.auth.admin.list_users(page=page, per_page=200)
        for user in users:
            if user.email in wanted:
                found[wanted[user.email]] = user.id
        if len(users) < 200:
            return found
        page += 1


def make_chats(client, saved, upcoming):
    """Ana and Ben one-to-one, and the Fenway crew group, with messages a few
    hours old. Ana last read both chats yesterday, so they're unread."""
    ids = {key: saved[key]["id"] for key in PEOPLE}
    now = datetime.now(timezone.utc)
    ago = lambda hours: (now - timedelta(hours=hours)).isoformat()  # noqa: E731
    event = lambda i: upcoming[i]["id"] if i < len(upcoming) else None  # noqa: E731

    pair = ":".join(sorted([ids["ana"], ids["ben"]]))
    direct = client.table("conversations").insert(
        {"kind": "direct", "direct_key": pair, "created_by": ids["ben"]}
    ).execute().data[0]["id"]
    group = client.table("conversations").insert(
        {"kind": "group", "title": "Fenway crew", "created_by": ids["ben"]}
    ).execute().data[0]["id"]

    client.table("conversation_members").insert(
        [
            {"conversation_id": chat, "user_id": ids[key], "last_read_at": ago(24)}
            for chat, keys in ((direct, ["ana", "ben"]), (group, ["ana", "ben", "dev"]))
            for key in keys
        ]
    ).execute()

    messages = [
        (direct, "ben", "Are you going to this one?", event(0), 5),
        (direct, "ana", "Yes! Meet at the stop at quarter to?", None, 4.5),
        (direct, "ben", "Deal. See you there.", None, 4),
        (group, "ben", "Made us a group for weekend plans.", None, 3),
        (group, "dev", "This looks good, anyone in?", event(2), 2),
        (group, "ben", "I'm in.", None, 1),
    ]
    client.table("messages").insert(
        [
            {"conversation_id": chat, "sender_id": ids[key], "body": body, "event_id": event_id, "created_at": ago(hours)}
            for chat, key, body, event_id, hours in messages
        ]
    ).execute()
    print(f"2 chats with {len(messages)} messages")
    plan, poll = make_plan(client, ids, upcoming)
    make_notifications(client, ids, group, upcoming)
    return {"direct": direct, "group": group, "plan": plan, "poll": poll}


def make_notifications(client, ids, group, upcoming):
    """A few notifications for Ana, so her bell has something in it."""
    now = datetime.now(timezone.utc)
    rows = [
        {"user_id": ids["ana"], "kind": "friend_accepted", "actor_id": ids["ben"], "created_at": (now - timedelta(days=2)).isoformat()},
        {"user_id": ids["ana"], "kind": "added_to_chat", "actor_id": ids["ben"], "conversation_id": group, "detail": "group", "created_at": (now - timedelta(hours=3)).isoformat()},
    ]
    if upcoming:
        rows.append({"user_id": ids["ana"], "kind": "reminder", "event_id": upcoming[0]["id"], "detail": "24h", "created_at": (now - timedelta(hours=1)).isoformat()})
    client.table("notifications").insert(rows).execute()
    print(f"{len(rows)} notifications for Ana")


def make_plan(client, ids, upcoming):
    """A plan for the first upcoming event, with a meeting-place poll."""
    if not upcoming:
        return None, None
    now = datetime.now(timezone.utc)
    ago = lambda hours: (now - timedelta(hours=hours)).isoformat()  # noqa: E731
    event = upcoming[0]
    plan = client.table("conversations").insert(
        {
            "kind": "plan",
            "title": f"Plan: {event['title']}"[:60],
            "event_id": event["id"],
            "note": "Meet at the stop?",
            "created_by": ids["ana"],
        }
    ).execute().data[0]["id"]
    client.table("conversation_members").insert(
        [
            {"conversation_id": plan, "user_id": ids["ana"], "plan_answer": "in", "last_read_at": ago(24)},
            {"conversation_id": plan, "user_id": ids["ben"], "plan_answer": "maybe", "last_read_at": ago(24)},
            {"conversation_id": plan, "user_id": ids["dev"], "last_read_at": ago(24)},
        ]
    ).execute()
    client.table("messages").insert(
        {"conversation_id": plan, "sender_id": ids["ana"], "body": "Meet at the stop?", "event_id": event["id"], "created_at": ago(3)}
    ).execute()
    poll = client.table("polls").insert(
        {"conversation_id": plan, "created_by": ids["ben"], "question": "Where should we meet?", "created_at": ago(2)}
    ).execute().data[0]["id"]
    options = client.table("poll_options").insert(
        [
            {"poll_id": poll, "label": label, "position": i}
            for i, label in enumerate(["At the stop", "Coffee first at the corner", "Inside, by the door"], start=1)
        ]
    ).execute().data
    client.table("messages").insert(
        {"conversation_id": plan, "sender_id": ids["ben"], "body": "📊 Where should we meet?", "poll_id": poll, "created_at": ago(2)}
    ).execute()
    client.table("poll_votes").insert(
        [
            {"poll_id": poll, "user_id": ids["ben"], "option_id": options[0]["id"]},
            {"poll_id": poll, "user_id": ids["dev"], "option_id": options[1]["id"]},
        ]
    ).execute()
    print(f"a plan for {event['title']!r} with a poll")
    return plan, poll


def make_admin_things(client, ids, upcoming):
    """Dev is an admin, so /admin can be tried: Ana's posted an event that's
    waiting for approval, and Cleo has reported one."""
    client.table("profiles").update({"role": "admin"}).eq("id", ids["dev"]).execute()
    if len(upcoming) < 2:
        return
    near = (
        client.table("events")
        .select("stop,line,neighborhood,lat,lng,start_at")
        .eq("id", upcoming[0]["id"])
        .single()
        .execute()
        .data
    )
    starts = datetime.fromisoformat(near["start_at"]) + timedelta(days=2)
    client.table("events").insert(
        {
            "title": "Zine swap (sample)",
            "niche": "Books",
            "description": "Bring zines, take zines. A sample post waiting for approval.",
            "venue": "Back room",
            "stop": near["stop"],
            "line": near["line"],
            "neighborhood": near["neighborhood"],
            "lat": near["lat"],
            "lng": near["lng"],
            "walk_minutes": 4,
            "start_at": starts.isoformat(),
            "is_free": True,
            "status": "pending",
            "source": "user",
            "submitted_by": ids["ana"],
        }
    ).execute()
    client.table("reports").insert(
        {
            "reporter_id": ids["cleo"],
            "kind": "event",
            "event_id": upcoming[1]["id"],
            "reason": "misleading",
            "details": "The poster says it starts an hour later. (A sample report.)",
        }
    ).execute()
    print("Dev is an admin; a post waiting for approval and a report")


def remove(client):
    users = find_users(client)
    # Events they posted (only theirs while waiting for approval).
    if users:
        client.table("events").delete().in_("submitted_by", list(users.values())).execute()
    # Their chats go too, including any with you (only chat members can
    # see a chat, so a chat with only one person left would be clutter).
    if users:
        chats = (
            client.table("conversation_members")
            .select("conversation_id")
            .in_("user_id", list(users.values()))
            .execute()
            .data
        )
        ids = sorted({row["conversation_id"] for row in chats})
        if ids:
            client.table("conversations").delete().in_("id", ids).execute()
    for key, user_id in users.items():
        # Deleting the account deletes its profile, RSVPs, saves and
        # friendships too (they all point at it).
        client.auth.admin.delete_user(user_id)
        print(f"removed {email(key)}")
    SAVED.unlink(missing_ok=True)


def make(client):
    remove(client)
    now = datetime.now(timezone.utc).isoformat()
    saved = {}

    for key, profile in PEOPLE.items():
        password = secrets.token_urlsafe(18)
        user = client.auth.admin.create_user(
            {
                "email": email(key),
                "password": password,
                "email_confirm": True,
                "user_metadata": {"display_name": profile["display_name"]},
            }
        ).user
        # The sign-up trigger made an empty profile; fill it in.
        client.table("profiles").update(
            # is_sample (0020): hidden from real people.
            {**profile, "username": f"sample_{key}", "onboarded_at": now, "is_sample": True}
        ).eq("id", user.id).execute()
        saved[key] = {"email": email(key), "password": password, "id": user.id}
        print(f"made {email(key)} (@sample_{key}, {profile['privacy']})")

    client.table("friendships").insert(
        [
            {"requester_id": saved[a]["id"], "addressee_id": saved[b]["id"], "status": "accepted"}
            for a, b in FRIENDS
        ]
    ).execute()

    upcoming = (
        client.table("events")
        .select("id,title")
        .eq("status", "published")
        .eq("kind", "event")
        .gt("start_at", now)
        .order("start_at")
        .limit(6)
        .execute()
        .data
    )
    rows = [
        {"user_id": saved[key]["id"], "event_id": upcoming[i]["id"], "status": status}
        for key, choices in RSVPS.items()
        for i, status in choices
        if i < len(upcoming)
    ]
    if rows:
        client.table("rsvps").insert(rows).execute()
    print(f"{len(FRIENDS)} friendships, {len(rows)} RSVPs to {len(upcoming)} upcoming events")

    saved["chats"] = make_chats(client, saved, upcoming)
    make_admin_things(client, {key: saved[key]["id"] for key in PEOPLE}, upcoming)

    SAVED.parent.mkdir(parents=True, exist_ok=True)
    SAVED.write_text(json.dumps(saved, indent=2) + "\n")
    print(f"passwords in {SAVED.relative_to(REPO)}")


if __name__ == "__main__":
    connection = database.connect()
    if "--remove" in sys.argv:
        remove(connection)
    else:
        make(connection)
