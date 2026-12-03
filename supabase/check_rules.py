"""Checks the database's security rules for friends and privacy against the
real database, by signing in as the sample people (supabase/sample_people.py)
the same way the website does, with the public key.

    engine/.venv/bin/python supabase/check_rules.py

Prints PASS or FAIL for each rule and ends with exit code 1 if any fail.
Anything it changes along the way (a test request, a test save) it puts
back. Needs the sample people, the site's .env (for the public key) and
engine/.env (for the secret key, to set up and tidy up).
"""

import json
import sys
from pathlib import Path

from dotenv import dotenv_values
from supabase import create_client

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "engine"))

import database  # noqa: E402

SITE = dotenv_values(REPO / ".env")
URL, PUBLIC_KEY = SITE["VITE_SUPABASE_URL"], SITE["VITE_SUPABASE_ANON_KEY"]
PEOPLE = json.loads((REPO / "engine" / "data" / "sample-people.json").read_text())
ID = {key: person["id"] for key, person in PEOPLE.items()}

results = []


def check(rule, passed):
    results.append(passed)
    print(f"{'PASS' if passed else 'FAIL'}  {rule}")


def signed_in(key):
    """A connection signed in as one sample person, like their browser."""
    client = create_client(URL, PUBLIC_KEY)
    client.auth.sign_in_with_password({"email": PEOPLE[key]["email"], "password": PEOPLE[key]["password"]})
    return client


def refused(action):
    """True when the database refuses the action outright."""
    try:
        action()
    except Exception:  # noqa: BLE001  (any refusal counts)
        return True
    return False


def rsvps_of(client, key):
    return client.table("rsvps").select("event_id").eq("user_id", ID[key]).execute().data


admin = database.connect()
ana, ben, cleo, dev = (signed_in(key) for key in ("ana", "ben", "cleo", "dev"))
visitor = create_client(URL, PUBLIC_KEY)  # logged out

print("RSVPs and privacy")
check("Ana (Everyone) can be read by a logged-in non-friend (Cleo)", len(rsvps_of(cleo, "ana")) > 0)
check("Ana (Everyone) can't be read by a logged-out visitor", rsvps_of(visitor, "ana") == [])
check("Ben (Friends only) can be read by his friend Ana", len(rsvps_of(ana, "ben")) > 0)
check("Dev (Friends only) can't be read by a non-friend (Ana)", rsvps_of(ana, "dev") == [])
check("Cleo (Only me) can't be read by a non-friend (Dev)", rsvps_of(dev, "cleo") == [])
check("Cleo (Only me) can't be read even by her friend Ben", rsvps_of(ben, "cleo") == [])
check("Cleo can still read her own", len(rsvps_of(cleo, "cleo")) > 0)

print("Saved events")
event_id = rsvps_of(admin, "ana")[0]["event_id"]
admin.table("saves").insert({"user_id": ID["ana"], "event_id": event_id}).execute()
check("Ana's friend Ben can't read her saved events", ben.table("saves").select("event_id").eq("user_id", ID["ana"]).execute().data == [])
check("Ana can read her own saved events", len(ana.table("saves").select("event_id").execute().data) == 1)
admin.table("saves").delete().eq("user_id", ID["ana"]).execute()

print("Friend requests")
check(
    "Ana can't send a request as Dev",
    refused(lambda: ana.table("friendships").insert({"requester_id": ID["dev"], "addressee_id": ID["cleo"]}).execute()),
)
check(
    "Ana can't send a request that's already accepted",
    refused(lambda: ana.table("friendships").insert({"requester_id": ID["ana"], "addressee_id": ID["cleo"], "status": "accepted"}).execute()),
)
dev.table("friendships").insert({"requester_id": ID["dev"], "addressee_id": ID["ana"]}).execute()
check(
    "Cleo can't see a request between Dev and Ana",
    cleo.table("friendships").select("*").eq("requester_id", ID["dev"]).eq("addressee_id", ID["ana"]).execute().data == [],
)
check(
    "Cleo can't accept a request sent to Ana",
    cleo.table("friendships").update({"status": "accepted"}).eq("requester_id", ID["dev"]).eq("addressee_id", ID["ana"]).execute().data == [],
)
check(
    "Dev can't accept his own request",
    dev.table("friendships").update({"status": "accepted"}).eq("requester_id", ID["dev"]).eq("addressee_id", ID["ana"]).execute().data == [],
)
check(
    "Ana can accept a request sent to her",
    len(ana.table("friendships").update({"status": "accepted"}).eq("requester_id", ID["dev"]).eq("addressee_id", ID["ana"]).execute().data) == 1,
)
check("Now friends, Ana can read Dev (Friends only)", len(rsvps_of(ana, "dev")) > 0)
check(
    "Either person can end a friendship (Dev unfriends Ana)",
    len(dev.table("friendships").delete().eq("requester_id", ID["dev"]).eq("addressee_id", ID["ana"]).execute().data) == 1,
)
check("Once unfriended, Ana can't read Dev again", rsvps_of(ana, "dev") == [])
check(
    "A second request for the same pair, the other way round, is refused",
    refused(lambda: ben.table("friendships").insert({"requester_id": ID["ben"], "addressee_id": ID["ana"]}).execute()),
)
check(
    "Each person only sees their own friendships (Cleo sees 1)",
    len(cleo.table("friendships").select("*").execute().data) == 1,
)
check("A logged-out visitor sees no friendships", refused(lambda: visitor.table("friendships").select("*").execute()) or visitor.table("friendships").select("*").execute().data == [])

print("Helpers")
names = {row["username"] for row in ana.rpc("friend_suggestions").execute().data}
check("Suggestions for Ana leave out her friend Ben", "sample_ben" not in names)
check("Suggestions for Ana include Cleo and Dev (friends of Ben)", {"sample_cleo", "sample_dev"} <= names)
check("A logged-out visitor can't ask for suggestions", refused(lambda: visitor.rpc("friend_suggestions").execute()))
check(
    "Nobody can ask whether two other people are friends",
    refused(lambda: dev.rpc("are_friends", {"a": ID["ana"], "b": ID["ben"]}).execute()),
)

failed = results.count(False)
print(f"\n{len(results) - failed} passed, {failed} failed")
sys.exit(1 if failed else 0)
