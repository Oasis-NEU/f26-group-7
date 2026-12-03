"""Sample people, for trying friends and privacy before there are real
users, like seed.sql's sample events.

Makes four made-up accounts (sample-*@example.com: example.com can never
belong to a real person), each with a different privacy setting, a few
friendships between them, and RSVPs to upcoming events:

    ana    Everyone        friends with ben
    ben    Friends only    friends with ana, cleo and dev
    cleo   Only me         friends with ben
    dev    Friends only    friends with ben

Run from the top of the repo, with the engine's Python and keys:

    engine/.venv/bin/python supabase/sample_people.py           make them (again)
    engine/.venv/bin/python supabase/sample_people.py --remove  delete them

Making them again replaces them. Removing them deletes everything of theirs
(profiles, RSVPs, friendships, including any with you). Their passwords are
random and kept in engine/data/sample-people.json, which git ignores, so
supabase/check_rules.py can sign in as them. Needs migration 0010.
"""

import json
import secrets
import sys
from datetime import datetime, timezone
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


def remove(client):
    for key, user_id in find_users(client).items():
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
            {**profile, "username": f"sample_{key}", "onboarded_at": now}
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

    SAVED.parent.mkdir(parents=True, exist_ok=True)
    SAVED.write_text(json.dumps(saved, indent=2) + "\n")
    print(f"passwords in {SAVED.relative_to(REPO)}")


if __name__ == "__main__":
    connection = database.connect()
    if "--remove" in sys.argv:
        remove(connection)
    else:
        make(connection)
