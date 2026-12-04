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

# Dev's request earlier in this run already told Ana; a request tells
# someone at most once a day (0019), so start from none.
admin.table("notifications").delete().eq("kind", "friend_request").eq("actor_id", ID["dev"]).execute()
dev.table("friendships").insert({"requester_id": ID["dev"], "addressee_id": ID["ana"]}).execute()
check("A friend request notifies the person asked", len(notes(admin, "ana", kind="friend_request", actor_id=ID["dev"])) == 1)
check("...and nobody else", notes(admin, "ben", kind="friend_request", actor_id=ID["dev"]) == [])
dev.table("friendships").delete().eq("requester_id", ID["dev"]).eq("addressee_id", ID["ana"]).execute()
dev.table("friendships").insert({"requester_id": ID["dev"], "addressee_id": ID["ana"]}).execute()
check("Cancelling and asking again the same day doesn't notify again", len(notes(admin, "ana", kind="friend_request", actor_id=ID["dev"])) == 1)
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
admin.table("notifications").delete().eq("kind", "friend_going").eq("actor_id", ID["ana"]).eq("event_id", target).execute()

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
check("Dev (the sample admin) can see it, waiting", len(dev.table("events").select("id").eq("id", posted).execute().data) == 1)
dev.rpc("review_event", {"event": posted, "decision": "published"}).execute()
check("Once an admin approves it, Ben can see it", len(ben.table("events").select("id").eq("id", posted).execute().data) == 1)
check("...and Ana is told", [n["detail"] for n in notes(admin, "ana", kind="event_reviewed", event_id=posted)] == ["published"])
admin.table("events").delete().eq("id", posted).execute()

print("Admins")
run_row = admin.table("engine_runs").insert({"source": "check", "started_at": now.isoformat(), "dry_run": True}).execute().data[0]["id"]
check("Ana (not an admin) can't read engine runs", nothing(lambda: ana.table("engine_runs").select("id").eq("id", run_row).execute()))
check("Dev (an admin) can", len(dev.table("engine_runs").select("id").eq("id", run_row).execute().data) == 1)
check("Not even an admin can write them (only the engine)", refused(lambda: dev.table("engine_runs").insert({"source": "x", "started_at": now.isoformat()}).execute()))
admin.table("engine_runs").delete().eq("id", run_row).execute()
check("Only Dev is an admin", ana.rpc("is_admin").execute().data is False and dev.rpc("is_admin").execute().data is True)

print("Reports")
temp = admin.table("events").insert({
    "title": "Rule check report", "niche": "Games", "stop": "Symphony", "line": "GL E", "walk_minutes": 1,
    "start_at": (now + timedelta(days=2)).isoformat(), "source": "check", "source_id": f"r{now.timestamp()}",
}).execute().data[0]["id"]
report_of = {"kind": "event", "event_id": temp, "reason": "misleading"}
check("Nobody can report as someone else", refused(lambda: ana.table("reports").insert({**report_of, "reporter_id": ID["ben"]}).execute()))
check(
    "Nobody can file a report as already handled",
    refused(lambda: ana.table("reports").insert({**report_of, "reporter_id": ID["ana"], "status": "dismissed"}).execute()),
)
ana.table("reports").insert({**report_of, "reporter_id": ID["ana"]}, returning=ReturnMethod.minimal).execute()
mine = ana.table("reports").select("id,status").eq("event_id", temp).execute().data
check("Ana can read her own report", len(mine) == 1 and mine[0]["status"] == "open")
report = mine[0]["id"]
check("Ben can't read Ana's report", nothing(lambda: ben.table("reports").select("id").eq("id", report).execute()))
check("Dev (an admin) can", len(dev.table("reports").select("id").eq("id", report).execute().data) == 1)
check("Ana can't change her report's status", nothing(lambda: ana.table("reports").update({"status": "dismissed"}).eq("id", report).execute()))
check("Ana (not an admin) can't handle reports", refused(lambda: ana.rpc("handle_report", {"report": report, "action": "dismiss"}).execute()))
group_message = admin.table("messages").select("id,body").eq("conversation_id", CHATS["group"]).limit(1).execute().data[0]
message_report = {"kind": "message", "message_id": group_message["id"], "reason": "harassment"}
check(
    "Cleo can't report a message in a chat she isn't in",
    refused(lambda: cleo.table("reports").insert({**message_report, "reporter_id": ID["cleo"]}).execute()),
)
ana.table("reports").insert({**message_report, "reporter_id": ID["ana"]}, returning=ReturnMethod.minimal).execute()
kept = admin.table("reports").select("id,message_body").eq("message_id", group_message["id"]).eq("reporter_id", ID["ana"]).execute().data
check("A reported message's words are kept for admins", [r["message_body"] for r in kept] == [group_message["body"]])
dev.rpc("handle_report", {"report": kept[0]["id"], "action": "dismiss"}).execute()
check("Dev can dismiss a report", admin.table("reports").select("status").eq("id", kept[0]["id"]).single().execute().data["status"] == "dismissed")
dev.rpc("handle_report", {"report": report, "action": "take_down"}).execute()
check("Taking down a reported event hides it", ben.table("events").select("id").eq("id", temp).execute().data == [])
check("...and marks the report handled", admin.table("reports").select("status,handled_by").eq("id", report).single().execute().data == {"status": "actioned", "handled_by": ID["dev"]})
admin.table("reports").delete().in_("id", [report, kept[0]["id"]]).execute()
admin.table("events").delete().eq("id", temp).execute()

