"""Write pipeline/scribble/seed/actions-library.json: the Great Reset's custom actions (schema CustomAction).
Run (project venv): python scripts/build_actions_seed.py
Arms are 4 numbers: camera = (left upper, left forearm, right upper, right forearm), mirror pairs (-u,-f / u,f);
side = (back upper, back forearm, front upper, front forearm), forearms 0..180 bending forward.
Six old actions (drawn by hand, in stories) are copied verbatim from the pre-reset backup so existing casts and stories
keep their exact motion; the rest is new. Built-in action names (salute, push, sit, point, ...) can't be ids."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline.scribble.schemas import ActionLibrary  # noqa: E402

BACKUP = ROOT / "library/_backups/great-reset-2026-11-29/actions.json"
KEEP = ["raise-trident", "attack-with-spears", "kneel-and-pick", "hug", "drink-water", "mr-beast-dance"]
USE = {"raise-trident": "a god or king raises a trident or staff overhead: Neptune rising, a ruler claiming power",
       "attack-with-spears": "a soldier lunges and jabs forward with a spear in a charge (aim it at a target)",
       "mr-beast-dance": "a goofy, energetic arms-up dance: a celebration, a hype moment, a giveaway"}
CAM, SIDE = "camera", "side"
R = (-16, 0, 16, 0)       # camera arms at rest
RS = (-14, 15, 16, 20)    # side arms at rest


def k(t, a=None, l=None, kn=None, lean=0, ease=None, snap=False):
    o = {"t": t}
    if a is not None:
        o["arms"] = [[a[0], a[1]], [a[2], a[3]]]
    if l is not None:
        o["legs"] = list(l)
    if kn is not None:
        o["knees"] = list(kn)
    if lean:
        o["lean"] = lean
    if ease:
        o["ease"] = ease
    if snap:
        o["snap"] = True
    return o


def act(id, name, use, dur, keys, loop=True, facing=CAM, move=0.0):
    return {"id": id, "name": name, "use_for": use, "duration": dur, "loop": loop, "facing": facing, "move": move, "keys": keys}


def cyc(n, f, t0=0.0):
    """n evenly spaced keys over a loop from f(i)"""
    return [{**f(i), "t": round(t0 + i / n, 4)} for i in range(n)]


A = []
# ---------------------------------------------------------------- reaction micro-actions (the Check relies on these ids)
A += [
    act("shock-jump", "Shock Jump", "a character is startled: a flinch, then arms fly up; for a jump scare or a sudden reveal (pair with @face surprised or shocked)", 0.8, [
        k(0, R, (-6, 6), (0, 0)),
        k(0.08, (-24, 38, 24, -38), (-8, 8), (52, 52), 6),
        k(0.24, (-152, -12, 152, 12), (-4, 4), (0, 0), -9, "back-out", True),
        k(0.5, (-124, -26, 124, 26), (-8, 8), (12, 12), -5),
        k(1, (-120, -30, 120, 30), (-8, 8), (14, 14), -4)], loop=False),
    act("double-take", "Double Take", "a character glances at something, then whips back in disbelief: the second look lands the joke (pair with @face surprised or shocked)", 1.3, [
        k(0, R, (-6, 6), (0, 0)),
        k(0.14, (-20, 0, 20, 0), None, None, 6),
        k(0.3, (-14, 0, 14, 0), None, None, 1),
        k(0.38, (-14, 0, 14, 0), None, None, 1),
        k(0.52, (-72, -30, 72, 30), (-10, 10), (22, 22), -15, "back-out"),
        k(0.8, (-124, -24, 124, 24), (-12, 12), (12, 12), -11),
        k(1, (-124, -24, 124, 24), (-12, 12), (12, 12), -11)], loop=False),
    act("facepalm", "Facepalm", "a character is exasperated by someone's stupidity: a hand slaps the face, the head bows and it is held (pair with @face facepalm_ready)", 1.4, [
        k(0, R, (-6, 6), (0, 0)),
        k(0.3, (-16, 0, 100, 40), None, None, 3),
        k(0.45, (-16, 0, 152, 64), (-6, 6), (0, 0), 8, "back-out"),
        k(0.75, (-12, 6, 152, 64), (-6, 6), (8, 8), 12),
        k(1, (-12, 6, 152, 64), (-6, 6), (10, 10), 13)], loop=False),
    act("sigh-slump", "Sigh Slump", "a character deflates with a long sigh: bad news, defeat, giving up; shoulders drop, knees sag and the pose is held", 1.6, [
        k(0, R, (-6, 6), (0, 0)),
        k(0.25, (-32, 0, 32, 0), (-6, 6), (0, 0), -4),
        k(0.65, (-4, 0, 4, 0), (-8, 8), (36, 36), 10),
        k(1, (-2, 0, 2, 0), (-8, 8), (40, 40), 12)], loop=False),
    act("smug-nod", "Smug Nod", "a character is pleased with themselves: hand on hip, leaning back and nodding slowly (pair with @face smug)", 1.8, [
        k(0, (-42, 98, 16, 0), (-8, 8), (0, 8), -4),
        k(0.25, (-42, 98, 16, 0), (-8, 8), (0, 8), -10),
        k(0.5, (-42, 98, 16, 0), (-8, 8), (0, 8), -4),
        k(0.75, (-42, 98, 16, 0), (-8, 8), (0, 8), -10)]),
    act("nervous-fidget", "Nervous Fidget", "a character squirms, wrings their hands and shifts their weight while worried, guilty or caught out (pair with @face worried)", 1.4, [
        k(0, (-20, 62, 20, -62), (-8, 6), (6, 0), 2),
        k(0.25, (-26, 74, 26, -74), (-6, 6), (0, 0), -1),
        k(0.5, (-20, 58, 20, -58), (-6, 8), (0, 6), -2),
        k(0.75, (-26, 70, 26, -70), (-6, 6), (0, 0), 1)]),
    act("lean-in", "Lean In", "a character leans toward someone to listen closely, whisper or take a secret; holds the lean", 0.9, [
        k(0, RS, (-8, 8), (0, 0)),
        k(0.2, (-14, 15, 20, 30), (-6, 6), (0, 0), -3),
        k(0.55, (-14, 20, 40, 95), (-8, 10), (10, 12), 21, "back-out"),
        k(1, (-14, 20, 44, 96), (-8, 10), (12, 12), 19)], loop=False, facing=SIDE),
    act("point-quick", "Point Quick", "a sharp accusing or you-there point that snaps out and holds: a punchline jab", 0.8, [
        k(0, R, (-6, 6), (0, 0)),
        k(0.1, (-16, 0, 40, 70), None, None, -4),
        k(0.24, (-16, 0, 98, 0), (-8, 8), (0, 0), 5, "back-out", True),
        k(1, (-16, 0, 98, 0), (-8, 8), (0, 0), 4)], loop=False),
]

# ---------------------------------------------------------------- travelling (side, they cross the stage)
A += [
    act("sneak", "Sneak", "tiptoeing past someone, creeping in to steal, a guard making sure nobody hears", 1.4, cyc(4, lambda i: k(0, (-20, 40, 38, 100) if i % 2 == 0 else (-8, 40, 28, 100),
        (-22, 24) if i % 2 == 0 else (24, -22), (30, 62) if i % 2 == 0 else (62, 30), 18)), move=0.45, facing=SIDE),
    act("back-away", "Back Away", "walking backward with palms raised, giving ground to a threat (pair with @face scared)", 1.2, cyc(4, lambda i: k(0, (-70, 30, 80, 40),
        (14, -12) if i % 2 == 0 else (-12, 14), (10, 28) if i % 2 == 0 else (28, 10), -4)), move=-0.5, facing=SIDE),
    act("march", "March", "soldiers, guards or a parade: stiff high knees, arms swinging in step", 1.0, cyc(2, lambda i: k(0, (50, 8, -40, 4) if i == 0 else (-40, 8, 50, 4),
        (-34, 34) if i == 0 else (34, -34), (0, 42) if i == 0 else (42, 0), -2)), move=0.9, facing=SIDE),
    act("strut", "Strut", "a cocky, swaggering walk: chest out, big arm swing (pair with @face smug)", 1.1, cyc(2, lambda i: k(0, (-34, 12, 40, 26) if i == 0 else (34, 12, -30, 20),
        (-26, 26) if i == 0 else (26, -26), (0, 20) if i == 0 else (20, 0), -7)), move=0.8, facing=SIDE),
    act("limp", "Limp", "an injured, exhausted or beaten character dragging one leg", 1.5, [
        k(0, (-10, 20, 16, 30), (-14, 12), (6, 60), 9), k(0.5, (-18, 20, 6, 30), (12, 4), (30, 6), 14), k(1, (-10, 20, 16, 30), (-14, 12), (6, 60), 9)], move=0.35, facing=SIDE),
    act("run-away", "Run Away", "fleeing in a panic, arms flailing: escape, a chase, a thief caught", 0.6, cyc(2, lambda i: k(0, (-150, 20, 140, 25) if i == 0 else (-120, 10, 170, 15),
        (-48, 48) if i == 0 else (48, -48), (20, 90) if i == 0 else (90, 20), 12)), move=2.2, facing=SIDE),
    act("moonwalk", "Moonwalk", "gliding backward with style; showing off, a victory dance, a smooth getaway", 1.0, cyc(2, lambda i: k(0, (10, 12, 20, 30) if i == 0 else (20, 12, 10, 30),
        (-10, 14) if i == 0 else (14, -10), (0, 24) if i == 0 else (24, 0), -3)), move=-0.8, facing=SIDE),
    act("skip", "Skip", "a happy, carefree skip: good news, joy, a kid", 0.7, cyc(2, lambda i: k(0, (-60, 20, 70, 30) if i == 0 else (50, 20, -50, 30),
        (-30, 40) if i == 0 else (40, -30), (10, 70) if i == 0 else (70, 10), 3)), move=1.1, facing=SIDE),
    act("crawl", "Crawl", "crawling through a tunnel, vent or under a fence; an injured character dragging forward (needs a low camera)", 1.6, cyc(4, lambda i: k(0,
        (40 + 8 * (i % 2), 0, 100, 0) if i in (0, 1) else (100, 0, 40 + 8 * (i % 2), 0), (60, 80) if i < 2 else (80, 60), (130, 110) if i < 2 else (110, 130), 50)),
        move=0.4, facing=SIDE),
    act("haul-sack", "Haul Sack", "lugging a heavy bag, loot, a body or crate on the shoulder", 1.3, cyc(2, lambda i: k(0, (-30, 140, 70, 140) if i == 0 else (-30, 145, 70, 140),
        (-18, 18) if i == 0 else (18, -18), (6, 30) if i == 0 else (30, 6), 14)), move=0.5, facing=SIDE),
]

# ---------------------------------------------------------------- work, fight and play (side, in place)
A += [
    act("dig", "Dig", "digging with a shovel or pickaxe: a tunnel, a grave, buried treasure", 1.1, [
        k(0, (50, 10, 62, 20), (-6, 12), (10, 36), 12), k(0.35, (130, 30, 120, 40), (-8, 10), (8, 28), -6),
        k(0.6, (46, 14, 70, 22), (-10, 14), (12, 50), 26, "back-out"), k(0.85, (30, 20, 54, 30), (-10, 14), (16, 56), 30),
        k(1, (50, 10, 62, 20), (-6, 12), (10, 36), 12)], facing=SIDE),
    act("throw", "Throw", "throwing something overhand: a ball, a rock, a punch of paper, a coin", 0.9, [
        k(0, RS, (-8, 10), (0, 0)), k(0.3, (30, 20, -40, 70), (-18, 22), (0, 24), -14),
        k(0.55, (30, 15, 150, 10), (-24, 30), (0, 20), 18, "back-out", True), k(0.8, (10, 20, 60, 30), (-10, 14), (0, 10), 8), k(1, RS, (-8, 10), (0, 0))], loop=False, facing=SIDE),
    act("punch", "Punch", "a punch or a bar-fight swing; pair with an aimed reaction on the victim", 0.7, [
        k(0, (-30, 100, 20, 100), (-16, 16), (10, 20), 0), k(0.25, (-40, 120, 10, 130), (-20, 24), (10, 30), -8),
        k(0.45, (-50, 100, 92, 0), (-20, 28), (0, 40), 16, "back-out", True), k(0.7, (-30, 100, 92, 0), (-18, 26), (0, 36), 14), k(1, (-30, 100, 20, 100), (-16, 16), (10, 20))], loop=False, facing=SIDE),
    act("kick", "Kick", "a kick: a door, a ball, a dispute", 0.8, [
        k(0, RS, (-8, 8), (0, 0)), k(0.3, (-50, 30, 50, 40), (-20, -30), (0, 60), -6),
        k(0.55, (-70, 20, 70, 20), (-18, 78), (0, 0), -16, "back-out", True), k(1, RS, (-8, 8), (0, 0))], loop=False, facing=SIDE),
    act("swing-hammer", "Swing Hammer", "smashing something with a hammer, a mallet or a sledgehammer: breaking a wall or a vault", 1.2, [
        k(0, (60, 20, 70, 20), (-8, 10), (4, 12), 6), k(0.35, (160, 60, 170, 70), (-10, 12), (0, 10), -10),
        k(0.55, (50, 10, 60, 14), (-12, 14), (10, 24), 30, "back-out", True), k(0.8, (50, 10, 60, 14), (-12, 14), (10, 24), 28), k(1, (60, 20, 70, 20), (-8, 10), (4, 12), 6)], facing=SIDE),
    act("swing-sword", "Swing Sword", "a sword slash: a duel, a battle, a knight", 0.9, [
        k(0, (20, 50, 70, 60), (-12, 14), (6, 30), 0), k(0.3, (60, 40, 160, 50), (-16, 20), (0, 30), -12),
        k(0.55, (30, 30, 60, 20), (-20, 26), (0, 20), 18, "back-out", True), k(1, (20, 50, 70, 60), (-12, 14), (6, 30), 0)], loop=False, facing=SIDE),
    act("aim", "Aim", "aiming a gun, a bow, a camera or a telescope straight ahead and holding", 1.2, [
        k(0, RS, (-8, 8), (0, 0)), k(0.4, (82, 10, 92, 6), (-14, 14), (6, 12), 4, "back-out"), k(1, (84, 14, 92, 6), (-14, 14), (6, 12), 4)], loop=False, facing=SIDE),
    act("snap-photo", "Snap Photo", "taking a photo or filming with a phone or camera held up to the face", 1.4, [
        k(0, RS, (-8, 8), (0, 0)), k(0.35, (86, 130, 94, 140), (-8, 10), (4, 8), 2), k(0.55, (86, 130, 94, 140), (-8, 10), (4, 8), 3),
        k(0.65, (86, 130, 94, 140), (-8, 10), (4, 8), -1), k(1, (86, 130, 94, 140), (-8, 10), (4, 8), 2)], loop=False, facing=SIDE),
    act("phone-call", "Phone Call", "talking on the phone: hand to ear, a small gesture, shifting weight", 1.8, [
        k(0, (-14, 20, 84, 150), (-8, 10), (0, 0), -1), k(0.3, (-20, 30, 84, 150), (-8, 8), (0, 6), 1),
        k(0.65, (-8, 40, 84, 150), (-10, 8), (4, 0), -1), k(1, (-14, 20, 84, 150), (-8, 10), (0, 0), -1)], facing=SIDE),
    act("write-notes", "Write Notes", "writing on a pad, signing a paper, a detective or an accountant at work", 1.6, [
        k(0, (50, 80, 64, 70), (-6, 8), (0, 0), 10), k(0.25, (50, 80, 70, 76), None, None, 12), k(0.5, (50, 80, 62, 66), None, None, 10),
        k(0.75, (50, 80, 72, 78), None, None, 12), k(1, (50, 80, 64, 70), (-6, 8), (0, 0), 10)], facing=SIDE),
    act("pour-drink", "Pour Drink", "pouring a drink or a potion: a bartender, a toast, a poisoner", 1.8, [
        k(0, RS, (-8, 8), (0, 0)), k(0.3, (30, 80, 78, 110), (-8, 8), (0, 6), 4), k(0.5, (30, 80, 86, 80), (-8, 8), (0, 6), 6),
        k(0.8, (30, 80, 86, 80), (-8, 8), (0, 6), 6), k(1, RS, (-8, 8), (0, 0))], loop=False, facing=SIDE),
    act("pull-rope", "Pull Rope", "hauling a rope or a heavy door: tug-of-war, a sail, a rescue", 1.0, [
        k(0, (60, 20, 76, 24), (-12, 16), (8, 20), -14), k(0.5, (20, 100, 24, 100), (-14, 18), (8, 24), -24, "back-out"), k(1, (60, 20, 76, 24), (-12, 16), (8, 20), -14)], facing=SIDE),
    act("shove", "Shove", "shoving something heavy or someone: a boulder, a crowd, a rival", 0.9, [
        k(0, (80, 70, 90, 70), (-8, 8), (0, 0), 8), k(0.4, (86, 8, 90, 4), (-30, 30), (0, 30), 26, "back-out"), k(0.7, (86, 8, 90, 4), (-30, 30), (0, 30), 28), k(1, (80, 70, 90, 70), (-8, 8), (0, 0), 8)], facing=SIDE),
    act("pick-lock", "Pick Lock", "picking a lock, cracking a safe or fiddling with a wire: a thief at work", 1.6, [
        k(0, (50, 80, 66, 80), (-8, 8), (6, 0), 10), k(0.2, (52, 84, 68, 84), None, None, 11), k(0.4, (50, 78, 64, 76), None, None, 9),
        k(0.6, (54, 86, 70, 90), None, None, 12), k(0.8, (50, 80, 64, 78), None, None, 10), k(1, (50, 80, 66, 80), (-8, 8), (6, 0), 10)], facing=SIDE),
    act("stir-pot", "Stir Pot", "stirring a pot, cooking, brewing: a cook or a witch", 1.2, cyc(4, lambda i: k(0, (40, 70, 60 + 10 * (i % 2), 70) if i % 2 == 0 else (40, 70, 70, 80), (-6, 8), (0, 0), 12 + 2 * (i % 2))), facing=SIDE),
    act("peek", "Peek Around Corner", "peeking around a corner or a door: spying, checking if the coast is clear", 1.3, [
        k(0, RS, (-8, 8), (0, 0)), k(0.3, (-30, 20, 30, 40), (-10, 12), (6, 10), 20, "back-out"), k(0.8, (-30, 20, 30, 40), (-10, 12), (6, 10), 22), k(1, (-30, 20, 30, 40), (-10, 12), (6, 10), 22)], loop=False, facing=SIDE),
    act("tip-hat", "Tip Hat", "tipping a hat in greeting or thanks: a gentleman, a cowboy, a sly goodbye", 1.2, [
        k(0, RS, (-8, 8), (0, 0)), k(0.3, (-14, 15, 110, 140), (-8, 8), (0, 0), 3), k(0.5, (-14, 15, 120, 124), (-8, 8), (0, 0), 6),
        k(0.8, (-14, 15, 110, 140), (-8, 8), (0, 0), 3), k(1, RS, (-8, 8), (0, 0))], loop=False, facing=SIDE),
    act("slip-fall", "Slip and Fall", "slipping on a peel, tripping or stumbling hard: slapstick, a stumble", 1.0, [
        k(0, RS, (-8, 8), (0, 0)), k(0.25, (-130, 20, 140, 30), (-40, 50), (0, 20), -22), k(0.55, (-170, 10, 170, 10), (-60, 20), (0, 0), -40, "back-out"),
        k(1, (-120, 10, 120, 10), (-80, -10), (0, 90), -58)], loop=False, facing=SIDE),
    act("kneel", "Kneel", "kneeling to propose, plead, pray, serve a king or tie a shoe", 1.2, [
        k(0, RS, (-8, 8), (0, 0)), k(0.5, (-10, 20, 20, 40), (-4, 82), (90, 100), 8), k(1, (-10, 20, 20, 40), (-4, 82), (90, 100), 10)], loop=False, facing=SIDE),
    act("sit-sleep", "Doze Off", "dozing off sitting up: guards on a night shift, a bored audience (pair with @face sleepy)", 2.4, [
        k(0, (-10, 40, 10, 50), (82, 82), (92, 92), 4), k(0.45, (-10, 40, 10, 50), (82, 82), (92, 92), 22), k(0.55, (-10, 40, 10, 50), (82, 82), (92, 92), 24),
        k(0.7, (-10, 40, 10, 50), (82, 82), (92, 92), 6, "back-out"), k(1, (-10, 40, 10, 50), (82, 82), (92, 92), 4)], facing=SIDE),
]

# ---------------------------------------------------------------- gestures and emotions (front view)
A += [
    act("military-salute", "Military Salute", "a crisp hand-to-brow salute held: guards, soldiers, a captain (pair with @face proud)", 1.0, [
        k(0, R, (-4, 4), (0, 0)), k(0.3, (-16, 0, 118, 150), (-3, 3), (0, 0), -2, "back-out"), k(1, (-16, 0, 118, 150), (-3, 3), (0, 0), -2)], loop=False),
    act("bow", "Bow", "a deep formal bow: greeting a king, thanks, an actor's bow", 1.5, [
        k(0, R, (-4, 4), (0, 0)), k(0.45, (-4, 0, 4, 0), (-6, 6), (14, 14), 34, "back-out"), k(0.75, (-4, 0, 4, 0), (-6, 6), (14, 14), 34), k(1, R, (-4, 4), (0, 0))], loop=False),
    act("pray", "Pray", "palms pressed together, praying, begging or thanking the heavens (pair with @face worried or relieved)", 1.4, [
        k(0, R, (-6, 6), (0, 0)), k(0.4, (-34, 132, 34, -132), (-6, 6), (0, 0), 4, "back-out"), k(0.7, (-36, 134, 36, -134), (-6, 6), (0, 0), 7), k(1, (-34, 132, 34, -132), (-6, 6), (0, 0), 5)], loop=False),
    act("plead", "Plead", "begging with clasped hands and sagging knees: mercy, a favor, groveling (pair with @face worried or crying)", 1.4, cyc(4, lambda i: k(0,
        (-40, 118 + 8 * (i % 2), 40, -118 - 8 * (i % 2)), (-8, 8), (24 + 6 * (i % 2), 24 + 6 * (i % 2)), 6 + 2 * (i % 2)))),
    act("shrug", "Shrug", "an open-palmed shrug: no idea, not my problem, whatever (pair with @face deadpan)", 1.2, [
        k(0, R, (-6, 6), (0, 0)), k(0.3, (-50, -70, 50, 70), (-6, 6), (0, 0), -2, "back-out"), k(0.7, (-50, -70, 50, 70), (-6, 6), (0, 0), -2), k(1, R, (-6, 6), (0, 0))], loop=False),
    act("flex", "Flex", "flexing both arms: showing off strength, a hero's pose (pair with @face proud)", 1.4, [
        k(0, R, (-6, 6), (0, 0)), k(0.35, (-92, -88, 92, 88), (-10, 10), (0, 0), 0, "back-out"), k(0.55, (-92, -96, 92, 96), (-10, 10), (0, 0), 0), k(1, (-92, -90, 92, 90), (-10, 10), (0, 0), 0)], loop=False),
    act("clap", "Clap", "applause: a crowd, a bored golf clap, a boss approving", 0.6, cyc(2, lambda i: k(0, (-36, 100, 36, -100) if i == 0 else (-22, 62, 22, -62), (-6, 6), (4, 4), 1))),
    act("fist-pump", "Fist Pump", "a victory fist pump: a win, a goal, a heist done (pair with @face excited)", 0.8, cyc(2, lambda i: k(0, (-16, 0, 150, 90) if i == 0 else (-16, 0, 110, 80), (-8, 8), (10, 14) if i == 0 else (24, 28), -4 if i == 0 else 3))),
    act("jumping-jacks", "Jumping Jacks", "bouncing with arms and legs thrown wide: exercise, panic, wild joy", 0.7, cyc(2, lambda i: k(0, (-168, 0, 168, 0) if i == 0 else R,
        (-28, 28) if i == 0 else (-6, 6), (0, 0) if i == 0 else (14, 14), 0))),
    act("disco-point", "Disco Point", "a disco dance: one finger to the sky, then to the floor, hips swaying", 1.4, cyc(4, lambda i: k(0,
        [(-16, 0, 160, 0), (-16, 0, 30, 0), (-160, 0, 16, 0), (-30, 0, 16, 0)][i], (-12, 12), (24, 10) if i % 2 == 0 else (10, 24), 6 if i % 2 == 0 else -6))),
    act("shuffle-dance", "Shuffle Dance", "a goofy bouncing dance: a party, a celebration, a victory at the club", 1.0, cyc(4, lambda i: k(0,
        (-70, 80, 40, 90) if i % 2 == 0 else (-40, 90, 70, 80), (-10, 10), (30, 8) if i % 2 == 0 else (8, 30), 7 if i % 2 == 0 else -7))),
    act("cry-sob", "Sob", "sobbing into the hands: grief, a break-up, a villain's fake tears (pair with @face crying)", 1.2, cyc(4, lambda i: k(0,
        (-26, 130 + 6 * (i % 2), 26, -130 - 6 * (i % 2)), (-6, 6), (8, 8), 10 + 3 * (i % 2)))),
    act("belly-laugh", "Belly Laugh", "doubling over laughing, hand on the belly: a great joke (pair with @face laughing)", 1.0, cyc(4, lambda i: k(0,
        (-30, 80, 14, 0), (-8, 8), (22, 22), -14 if i % 2 == 0 else -4))),
    act("think-chin", "Think", "hand on the chin, thinking it over; planning a scheme (pair with @face thinking)", 1.6, [
        k(0, R, (-6, 6), (0, 0)), k(0.35, (-30, 60, 82, 150), (-8, 8), (0, 6), 3, "back-out"), k(0.7, (-30, 60, 82, 150), (-8, 8), (0, 6), 5), k(1, (-30, 60, 82, 150), (-8, 8), (0, 6), 3)], loop=False),
    act("scratch-head", "Scratch Head", "scratching the head: confused, puzzled, caught without an answer (pair with @face confused)", 1.2, cyc(4, lambda i: k(0,
        (-16, 0, 152, 100 + 14 * (i % 2)), (-8, 8), (0, 6), 3))),
    act("wipe-brow", "Wipe Brow", "wiping the forehead with a hand and a big breath: phew, that was close (pair with @face relieved)", 1.4, [
        k(0, R, (-6, 6), (0, 0)), k(0.3, (-16, 0, 124, 140), None, None, 4), k(0.5, (-16, 0, 130, 130), None, None, 6), k(0.7, (-16, 0, 124, 140), None, None, 4),
        k(1, (-16, 0, 30, 20), (-8, 8), (12, 12), 10)], loop=False),
    act("hands-up", "Hands Up", "surrendering: hands high, freeze, you're under arrest (pair with @face scared)", 1.0, [
        k(0, R, (-6, 6), (0, 0)), k(0.3, (-132, -10, 132, 10), (-8, 8), (10, 10), -6, "back-out"), k(1, (-136, -12, 136, 12), (-8, 8), (12, 12), -5)], loop=False),
    act("cower", "Cower", "ducking and covering the head: an explosion, a thrown plate, a thunderclap", 1.0, [
        k(0, R, (-6, 6), (0, 0)), k(0.25, (-120, -140, 120, 140), (-14, 14), (70, 70), 18, "back-out", True), k(1, (-124, -144, 124, 144), (-14, 14), (80, 80), 22)], loop=False),
    act("blow-kiss", "Blow Kiss", "blowing a kiss, a flirt, a showy goodbye (pair with @face love or wink)", 1.2, [
        k(0, R, (-6, 6), (0, 0)), k(0.3, (-16, 0, 110, 140), None, None, 3), k(0.55, (-16, 0, 80, 40), (-8, 8), (0, 0), -6, "back-out"), k(1, (-16, 0, 80, 40), None, None, -5)], loop=False),
    act("whisper", "Whisper", "cupping a hand by the mouth to whisper a secret: gossip, a conspiracy", 1.4, [
        k(0, R, (-6, 6), (0, 0)), k(0.35, (-16, 0, 110, 150), None, None, 6), k(0.55, (-16, 0, 110, 150), None, None, 10), k(1, (-16, 0, 110, 150), (-6, 6), (0, 0), 8)], loop=False),
    act("stomp-tantrum", "Stomp Tantrum", "a tantrum: stomping and shaking both fists, a boss losing it (pair with @face furious)", 0.8, cyc(2, lambda i: k(0,
        (-60, 100, 60, -100) if i == 0 else (-40, 120, 40, -120), (-20, 6) if i == 0 else (-6, 20), (46, 0) if i == 0 else (0, 46), 4 if i == 0 else -4))),
    act("count-cash", "Count Cash", "flicking through a stack of bills: a thief gloating, a banker, a payoff (pair with @face smug)", 1.2, cyc(4, lambda i: k(0,
        (-36, 112, 40 + 6 * (i % 2), -112 + 12 * (i % 2)), (-8, 8), (4, 4), 6))),
    act("stand-guard", "Stand Guard", "standing stiff at attention: a guard on duty, a bodyguard, a statue (pair with @face deadpan)", 2.0, [
        k(0, (-8, 0, 8, 0), (-2, 2), (0, 0)), k(0.5, (-8, 0, 8, 0), (-2, 2), (0, 0), 1), k(1, (-8, 0, 8, 0), (-2, 2), (0, 0))]),
    act("cuffed", "Handcuffed", "hands cuffed in front: an arrest, a prisoner being led away (pair with @face guilty)", 1.6, [
        k(0, (-16, 0, 16, 0), (-6, 6), (0, 0)), k(0.3, (-12, 80, 12, -80), (-6, 6), (0, 0), 6, "back-out"), k(1, (-12, 82, 12, -82), (-6, 6), (0, 0), 8)], loop=False),
    act("ladder-climb", "Ladder Climb", "climbing a ladder or a rope in place: hand over hand, alternating knees", 1.0, cyc(2, lambda i: k(0,
        (-150, -10, 90, 60) if i == 0 else (-90, -60, 150, 10), (-6, 50) if i == 0 else (50, -6), (0, 70) if i == 0 else (70, 0), 0))),
    act("stretch-yawn", "Stretch and Yawn", "a big stretch and yawn: waking up, boredom, a shift that never ends (pair with @face sleepy)", 2.0, [
        k(0, R, (-6, 6), (0, 0)), k(0.4, (-168, -4, 168, 4), (-6, 6), (0, 0), -8, "back-out"), k(0.7, (-168, -4, 168, 4), (-6, 6), (0, 0), -10), k(1, R, (-6, 6), (0, 0))], loop=False),
]


def build():
    old = {a["id"]: a for a in json.loads(BACKUP.read_text(encoding="utf-8"))}
    new_ids = {a["id"] for a in A}
    verbatim = [old[i] for i in KEEP if i not in new_ids]
    for a in verbatim:  # the motion is untouched; only the missing "when to use it" is filled in
        a["use_for"] = a["use_for"] or USE[a["id"]]
    lib = ActionLibrary.model_validate({"actions": A + verbatim})
    out = ROOT / "pipeline/scribble/seed/actions-library.json"
    out.write_text(json.dumps(lib.model_dump(mode="json"), indent=1), encoding="utf-8")
    print(f"{len(lib.actions)} actions -> {out}")


if __name__ == "__main__":
    build()
