"""Sample matches, for looking around before installing anything. All invented."""
import datetime
import json
import os
import random

LIST = [("sv6_128", "Dreepy", 4, "Pokemon"), ("sv6_129", "Drakloak", 4, "Pokemon"), ("sv6_130", "Dragapult ex", 3, "Pokemon"),
        ("sv8-5_35", "Duskull", 2, "Pokemon"), ("sv8-5_37", "Dusknoir", 1, "Pokemon"), ("sv8-5_4", "Budew", 1, "Pokemon"),
        ("sv5_144", "Buddy-Buddy Poffin", 4, "Item"), ("sv1_196", "Ultra Ball", 3, "Item"), ("sv1_191", "Rare Candy", 2, "Item"),
        ("sv6-5_61", "Night Stretcher", 2, "Item"), ("me1_114", "Boss's Orders", 3, "Supporter"), ("me1_119", "Lillie's Determination", 4, "Supporter"),
        ("sv2_185", "Iono", 2, "Supporter"), ("sv10_178", "Team Rocket's Watchtower", 2, "Stadium"),
        ("sve_5", "Basic Psychic Energy", 4, "Energy"), ("sve_2", "Basic Fire Energy", 3, "Energy")]
FIELD = {  # opponent: basic, evolution, attack, chance of a win, share of the field
    "Gardevoir ex": (("sv1_84", "Ralts"), ("sv1_86", "Gardevoir ex"), "Miracle Force", .42, 5),
    "Gholdengo ex": (("sv4_138", "Gimmighoul"), ("sv4_139", "Gholdengo ex"), "Make It Rain", .55, 5),
    "Charizard ex": (("sv3-5_4", "Charmander"), ("sv3_125", "Charizard ex"), "Burning Darkness", .64, 4),
    "Dragapult ex": (("sv6_128", "Dreepy"), ("sv6_130", "Dragapult ex"), "Phantom Dive", .5, 4),
    "Grimmsnarl ex": (("sv10_134", "Impidimp"), ("sv10_136", "Grimmsnarl ex"), "Shadow Bullet", .38, 3),
    "Joltik": (("sv7_50", "Joltik"), ("sv7_51", "Galvantula ex"), "Fulgurite", .6, 1),
    None: (("sv8-5_4", "Budew"), None, "", .8, 1)}
NAMES = ["Marrow", "tinlid", "Oskar_P", "KitsuneRow", "benched99", "Halcyon", "PaleMoss", "rudderless", "Vesper", "nineof60"]


def write(folder):
    rng = random.Random(11)
    os.makedirs(os.path.join(folder, "battlelogs"))
    now = datetime.datetime.now(datetime.timezone.utc)
    events, points, when = [], 212, now - datetime.timedelta(days=24)
    for n in range(74):
        when += datetime.timedelta(minutes=rng.randint(9, 22) if rng.random() < .75 else rng.randint(700, 2000))
        if when > now:
            break
        them = rng.choice(NAMES)
        kind = rng.choices(list(FIELD), [f[4] for f in FIELD.values()])[0]
        basic, evo, attack, odds, _ = FIELD[kind]
        won = rng.random() < odds + (n > 40) * .05
        first = rng.random() < .5
        cards = [list(c) for c in LIST]
        if n > 25:
            cards[12][2], cards[7][2] = 1, 4
        if n > 48:
            cards[5][2], cards[13][2] = 2, 1
        mid = "demo:%03d" % n
        log = ["Setup", "Ash won the coin toss.", "Ash decided to go %s." % ("first" if first else "second"),
               "Ash played (sv6_128) Dreepy to the Active Spot.",
               "%s played (%s) %s to the Active Spot." % ((them,) + basic), ""]
        a = b = 0
        short = kind is None or rng.random() < .16
        for t in range(3 if short else 22):
            mine = (t % 2 == 0) == first
            who = "Ash" if mine else them
            log += ["%s's Turn" % who, "%s drew a card." % who]
            if not mine and t < 6:
                log += ["%s played (sv5_144) Buddy-Buddy Poffin." % who, "- %s drew 2 cards and played them to the Bench." % who,
                        "   - (%s) %s, (%s) %s" % (basic * 2)]
            if not mine and evo and t in (2, 3, 4):
                log.append("%s evolved (%s) %s to (%s) %s on the Bench." % ((who,) + basic + evo))
            swing = rng.random() < (.78 if mine == won else .42)
            if t > 2 and swing and not short:
                take = rng.choice((1, 1, 2, 2))
                if mine:
                    a = min(6, a + take)
                    log.append("Ash's (sv6_130) Dragapult ex used Phantom Dive on %s's (%s) %s for 200 damage." % ((them,) + basic))
                    log.append("%s's (%s) %s was Knocked Out!" % ((them,) + basic))
                else:
                    b = min(6, b + take)
                    log.append("%s's (%s) %s used %s on Ash's (sv6_129) Drakloak for 190 damage." % ((who,) + evo + (attack,)))
                    log.append("Ash's (sv6_129) Drakloak was Knocked Out!")
                got = a if mine else b
                log.append("%s took %s." % (who, "all of their Prize cards" if got == 6 else "a Prize card" if take == 1 else "2 Prize cards"))
            log.append("")
            if a == 6 or b == 6:
                break
        if a == 6 or b == 6:
            won = a == 6
        log.append("All Prize cards taken." if 6 in (a, b) else "%s conceded." % (them if won else "Ash"))
        path = os.path.join(folder, "battlelogs", mid.replace(":", "_") + ".txt")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(log))
        stamp = lambda d: d.strftime("%Y-%m-%dT%H:%M:%S.000Z")          # noqa: E731
        length = rng.randint(200, 1100)
        gain = (13 if rng.random() < .3 else 10) if won else -8
        queue = "Ranked" if rng.random() < .9 else "Casual"
        events.append({"event_type": "match_start", "timestamp": stamp(when), "match_id": mid, "game_mode": "Standard", "gameplay_type": queue,
                       "my_display_name": "Ash", "my_exp": points, "my_deck": "Dragapult", "my_decklist": json.dumps(cards),
                       "opponent_display_name": them, "opponent_exp": points + rng.randint(-60, 60)})
        when += datetime.timedelta(seconds=length)
        events.append({"event_type": "match_end", "timestamp": stamp(when), "match_id": mid, "result": "win" if won else "loss",
                       "duration_ms": length * 1000, "battle_log": path})
        if queue == "Ranked":
            points = max(0, points + gain)
            events.append({"event_type": "season_rank", "timestamp": stamp(when + datetime.timedelta(seconds=4)), "match_id": mid,
                           "exp": points, "previous_match_exp_delta": gain, "season": 54})
    with open(os.path.join(folder, "events.jsonl"), "w", encoding="utf-8") as fh:
        fh.writelines(json.dumps(e) + "\n" for e in events)
