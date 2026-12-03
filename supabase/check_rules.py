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
from datetime import datetime, timezone
from pathlib import Path

from dotenv import dotenv_values
from postgrest.types import ReturnMethod
from supabase import create_client

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "engine"))

import database  # noqa: E402

SITE = dotenv_values(REPO / ".env")
URL, PUBLIC_KEY = SITE["VITE_SUPABASE_URL"], SITE["VITE_SUPABASE_ANON_KEY"]
PEOPLE = json.loads((REPO / "engine" / "data" / "sample-people.json").read_text())
CHATS = PEOPLE.pop("chats")  # {"direct": Ana and Ben, "group": Fenway crew}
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


def nothing(query):
    """True when the database refuses the query or returns nothing."""
    try:
        return query().data in ([], None)
    except Exception:  # noqa: BLE001
        return True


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
check("A logged-out visitor sees no friendships", nothing(lambda: visitor.table("friendships").select("*").execute()))

print("Helpers")
names = {row["username"] for row in ana.rpc("friend_suggestions").execute().data}
check("Suggestions for Ana leave out her friend Ben", "sample_ben" not in names)
check("Suggestions for Ana include Cleo and Dev (friends of Ben)", {"sample_cleo", "sample_dev"} <= names)
check("A logged-out visitor can't ask for suggestions", refused(lambda: visitor.rpc("friend_suggestions").execute()))
check(
    "Nobody can ask whether two other people are friends",
    refused(lambda: dev.rpc("are_friends", {"a": ID["ana"], "b": ID["ben"]}).execute()),
)

print("Chats")
direct, group = CHATS["direct"], CHATS["group"]


def chat_messages(client, chat):
    return client.table("messages").select("id").eq("conversation_id", chat).execute().data


def send(client, chat, sender, body="Rule check", event_id=None):
    return client.table("messages").insert(
        {"conversation_id": chat, "sender_id": ID[sender], "body": body, "event_id": event_id}
    ).execute()


check("Ana can read her group's messages", len(chat_messages(ana, group)) > 0)
check("Cleo can't read a group she isn't in", chat_messages(cleo, group) == [])
check("Cleo can't see the group at all", cleo.table("conversations").select("id").eq("id", group).execute().data == [])
check("Cleo can't post in a group she isn't in", refused(lambda: send(cleo, group, "cleo")))
check("Ana can't post as Ben", refused(lambda: send(ana, group, "ben")))
check("A logged-out visitor sees no chats", nothing(lambda: visitor.table("conversations").select("id").execute()))
check("A logged-out visitor can't open an inbox", refused(lambda: visitor.rpc("my_conversations").execute()))
check("Ana can't start a chat with Cleo (not friends)", refused(lambda: ana.rpc("start_direct", {"other": ID["cleo"]}).execute()))
check("Starting a chat with Ben again gives the same chat", ana.rpc("start_direct", {"other": ID["ben"]}).execute().data == direct)
check(
    "Ana can't add Cleo to the group (not her friend)",
    refused(lambda: ana.rpc("add_to_group", {"conversation": group, "person": ID["cleo"]}).execute()),
)
ben.rpc("add_to_group", {"conversation": group, "person": ID["cleo"]}).execute()
check("Ben can add his friend Cleo, who can then read the group", len(chat_messages(cleo, group)) > 0)
check(
    "Cleo can leave the group",
    len(cleo.table("conversation_members").delete().eq("conversation_id", group).eq("user_id", ID["cleo"]).execute().data) == 1,
)
check("Once she's left, Cleo can't read it again", chat_messages(cleo, group) == [])
check(
    "Nobody can leave a one-to-one chat",
    ana.table("conversation_members").delete().eq("conversation_id", direct).eq("user_id", ID["ana"]).execute().data == [],
)

pending = admin.table("events").select("id").neq("status", "published").limit(1).execute().data
if pending:
    check("Ana can't share an event that isn't published", refused(lambda: send(ana, direct, "ana", "Look", pending[0]["id"])))

# A new message in each chat, so both start with something unread.
in_group = send(ben, group, "ben", "Rule check: unread in the group").data[0]["id"]
before = ana.rpc("unread_total").execute().data
sent_row = send(ben, direct, "ben", "Rule check: unread").data[0]
sent = sent_row["id"]
check("A new message from Ben adds one to Ana's unread count", ana.rpc("unread_total").execute().data == before + 1)
marked = (
    ana.table("conversation_members")
    .update({"last_read_at": max(datetime.now(timezone.utc), datetime.fromisoformat(sent_row["created_at"])).isoformat()})
    .eq("conversation_id", direct)
    .execute()
    .data
)
check("Marking a chat read only changes your own row", [row["user_id"] for row in marked] == [ID["ana"]])
inbox = {row["id"]: row["unread"] for row in ana.rpc("my_conversations").execute().data}
check("Once read, that chat has nothing unread", inbox.get(direct) == 0)
check("The other chat keeps its unread count", inbox.get(group, 0) > 0)
admin.table("messages").delete().in_("id", [sent, in_group]).execute()