print("Blocking")
latest = admin.table("notifications").select("id").order("id", desc=True).limit(1).execute().data
notes_before = latest[0]["id"] if latest else 0
check("Nobody can block as someone else", refused(lambda: ana.table("blocks").insert({"blocker_id": ID["ben"], "blocked_id": ID["cleo"]}).execute()))
ana.table("blocks").insert({"blocker_id": ID["ana"], "blocked_id": ID["ben"]}, returning=ReturnMethod.minimal).execute()
check("Ana can see who she blocked", [r["blocked_id"] for r in ana.table("blocks").select("blocked_id").execute().data] == [ID["ben"]])
check("Ben can't tell he's blocked", ben.table("blocks").select("*").execute().data == [])
check("Blocking ends the friendship", nothing(lambda: admin.table("friendships").select("*").eq("requester_id", ID["ana"]).eq("addressee_id", ID["ben"]).execute()))
check("Ben can't send Ana a request", refused(lambda: ben.table("friendships").insert({"requester_id": ID["ben"], "addressee_id": ID["ana"]}).execute()))
check("...nor Ana him", refused(lambda: ana.table("friendships").insert({"requester_id": ID["ana"], "addressee_id": ID["ben"]}).execute()))
check("Ben doesn't find Ana in search", ben.rpc("search_people", {"words": "sample_ana"}).execute().data == [])
check("...but Cleo does", [p["username"] for p in cleo.rpc("search_people", {"words": "sample_ana"}).execute().data] == ["sample_ana"])
check("Ana isn't suggested to Ben", ID["ana"] not in [p["id"] for p in ben.rpc("friend_suggestions").execute().data])
# Even friends again (only the dashboard could do this), the block wins.
admin.table("friendships").insert({"requester_id": ID["ana"], "addressee_id": ID["ben"], "status": "accepted"}).execute()
check("Ben can't read Ana's RSVPs, though hers are Everyone", rsvps_of(ben, "ana") == [])
check(
    "Ben can't message Ana one-to-one",
    refused(lambda: ben.table("messages").insert({"conversation_id": CHATS["direct"], "sender_id": ID["ben"], "body": "Rule check"}).execute()),
)
group_note = ben.table("messages").insert({"conversation_id": CHATS["group"], "sender_id": ID["ben"], "body": "Rule check"}).execute().data
check("Group chats they're both in carry on", len(group_note) == 1)
admin.table("messages").delete().eq("id", group_note[0]["id"]).execute()
target = next(e for e in into("ben") if e not in into("ana"))
told_before = len(notes(admin, "ben", kind="friend_going", actor_id=ID["ana"], event_id=target))
ana.table("rsvps").insert({"user_id": ID["ana"], "event_id": target, "status": "going"}).execute()
check(
    "Ben isn't told when Ana's going to something he's into",
    len(notes(admin, "ben", kind="friend_going", actor_id=ID["ana"], event_id=target)) == told_before,
)
admin.table("rsvps").delete().eq("user_id", ID["ana"]).eq("event_id", target).execute()
admin.table("friendships").delete().eq("requester_id", ID["ana"]).eq("addressee_id", ID["ben"]).execute()
check("Ben can't remove Ana's block", nothing(lambda: ben.table("blocks").delete().eq("blocker_id", ID["ana"]).execute()))
ana.table("blocks").delete().eq("blocked_id", ID["ben"]).execute()
check("Ana can unblock him", admin.table("blocks").select("*").eq("blocker_id", ID["ana"]).execute().data == [])
check("Unblocking doesn't make them friends again", nothing(lambda: admin.table("friendships").select("*").eq("requester_id", ID["ana"]).eq("addressee_id", ID["ben"]).execute()))
# Put the sample friendship back, without the notifications it made.
admin.table("friendships").insert({"requester_id": ID["ana"], "addressee_id": ID["ben"], "status": "accepted"}).execute()
admin.table("notifications").delete().gt("id", notes_before).in_("user_id", [ID["ana"], ID["ben"]]).execute()

