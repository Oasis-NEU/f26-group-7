from niches import guess_niche


def test_music():
    assert guess_niche("Jazz trio in the courtyard") == "Live music"


def test_specific_niche_wins():
    # "vinyl" (Records) is checked before "music" (Live music).
    assert guess_niche("Vinyl and music swap") == "Records"


def test_whole_words_only():
    assert guess_niche("Window display") is None


def test_plural_words_match():
    assert guess_niche("Three short films") == "Film"


def test_looks_at_every_text():
    assert guess_niche("Fall open house", "Exhibition") == "Galleries"


def test_carols_are_live_music():
    assert guess_niche("Lessons & Carols") == "Live music"


def test_dominoes_are_games():
    assert guess_niche("Domino Tournament") == "Games"
    assert guess_niche("Dominoes night") == "Games"


def test_nothing_matches():
    assert guess_niche("Graduate admissions info session") is None

def test_sports():
    assert guess_niche("Women's Ice Hockey vs UConn - Teddy Bear Toss") == "Sports"
    assert guess_niche("Men's Basketball vs. Princeton") == "Sports"
    assert guess_niche("Capoeira") == "Sports"
    assert guess_niche("Open swim", "Sports & Recreation") == "Sports"


def test_sports_before_games():
    assert guess_niche("Basketball tournament") == "Sports"
    assert guess_niche("Loretto Pool Tournament") == "Games"


def test_talks_only_when_nothing_else_fits():
    assert guess_niche("Distinguished Lecture: AI and public opinion") == "Talks"
    assert guess_niche("A Fireside Chat with a founder") == "Talks"
    # A film with a Q&A is still a film; a reading is still Books.
    assert guess_niche("Film screening and Q&A") == "Film"
    assert guess_niche("Poetry reading and panel") == "Books"


def test_workshop_is_makers_only_as_a_last_resort():
    assert guess_niche("Creative Piece Workshop") == "Makers"
    assert guess_niche("Jazz workshop") == "Live music"


def test_sales_bingo_and_crafts():
    assert guess_niche("Ceramics Winter 2026 Cup Sale") == "Markets"
    assert guess_niche("Boston Winter Bingo") == "Games"
    assert guess_niche("Make Your Own Holiday Ornament") == "Makers"
    assert guess_niche("Holiday Card Making and Cookies") == "Makers"


def test_the_title_wins_over_the_room():
    assert guess_niche("Merry & Mindful Yoga", "St. Julie Hall Dance Studio") == "Sports"
    assert guess_niche("Emmanuel Taekwondo - Beginner Class", "Dance Studio") == "Sports"
    # The room still counts when the title says nothing.
    assert guess_niche("Winter showcase", "Black Box Theatre") == "Stage"


def test_a_christmas_carol_is_a_play():
    assert guess_niche('Charles Dickens\'s "A Christmas Carol"', "Cutler Majestic Theatre") == "Stage"
    assert guess_niche("Lessons & Carols") == "Live music"


def test_history_sites_and_comedy():
    assert guess_niche("Experience The Ruckus!", "Old South Meeting House") == "Museums"
    assert guess_niche("Subhah Agarwal: Live in Boston!", "Modern Theatre") == "Stage"
    assert guess_niche("Sister's Christmas Catechism", "The Charles Playhouse") == "Stage"