print("Unfriending")
# Ana and Ben are friends (Ana asked). Ana unfriends Ben for these checks;
# they're friends again at the end.
ana.table("friendships").delete().eq("requester_id", ID["ana"]).eq("addressee_id", ID["ben"]).execute()
check("Once unfriended, Ana can't message Ben one-to-one", refused(lambda: send(ana, direct, "ana")))
check("...and Ben can't message Ana there either", refused(lambda: send(ben, direct, "ben")))
check("They can still read their old messages", len(chat_messages(ana, direct)) > 0)
check("Ana can't start a new chat with Ben", refused(lambda: ana.rpc("start_direct", {"other": ID["ben"]}).execute()))
in_group = send(ana, group, "ana", "Rule check: still in the group").data[0]["id"]
check("Ana can still post in a group they're both in", in_group is not None)
admin.table("messages").delete().eq("id", in_group).execute()
admin.table("friendships").insert({"requester_id": ID["ana"], "addressee_id": ID["ben"], "status": "accepted"}).execute()
again = send(ana, direct, "ana", "Rule check: friends again").data[0]["id"]
check("Friends again, Ana can message Ben", again is not None)
admin.table("messages").delete().eq("id", again).execute()

print("Plans and polls")
plan, poll = CHATS["plan"], CHATS["poll"]
options = [row["id"] for row in admin.table("poll_options").select("id").eq("poll_id", poll).order("position").execute().data]


def votes_of(client, key=None):
    query = client.table("poll_votes").select("user_id,option_id").eq("poll_id", poll)
    return query.eq("user_id", ID[key]).execute().data if key else query.execute().data


def vote(client, key, option):
    return client.table("poll_votes").insert({"poll_id": poll, "user_id": ID[key], "option_id": option}).execute()


check("Ana can see her plan's poll and its votes", len(votes_of(ana)) == 2)
check("Cleo can't see the plan", nothing(lambda: cleo.table("conversations").select("id").eq("id", plan).execute()))
check("Cleo can't see its poll", nothing(lambda: cleo.table("polls").select("id").eq("id", poll).execute()))
check("Cleo can't see its options", nothing(lambda: cleo.table("poll_options").select("id").eq("poll_id", poll).execute()))
check("Cleo can't see its votes", nothing(lambda: cleo.table("poll_votes").select("user_id").eq("poll_id", poll).execute()))
check("Cleo can't vote in it", refused(lambda: vote(cleo, "cleo", options[0])))
check("Ana can't vote as Ben", refused(lambda: vote(ana, "ben", options[0])))

other = ben.rpc("create_poll", {"conversation": group, "question": "Rule check?", "options": ["Yes", "No"]}).execute().data
other_option = admin.table("poll_options").select("id").eq("poll_id", other).limit(1).execute().data[0]["id"]
check("Ana can't vote with another poll's option", refused(lambda: vote(ana, "ana", other_option)))
admin.table("messages").delete().eq("poll_id", other).execute()
admin.table("polls").delete().eq("id", other).execute()

vote(ana, "ana", options[0])
check("A second vote from Ana is refused...", refused(lambda: vote(ana, "ana", options[1])))
ana.table("poll_votes").update({"option_id": options[2]}).eq("poll_id", poll).eq("user_id", ID["ana"]).execute()
check("...but she can change her vote", [v["option_id"] for v in votes_of(ana, "ana")] == [options[2]])
check(
    "Ana can't change Ben's vote",
    ana.table("poll_votes").update({"option_id": options[2]}).eq("poll_id", poll).eq("user_id", ID["ben"]).execute().data == [],
)
ana.table("poll_votes").update({"option_id": None}).eq("poll_id", poll).eq("user_id", ID["ana"]).execute()
check("Ana can take her vote back", [v["option_id"] for v in votes_of(ana, "ana")] == [None])
check("Only the poll's maker can close it (Ana can't)", refused(lambda: ana.rpc("close_poll", {"poll": poll}).execute()))
ben.rpc("close_poll", {"poll": poll}).execute()
check(
    "Once closed, nobody can change their vote",
    dev.table("poll_votes").update({"option_id": options[0]}).eq("poll_id", poll).eq("user_id", ID["dev"]).execute().data == [],
)
admin.table("polls").update({"closed_at": None}).eq("id", poll).execute()
admin.table("poll_votes").delete().eq("poll_id", poll).eq("user_id", ID["ana"]).execute()