print("Trending and search")
trending = visitor.rpc("trending_events", {"days": 30}).execute().data
check("Anyone can see what's trending", isinstance(trending, list) and len(trending) > 0)
check("...as counts only, never who", all(set(row) == {"event_id", "going", "recent_rsvps", "recent_saves", "recent_shares"} for row in trending))
check("A logged-out visitor can't search people", nothing(lambda: visitor.rpc("search_people", {"words": "sample"}).execute()))
found = [p["username"] for p in ana.rpc("search_people", {"words": "sample"}).execute().data]
check("Search leaves you out", "sample_ana" not in found and "sample_ben" in found)
check("Search shows only public details", set(ana.rpc("search_people", {"words": "sample_ben"}).execute().data[0]) == {"id", "username", "display_name", "avatar_url", "bio", "school", "favorite_niches"})

print("Profiles")
check("Nobody can make themselves an admin", refused(lambda: ana.table("profiles").update({"role": "admin"}, returning=ReturnMethod.minimal).eq("id", ID["ana"]).execute()))
ana.table("profiles").update({"bio": "Rule check"}, returning=ReturnMethod.minimal).eq("id", ID["ben"]).execute()
check("Nobody can change someone else's profile", admin.table("profiles").select("bio").eq("id", ID["ben"]).single().execute().data["bio"] != "Rule check")
for column in ("home_stop", "privacy", "role", "notification_prefs"):
    check(f"Others can't read someone's {column}", refused(lambda: ana.table("profiles").select(column).eq("id", ID["ben"]).execute()))
check("A logged-out visitor can't read anyone's home stop", refused(lambda: visitor.table("profiles").select("home_stop").execute()))
check("Profiles can't be added or deleted from the site", refused(lambda: ana.table("profiles").insert({"id": ID["ana"]}).execute()) and nothing(lambda: ana.table("profiles").delete().eq("id", ID["ana"]).execute()))

print("Changing events")
published = admin.table("events").select("id,going,title").eq("status", "published").limit(1).single().execute().data
check("Nobody can change an event's going count", nothing(lambda: ana.table("events").update({"going": 999}).eq("id", published["id"]).execute()))
check("Nobody can edit an event", nothing(lambda: ana.table("events").update({"title": "Rule check"}).eq("id", published["id"]).execute()))
check("Nobody can delete an event", nothing(lambda: ana.table("events").delete().eq("id", published["id"]).execute()))
check("...it's unchanged", admin.table("events").select("id,going,title").eq("id", published["id"]).single().execute().data == published)
mine = ana.table("events").insert({**post, "submitted_by": ID["ana"]}).execute().data[0]["id"]
refused(lambda: ana.table("events").update({"status": "published"}).eq("id", mine).execute())  # tries; the check is below
check("A poster can't approve their own post", admin.table("events").select("status").eq("id", mine).single().execute().data["status"] == "pending")
admin.table("events").delete().eq("id", mine).execute()

