"""Keep out events unintersting to our target audience
or events that they wont be able to and probably dont want to go to"""
import re


SKIP_WORDS = [
    # school business
    "info session", "information session", "admissions?", "open house",
    "orientation", "advising", "office hours", "tutoring", "deadline",
    "application", "registration", "commencement", "convocation",
    # careers and work
    "career fair", "employer", "recruiting", "recruitment", "coffee chat",
    "resume", "interview", "opt", "visa", "training", "professional development",
    # not for students
    "alumni", "faculty", "staff", "donors?", "board meeting", "committee",
    "dissertation", "thesis", "defense", "gala", "fundraiser",
    # academic talks for a department, not the public
    "colloqui(um|a)", "seminar", "works? in progress", "brown bag", "journal club",
    "grand rounds", "lab meeting", "rehearsal",
    # run by resident assistants, for the people living in that hall
    "ra", "residents? only",
    # services and classes, not events
    "esol", "notary", "conversation (group|circle|practice|class)", "convo practice",
    "language exchange", "homework help", "tax help", "technology classes", "age strong",
    # online only
    "webinar", "zoom", "virtual", "online",
    # for kids or seniors
    "storytime", "toddlers?", "kids", "children", "family day", "seniors",
    # ("(Older Adult)" in a title, not the library's "Older Adults"
    # audience, which is on most of its adult programs)
    "playgroup", "kidmas", r"older adults?(?=\))",
]

def skip_reason(*texts):
    text = " ".join(t for t in texts if t).lower()
    for word in SKIP_WORDS:
        if re.search(rf"\b{word}\b", text):
            return word
    return None