event_id = admin.table("conversations").select("event_id").eq("id", plan).single().execute().data["event_id"]
check(
    "Ana can't invite Cleo to a plan (not her friend)",
    refused(lambda: ana.rpc("create_plan", {"event": event_id, "members": [ID["cleo"]]}).execute()),
)
if pending:
    check(
        "Ana can't make a plan for an event that isn't published",
        refused(lambda: ana.rpc("create_plan", {"event": pending[0]["id"], "members": [ID["ben"]]}).execute()),
    )
made = ana.rpc("create_plan", {"event": event_id, "members": [ID["ben"]], "note": "Rule check"}).execute().data
check("Ana can make a plan with Ben, and Ben can see it", len(ben.table("conversations").select("id").eq("id", made).execute().data) == 1)
admin.table("conversations").delete().eq("id", made).execute()

check(
    "Ana can't answer for Ben",
    ana.table("conversation_members").update({"plan_answer": "out"}).eq("conversation_id", plan).eq("user_id", ID["ben"]).execute().data == [],
)
check(
    "Ana can answer for herself",
    len(ana.table("conversation_members").update({"plan_answer": "maybe"}).eq("conversation_id", plan).eq("user_id", ID["ana"]).execute().data) == 1,
)
admin.table("conversation_members").update({"plan_answer": "in"}).eq("conversation_id", plan).eq("user_id", ID["ana"]).execute()

print("Friends' activity")
feed = {row["user_id"] for row in ben.table("rsvps").select("user_id").in_("user_id", [ID["ana"], ID["cleo"], ID["dev"]]).execute().data}
check("Ben's feed includes his friends who share (Ana, Dev)", {ID["ana"], ID["dev"]} <= feed)
check("Ben's feed never includes Cleo (Only me)", ID["cleo"] not in feed)

print("Notifications")
from datetime import timedelta  # noqa: E402


def notes(client, key, **match):
    query = client.table("notifications").select("id,user_id,kind,actor_id,event_id,detail").eq("user_id", ID[key])
    for column, value in match.items():
        query = query.eq(column, value)
    return query.execute().data


def into(key):
    """Event ids someone is Going to or Interested in."""
    return [r["event_id"] for r in admin.table("rsvps").select("event_id").eq("user_id", ID[key]).execute().data]


check("Ana only sees her own notifications", all(n["user_id"] == ID["ana"] for n in ana.table("notifications").select("user_id").execute().data))
check("Nobody can make a notification", refused(lambda: ana.table("notifications").insert({"user_id": ID["ben"], "kind": "reminder"}).execute()))
check(
    "Nobody can mark someone else's notification read",
    ana.table("notifications").update({"read_at": datetime.now(timezone.utc).isoformat()}).eq("user_id", ID["ben"]).execute().data == [],
)

requests_before = len(notes(admin, "ana", kind="friend_request", actor_id=ID["dev"]))
dev.table("friendships").insert({"requester_id": ID["dev"], "addressee_id": ID["ana"]}).execute()
check("A friend request notifies the person asked", len(notes(admin, "ana", kind="friend_request", actor_id=ID["dev"])) == requests_before + 1)
check("...and nobody else", notes(admin, "ben", kind="friend_request", actor_id=ID["dev"]) == [])
admin.table("friendships").delete().eq("requester_id", ID["dev"]).eq("addressee_id", ID["ana"]).execute()
admin.table("notifications").delete().eq("kind", "friend_request").eq("actor_id", ID["dev"]).execute()

# Ana (Everyone) starts going to an event Ben is into but she isn't.
target = next(e for e in into("ben") if e not in into("ana"))
ana.table("rsvps").insert({"user_id": ID["ana"], "event_id": target, "status": "going"}).execute()
check("A friend going to an event you're into notifies you (Ben hears about Ana)", len(notes(admin, "ben", kind="friend_going", actor_id=ID["ana"], event_id=target)) == 1)
ana.table("rsvps").update({"status": "interested"}).eq("user_id", ID["ana"]).eq("event_id", target).execute()
ana.table("rsvps").update({"status": "going"}).eq("user_id", ID["ana"]).eq("event_id", target).execute()
check("Switching to Going again doesn't notify twice", len(notes(admin, "ben", kind="friend_going", actor_id=ID["ana"], event_id=target)) == 1)
admin.table("rsvps").delete().eq("user_id", ID["ana"]).eq("event_id", target).execute()

# Cleo (Only me) going never notifies, even her friend Ben.
shared = next(e for e in into("ben") if e not in into("cleo"))
cleo.table("rsvps").insert({"user_id": ID["cleo"], "event_id": shared, "status": "going"}).execute()
check("Cleo (Only me) going notifies no one, not even her friend Ben", notes(admin, "ben", kind="friend_going", actor_id=ID["cleo"]) == [])
admin.table("rsvps").delete().eq("user_id", ID["cleo"]).eq("event_id", shared).execute()