print("Changing messages and RSVPs")
said = ana.table("messages").insert({"conversation_id": CHATS["group"], "sender_id": ID["ana"], "body": "Rule check"}).execute().data[0]["id"]
check("Nobody can edit a message, even their own", nothing(lambda: ana.table("messages").update({"body": "Edited"}).eq("id", said).execute()))
check("Nobody can delete a message, even their own", nothing(lambda: ana.table("messages").delete().eq("id", said).execute()))
check("...it's unchanged", admin.table("messages").select("body").eq("id", said).single().execute().data["body"] == "Rule check")
admin.table("messages").delete().eq("id", said).execute()
check("Nobody can RSVP as someone else", refused(lambda: ana.table("rsvps").insert({"user_id": ID["ben"], "event_id": published["id"], "status": "going"}).execute()))
check("Nobody can save as someone else", refused(lambda: ana.table("saves").insert({"user_id": ID["ben"], "event_id": published["id"]}).execute()))

print("Photos")
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000" "1f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c00000000049454e44ae426082")
check(
    "Nobody can upload into someone else's photo folder",
    refused(lambda: ana.storage.from_("avatars").upload(f"{ID['ben']}/rule-check.png", PNG, {"content-type": "image/png"})),
)
check(
    "A logged-out visitor can't upload",
    refused(lambda: visitor.storage.from_("avatars").upload(f"{ID['ana']}/rule-check.png", PNG, {"content-type": "image/png"})),
)
ana.storage.from_("avatars").upload(f"{ID['ana']}/rule-check.png", PNG, {"content-type": "image/png", "upsert": "true"})
check("Nobody can delete someone else's photo", ben.storage.from_("avatars").remove([f"{ID['ana']}/rule-check.png"]) == [])
check("...but you can delete your own", len(ana.storage.from_("avatars").remove([f"{ID['ana']}/rule-check.png"])) == 1)

print("Hidden")
check("Nobody can read the migration log", nothing(lambda: ana.table("schema_migrations").select("*").execute()))
for name, args in (
    ("notify", {"person": ID["ben"], "kind": "reminder"}),
    ("send_reminders", {}),
    ("is_blocked", {"a": ID["ben"], "b": ID["cleo"]}),
    ("rate_limit", {}),
    ("after_block", {}),
):
    check(f"Nobody can call {name}()", refused(lambda: ana.rpc(name, args).execute()))

print("Rate limits")
sent, slowed = [], None
for n in range(25):
    try:
        sent.append(dev.table("messages").insert({"conversation_id": CHATS["group"], "sender_id": ID["dev"], "body": f"Rule check {n}"}).execute().data[0]["id"])
    except Exception as error:  # noqa: BLE001
        slowed = error
        break
check("The 21st message in a minute is refused", len(sent) <= 20 and slowed is not None)
check("...with a friendly reason", slowed is not None and "Slow down" in str(slowed))
admin.table("messages").delete().in_("id", sent).execute()

print("Acting on reports (0019)")
rude = ben.table("messages").insert({"conversation_id": CHATS["group"], "sender_id": ID["ben"], "body": "Rule check: rude"}).execute().data[0]["id"]
ana.table("reports").insert(
    {"kind": "message", "message_id": rude, "reason": "harassment", "reporter_id": ID["ana"]}, returning=ReturnMethod.minimal
).execute()
filed = admin.table("reports").select("id,message_sender_id").eq("message_id", rude).single().execute().data
check("A reported message remembers who sent it", filed["message_sender_id"] == ID["ben"])
check("A message report can't be 'taken down' (that's for events)", refused(lambda: dev.rpc("handle_report", {"report": filed["id"], "action": "take_down"}).execute()))
check("Ana (not an admin) can't delete it", refused(lambda: ana.rpc("handle_report", {"report": filed["id"], "action": "delete_message"}).execute()))
dev.rpc("handle_report", {"report": filed["id"], "action": "delete_message"}).execute()
check("Dev (an admin) can delete a reported message", admin.table("messages").select("id").eq("id", rude).execute().data == [])
check(
    "...and the report stays, closed, with its words",
    admin.table("reports").select("status,message_body").eq("id", filed["id"]).single().execute().data
    == {"status": "actioned", "message_body": "Rule check: rude"},
)
admin.table("reports").delete().eq("id", filed["id"]).execute()

