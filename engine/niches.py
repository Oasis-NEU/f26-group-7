# Guessing the niche of an event
# NATURAL LANGUAGE PROCESSING IS HARD. This is a very simple approach, and will not be perfect. It just looks for keywords in the event name and description.
# nlp coming soon tho
import re

KEYWORDS = {
    "Records": ["record store", "record fair", "record swap", "vinyl"],
    "Thrift": ["thrift", "vintage", "clothing swap"],
    "Markets": ["market", "flea", "bazaar", "vendors", "craft fair", "(cup|bake|art|plant|book) sale"],
    "Film": ["film", "movie", "screening", "cinema"],
    "Books": ["book", "author", "reading", "poetry", "zine"],
    "Galleries": ["gallery", "exhibit", "exhibition", "fine art", "art show"],
    "Museums": ["museum", "historic site", "old state house", "meeting house", "freedom trail"],
    # Before Games, so "basketball tournament" is Sports.
    "Sports": [
        "athletics", "basketball", "hockey", "soccer", "volleyball", "lacrosse", "softball",
        "baseball", "football", "track and field", "swim meet", "rowing", "fencing",
        "capoeira", "sports? (and|&) recreation", "yoga", "taekwondo", "martial arts",
        "pilates", "zumba",
    ],
    "Games": ["board game", "game night", "trivia", "chess", "puzzle", "dominoe?", "bingo", "tournament"],
    "Makers": [
        "crafts?", "maker", "diy", "printmaking", "sewing", "knitting", "pottery",
        "ornament", "card making",
    ],
    "Live music": ["music", "concert", "jazz", "band", "dj", "orchestra", "choir", "recital", "(?<!christmas )carol"],
    "Stage": ["theat(re|er)", "comedy", "comedian", "stand-?up", "improv", "dance", "musical", "opera", "play", "playhouse", "ballet", "nutcracker"],
    "Outdoors": ["outdoor", "garden", "hike", "walking tour", "bird"],
    "Third spots": ["co-?working", "study hall", "open studio", "drop-in"],
}

# Tried only when nothing above matches, so a "film screening and Q&A" is
# Film and a "jazz workshop" is Live music.
LAST_RESORT = {
    "Talks": [
        "lecture", "talk", "panel", "symposium", "fireside chat", "in conversation",
        "conversation with", "q ?& ?a", "speaker series", "keynote",
    ],
    "Makers": ["workshop"],
}

def guess_niche(*texts):
    """Return the first niche whose words appear in the texts, trying each
    text in turn (the title first).
 
    Words must match whole (so "play" doesn't match "display").
    Returns None if nothing matches; the engine skips those events.
    """
    # *texts means "take any # of strings"
    # One text at a time, in the order given (the title first), so the
    # title wins: "Yoga" in a dance studio is Sports, not Stage.
    for text in (t.lower() for t in texts if t):
        for keywords in (KEYWORDS, LAST_RESORT):
            for niche, words in keywords.items():
                for word in words:
                    if re.search(rf"\b{word}s?\b", text):
                        return niche
    return None