# Ben switches off friend_going; Dev (his friend) starts going to an event Ben is into.
ben.table("profiles").update({"notification_prefs": {"friend_going": False}}, returning=ReturnMethod.minimal).eq("id", ID["ben"]).execute()
mutual = next(e for e in into("ben") if e not in into("dev"))
dev.table("rsvps").insert({"user_id": ID["dev"], "event_id": mutual, "status": "going"}).execute()
check("A kind someone switched off isn't sent", notes(admin, "ben", kind="friend_going", actor_id=ID["dev"]) == [])
admin.table("rsvps").delete().eq("user_id", ID["dev"]).eq("event_id", mutual).execute()
ben.table("profiles").update({"notification_prefs": {}}, returning=ReturnMethod.minimal).eq("id", ID["ben"]).execute()
ana.table("profiles").update({"notification_prefs": {"reminder": False}}, returning=ReturnMethod.minimal).eq("id", ID["ben"]).execute()
ben_prefs = admin.table("profiles").select("notification_prefs").eq("id", ID["ben"]).single().execute().data["notification_prefs"]
check("People can't change someone else's settings", ben_prefs == {})

# A temporary event Ana is going to, starting in 3 hours.
now = datetime.now(timezone.utc)
temp = admin.table("events").insert({
    "title": "Rule check event", "niche": "Games", "stop": "Symphony", "line": "GL E", "walk_minutes": 1,
    "start_at": (now + timedelta(hours=3)).isoformat(), "source": "check", "source_id": str(now.timestamp()),
}).execute().data[0]["id"]
admin.table("rsvps").insert({"user_id": ID["ana"], "event_id": temp, "status": "going"}).execute()
admin.rpc("send_reminders").execute()
admin.rpc("send_reminders").execute()
check("A reminder is sent once, however often the job runs", len(notes(admin, "ana", kind="reminder", event_id=temp)) == 1)
check("...and it's the 24-hour one (the event is 3 hours away)", [n["detail"] for n in notes(admin, "ana", kind="reminder", event_id=temp)] == ["24h"])
admin.table("events").update({"change_type": "delayed", "change_new_start": (now + timedelta(hours=4)).isoformat()}).eq("id", temp).execute()
admin.table("events").update({"change_type": "delayed", "change_new_start": (now + timedelta(hours=4)).isoformat()}).eq("id", temp).execute()
check("A change notifies the people into the event, once", len(notes(admin, "ana", kind="event_changed", event_id=temp)) == 1)
admin.table("events").update({"title": "Rule check event (renamed)"}).eq("id", temp).execute()
check("Saving an event without a change notifies no one", len(notes(admin, "ana", kind="event_changed", event_id=temp)) == 1)
admin.table("events").delete().eq("id", temp).execute()

print("Posting events")
post = {
    "title": "Rule check post", "niche": "Makers", "stop": "Ruggles", "line": "OL", "walk_minutes": 2,
    "start_at": (now + timedelta(days=3)).isoformat(), "status": "pending", "source": "user",
}
check("Nobody can post as someone else", refused(lambda: ana.table("events").insert({**post, "submitted_by": ID["ben"]}).execute()))
check("Nobody can post an event as already published", refused(lambda: ana.table("events").insert({**post, "submitted_by": ID["ana"], "status": "published"}).execute()))
check("A logged-out visitor can't post", refused(lambda: visitor.table("events").insert({**post, "submitted_by": ID["ana"]}).execute()))
posted = ana.table("events").insert({**post, "submitted_by": ID["ana"]}).execute().data[0]["id"]
check("Ana can see the event she posted, waiting", len(ana.table("events").select("id").eq("id", posted).execute().data) == 1)
check("Ben can't see it before it's approved", ben.table("events").select("id").eq("id", posted).execute().data == [])
check("It isn't in Ana's own searches yet", posted not in [e["id"] for e in ana.rpc("search_events", {}).execute().data])
check("Ana (not an admin) can't approve it", refused(lambda: ana.rpc("review_event", {"event": posted, "decision": "published"}).execute()))
admin.table("profiles").update({"role": "admin"}).eq("id", ID["dev"]).execute()
dev.rpc("review_event", {"event": posted, "decision": "published"}).execute()
admin.table("profiles").update({"role": "user"}).eq("id", ID["dev"]).execute()
check("Once an admin approves it, Ben can see it", len(ben.table("events").select("id").eq("id", posted).execute().data) == 1)
check("...and Ana is told", [n["detail"] for n in notes(admin, "ana", kind="event_reviewed", event_id=posted)] == ["published"])
admin.table("events").delete().eq("id", posted).execute()

failed = results.count(False)
print(f"\n{len(results) - failed} passed, {failed} failed")
sys.exit(1 if failed else 0)