print("Friend-request spam and suspensions (0019)")
import secrets  # noqa: E402

spare = {"email": f"rule-check-{secrets.token_hex(4)}@example.com", "password": secrets.token_urlsafe(18)}
spare_id = admin.auth.admin.create_user({**spare, "email_confirm": True}).user.id
admin.table("profiles").update({"username": f"rule_check_{secrets.token_hex(3)}", "onboarded_at": now.isoformat()}).eq("id", spare_id).execute()
spammer = create_client(URL, PUBLIC_KEY)
spammer.auth.sign_in_with_password(spare)

print("Sample people are hidden (0020)")
check("A real person can't find sample people", spammer.rpc("search_people", {"words": "sample"}).execute().data == [])
check("...or read their profiles", spammer.table("profiles").select("id").in_("id", list(ID.values())).execute().data == [])
check("...or have them suggested", all(p["id"] not in ID.values() for p in spammer.rpc("friend_suggestions").execute().data))
check("A logged-out visitor can't read them either", visitor.table("profiles").select("id").in_("id", list(ID.values())).execute().data == [])
check("Sample people still see each other", len(ana.table("profiles").select("id").in_("id", list(ID.values())).execute().data) == len(ID))
check("Nobody can mark themselves a sample", refused(lambda: spammer.table("profiles").update({"is_sample": True}, returning=ReturnMethod.minimal).eq("id", spare_id).execute()))
attempts, stopped = 0, None
for _ in range(31):
    try:
        spammer.table("friendships").insert({"requester_id": spare_id, "addressee_id": ID["cleo"]}).execute()
    except Exception as error:  # noqa: BLE001
        stopped = error
        break
    attempts += 1
    spammer.table("friendships").delete().eq("requester_id", spare_id).execute()
check("Sending, cancelling and sending again still hits the limit (30 a day)", attempts == 30 and "Slow down" in str(stopped))
check(
    "...and Cleo was told only once",
    len(admin.table("notifications").select("id").eq("user_id", ID["cleo"]).eq("actor_id", spare_id).execute().data) == 1,
)
check("Nobody can read the attempts", nothing(lambda: ana.table("friend_request_attempts").select("*").execute()))

ana.table("reports").insert({"kind": "person", "person_id": spare_id, "reason": "spam", "reporter_id": ID["ana"]}, returning=ReturnMethod.minimal).execute()
spam_report = admin.table("reports").select("id").eq("person_id", spare_id).single().execute().data["id"]
check("Ana (not an admin) can't suspend anyone", refused(lambda: ana.rpc("handle_report", {"report": spam_report, "action": "suspend"}).execute()))
dev.rpc("handle_report", {"report": spam_report, "action": "suspend"}).execute()
check("Dev (an admin) can suspend a reported person", admin.table("profiles").select("banned_at").eq("id", spare_id).single().execute().data["banned_at"] is not None)
check("They can see they're suspended", spammer.rpc("my_profile").execute().data[0]["banned_at"] is not None)
check("Nobody else can see who's suspended", refused(lambda: ana.table("profiles").select("banned_at").eq("id", spare_id).execute()))
check("A suspended person can't post an event", refused(lambda: spammer.table("events").insert({**post, "submitted_by": spare_id}).execute()))
check("...send a friend request", refused(lambda: spammer.table("friendships").insert({"requester_id": spare_id, "addressee_id": ID["dev"]}).execute()))
check("...file a report", refused(lambda: spammer.table("reports").insert({"kind": "person", "person_id": ID["ana"], "reason": "spam", "reporter_id": spare_id}).execute()))
check(
    "...or change their profile",
    refused(lambda: spammer.table("profiles").update({"bio": "Rule check"}, returning=ReturnMethod.minimal).eq("id", spare_id).execute()),
)
check(
    "...and can't unsuspend themselves",
    refused(lambda: spammer.table("profiles").update({"banned_at": None}, returning=ReturnMethod.minimal).eq("id", spare_id).execute()),
)
admin.auth.admin.delete_user(spare_id)  # its requests, attempts, report and notices go with it

print("Limits the database enforces (0019)")
check(
    "An event link can't be javascript: (even from the engine's key)",
    refused(lambda: admin.table("events").insert({
        "title": "Rule check link", "niche": "Games", "stop": "Symphony", "line": "GL E", "walk_minutes": 1,
        "start_at": (now + timedelta(days=2)).isoformat(), "source": "check", "source_id": f"l{now.timestamp()}",
        "source_url": "javascript:alert(1)",
    }).execute()),
)
check("A posted event's title can't be longer than the form allows", refused(lambda: ana.table("events").insert({**post, "title": "x" * 121, "submitted_by": ID["ana"]}).execute()))
check(
    "A profile photo can't be a link to somewhere else",
    refused(lambda: ana.table("profiles").update({"avatar_url": "https://example.com/pixel.png"}, returning=ReturnMethod.minimal).eq("id", ID["ana"]).execute()),
)
check(
    "...or someone else's photo",
    refused(lambda: ana.table("profiles").update(
        {"avatar_url": f"{URL.rstrip('/')}/storage/v1/object/public/avatars/{ID['ben']}/avatar"}, returning=ReturnMethod.minimal
    ).eq("id", ID["ana"]).execute()),
)
photo_before = admin.table("profiles").select("avatar_url").eq("id", ID["ana"]).single().execute().data["avatar_url"]
own = f"{URL.rstrip('/')}/storage/v1/object/public/avatars/{ID['ana']}/avatar?v=1"
check(
    "...but your own upload is fine",
    not refused(lambda: ana.table("profiles").update({"avatar_url": own}, returning=ReturnMethod.minimal).eq("id", ID["ana"]).execute()),
)
admin.table("profiles").update({"avatar_url": photo_before}).eq("id", ID["ana"]).execute()

print("Deleting your account")
import secrets  # noqa: E402

check("A logged-out visitor can't delete anything", refused(lambda: visitor.rpc("delete_my_account").execute()))
throwaway = {"email": f"rule-check-{secrets.token_hex(4)}@example.com", "password": secrets.token_urlsafe(18)}
made = admin.auth.admin.create_user({**throwaway, "email_confirm": True}).user
admin.table("profiles").update({"username": f"rule_check_{secrets.token_hex(3)}", "onboarded_at": now.isoformat()}).eq("id", made.id).execute()
gone_soon = create_client(URL, PUBLIC_KEY)
gone_soon.auth.sign_in_with_password(throwaway)
gone_soon.table("saves").insert({"user_id": made.id, "event_id": published["id"]}).execute()
gone_soon.table("friendships").insert({"requester_id": made.id, "addressee_id": ID["cleo"]}).execute()
gone_soon.rpc("delete_my_account").execute()
check("Deleting your account deletes it", all(u.id != made.id for u in admin.auth.admin.list_users()))
check("...and your profile, saves and requests", all(
    admin.table(table).select("*").eq(column, made.id).execute().data == []
    for table, column in (("profiles", "id"), ("saves", "user_id"), ("friendships", "requester_id"))
))
check("...and leaves everyone else alone", len(admin.table("profiles").select("id").in_("id", list(ID.values())).execute().data) == len(ID))
# (The request's notice to Cleo went with the account: it points at it.)

failed = results.count(False)
print(f"\n{len(results) - failed} passed, {failed} failed")
sys.exit(1 if failed else 0)
