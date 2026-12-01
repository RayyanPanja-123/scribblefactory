"""The four sets of the Olympus series (see gen_sets.py for the helpers and the stage rules)."""


def build(g):
    dannys(g)
    stairs(g)
    castle(g)
    underworld(g)


# ------------------------------------------------------------------------------------------------ Danny's pizza shop
def dannys(g):
    s = g.S("dannys-shop", "Danny's pizza shop", "indoor", "#c9b79c", "#f3e3c3",
            "Danny's small pizza shop in Athens: counter with phone, register and pizza boxes, brick oven, menu board, delivery "
            "scooter in its bay. Orders, calls, deliveries.")
    s.floor_decal("#c8693f", "tiles", z=1.0, d=7.2)                                     # terracotta floor, all the way forward
    s.box(0, 0.045, -0.6, 14, 0.04, 0.16, "#f2c94c", out=False)                         # yellow safety line
    s.wall(0, 0.62, 14, 1.24, "#b5472f", tex="bricks")                                  # brick wainscot
    s.wall(0, 1.3, 14, 0.1, "#7a2f1e")                                                  # its rail
    # shop sign over the counter
    s.wall(0.1, 3.7, 5.0, 0.95, "#f2c94c", out=True)
    s.sign(0.1, 3.7, 4.6, 0.78, "DANNY'S PIZZA", plate="#c0392b", ink="#ffe9a8", size=0.5)
    s.sign(0.1, 3.12, 2.2, 0.3, "ATHENS  EST. 1999", plate="#7a2f1e", ink="#f2c94c", size=0.2)
    # menu board
    s.panel(0.0, 2.2, 2.3, 1.5, "#4a2f1c")
    s.panel(0.0, 2.2, 2.1, 1.3, "#2f4a3a", z=-2.51)
    s.sign(0.0, 2.72, 1.5, 0.3, "MENU", plate="#2f4a3a", ink="#f4efe4", size=0.26, z=-2.48)
    for i, tx in enumerate(("MARGHERITA  6", "PEPPERONI  7", "FOUR CHEESE  8")):
        s.sign(0.0, 2.34 - i * 0.32, 1.8, 0.25, tx, plate="#2f4a3a", ink="#f6e7a8", size=0.17, z=-2.48)
    # wall clock + Greek flag
    s.ball(1.4, 3.0, -2.5, 0.25, "#f4efe4", bd=True)
    s.box(1.4, 3.05, -2.2, 0.04, 0.14, 0.03, "#1c1a1a", bd=True)
    for k, c in enumerate(("#1d5fb0", "#f4efe4", "#1d5fb0", "#f4efe4", "#1d5fb0")):
        s.panel(-1.6, 2.4 - k * 0.1, 0.8, 0.1, c, out=(k == 0))
    s.panel(-1.82, 2.3, 0.3, 0.42, "#1d5fb0", out=False, z=-2.5)
    # the counter
    s.box(0.0, 0.5, -1.75, 1.8, 1.0, 0.9, "#8d6e4b", tex="planks")
    s.box(0.0, 1.04, -1.75, 2.0, 0.08, 1.05, "#efe2c4", tex="marble")
    s.box(0.0, 0.12, -1.28, 1.8, 0.18, 0.03, "#c0392b", out=False)
    s.box(-0.55, 1.14, -1.8, 0.4, 0.12, 0.32, "#1c1a1a")                                   # rotary phone
    s.box(-0.55, 1.23, -1.8, 0.36, 0.07, 0.09, "#c0392b")
    s.box(0.55, 1.25, -1.85, 0.5, 0.3, 0.4, "#6b6b75")                                     # cash register
    s.box(0.55, 1.5, -1.95, 0.46, 0.22, 0.05, "#2f4a3a", label=dict(text="TOTAL 14", color="#9df5a8", size=0.1, plate=None))
    s.box(0.0, 1.16, -1.8, 0.62, 0.16, 0.62, "#f4efe4")                                  # pizza boxes
    s.box(0.0, 1.32, -1.8, 0.62, 0.16, 0.62, "#d94a38", label=dict(text="DANNY'S", color="#fff3c4", size=0.11, plate=None))
    s.box(-0.1, 1.5, -1.8, 0.5, 0.16, 0.5, "#f4efe4")
    # the brick oven
    s.box(1.9, 0.5, -2.0, 1.5, 1.0, 1.1, "#b5472f", tex="bricks")
    s.mound(1.9, -2.0, 0.85, 0.95, "#a63d2a", y=1.0, tex="bricks")
    s.box(1.9, 0.62, -1.44, 0.62, 0.46, 0.05, "#1f1410", out=False)
    s.ball(1.9, 0.56, -1.43, 0.2, "#ff8a2a", out=False)
    s.cyl(1.9, 2.4, -2.2, 0.16, 0.22, 1.5, "#6b6b75")
    s.box(2.85, 0.2, -1.9, 0.5, 0.2, 0.3, "#8a5a2b", tex="planks")                         # firewood
    s.box(2.9, 0.4, -1.9, 0.45, 0.2, 0.3, "#9a6a3a", tex="planks")
    s.cyl(2.75, 1.2, -2.3, 0.03, 0.03, 2.2, "#8a5a2b")                                    # pizza peel
    s.box(2.75, 2.35, -2.3, 0.4, 0.3, 0.03, "#b98a52")
    # the scooter in its bay
    s.box(-1.7, 0.045, -1.4, 1.5, 0.04, 1.2, "#2f3a4a", out=False, tex="stone")
    s.box(-1.7, 0.055, -0.95, 1.2, 0.04, 0.3, "#f4efe4", out=False, label=dict(text="PARK", color="#1d5fb0", size=0.3, plate=None))
    s.sign(-1.7, 1.85, 1.1, 0.36, "PARKING", plate="#1d5fb0", ink="#f4efe4", size=0.26)
    s.ball(-2.15, 0.26, -1.8, 0.26, "#2a2a30")
    s.ball(-1.25, 0.26, -1.8, 0.26, "#2a2a30")
    s.box(-1.7, 0.44, -1.8, 1.0, 0.14, 0.34, "#c0392b")
    s.box(-1.18, 0.78, -1.8, 0.1, 0.7, 0.36, "#c0392b")
    s.box(-1.18, 1.16, -1.8, 0.06, 0.06, 0.55, "#2a2a30")
    s.box(-1.95, 0.64, -1.8, 0.5, 0.1, 0.3, "#2a2a30")
    s.box(-2.25, 0.98, -1.8, 0.46, 0.4, 0.4, "#f4efe4", label=dict(text="DANNY'S", color="#c0392b", size=0.12, plate=None))
    s.ball(-1.1, 0.98, -1.8, 0.08, "#ffe9a8", out=False)
    g.plant(s, -2.75, -2.1, h=1.0)
    s.light(0.0, -1.0, "#ffd08a", 2.8, 0.45)
    s.light(1.9, -1.2, "#ff8a3a", 1.8, 0.5)
    s.light(-1.7, -1.2, "#cfe8ff", 1.6, 0.25)
    s.shaft(-3.5, 4.5, -2.4, "#fff0c2", 0.8, 28, 0.2)


# ------------------------------------------------------------------------------------------------ the climb to Olympus
def stairs(g):
    s = g.S("olympus-stairs", "Olympus stairs", "outdoor", "#8f8a99", "#a9c8ee",
            "the climb up the mountain to Olympus: 12 marble steps to a platform and the golden gate in the sky, clouds all "
            "round; @do <cast>: climb walks up (or down) it",
            trail=dict(start=[-2.5, 0.0, -0.5], end=[2.5, 3.0, -0.5], steps=12))
    # far peaks and the cloud sea (flat white, no ink: they melt into the haze)
    s.mound(-16, -34, 14, 0.9, "#8c8f9c", bd=True)
    s.mound(14, -38, 16, 0.8, "#7c8196", bd=True)
    s.mound(-2, -30, 10, 0.6, "#a3a7b5", bd=True)
    for x, y, z, rad in ((-9, 0.3, -16, 4.0), (-5, 0.6, -17, 3.0), (6, 0.4, -15, 4.2), (10, 0.7, -17, 3.4), (0, 0.2, -20, 5.0),
                         (-3.6, 0.5, -5.0, 1.0), (-2.5, 0.3, -5.4, 0.8), (3.6, 0.8, -5.5, 1.2), (6.5, 1.1, -6.5, 1.4),
                         (-6.5, 1.5, -8.0, 1.8), (1.0, 5.5, -16.0, 2.6), (-5.5, 6.5, -17.0, 3.0), (8.5, 7.0, -16.0, 2.4),
                         (-2.0, 8.5, -22.0, 3.4)):
        s.mound(x, z, rad, 0.5, "#ffffff", y=y - rad * 0.2, bd=True, out=False)
    # the flight (trail: 12 steps, x -2.5..2.74, top y 3, walked at z -0.5 in front of the face at z -1.1)
    g.steps(s, -2.5, 2.74, 3.0, -1.7, 1.2, 12, ("#f6f1e6", "#d9d2c0"))
    for pc in s.d["pieces"][-12:]:
        pc["texture"] = "marble"
        pc["backdrop"] = True
    s.box(4.5, 1.5, -1.7, 3.5, 3.0, 1.2, "#f1ebdd", bd=True, tex="marble")              # the platform
    s.box(4.5, 3.05, -1.05, 3.5, 0.1, 0.12, "#d9b84a", bd=True, out=False)                # its gold lip
    # the golden gate on the platform
    for x in (3.3, 4.9):
        s.box(x, 3.15, -1.9, 0.7, 0.3, 0.7, "#d9b84a", bd=True)
        s.cyl(x, 4.8, -1.9, 0.22, 0.26, 3.2, "#f6d86a", bd=True)
    s.box(4.1, 6.55, -1.9, 2.9, 0.5, 0.6, "#d9b84a", bd=True,
          label=dict(text="OLYMPUS", color="#5a3a1a", size=0.32, plate=None))
    s.box(4.1, 7.05, -1.9, 1.7, 0.45, 0.5, "#f1ebdd", bd=True, tex="marble")
    s.box(4.1, 4.7, -2.1, 1.5, 3.0, 0.1, "#fff6d0", bd=True, out=False)                   # the glowing opening
    s.box(3.7, 4.65, -1.95, 0.62, 2.9, 0.1, "#f6d86a", bd=True, tex="stone")              # two door leaves, ajar
    s.box(4.5, 4.65, -1.95, 0.62, 2.9, 0.1, "#f6d86a", bd=True, tex="stone")
    # foot of the climb: a signpost, torches, broken columns, an olive tree, rocks
    s.cyl(-3.3, 0.9, -1.3, 0.05, 0.07, 1.8, "#6b4226")
    s.box(-3.3, 1.65, -1.3, 1.4, 0.4, 0.06, "#b98a52", tex="planks",
          label=dict(text="TO OLYMPUS", color="#3a2312", size=0.22, plate=None))
    g.lamp_post(s, -2.9, -0.9, pole="#6b6b75", glow="#ffb347", h=1.5)
    g.lamp_post(s, 3.0, -0.9, pole="#d9b84a", glow="#ffe28a", h=1.5)
    s.cyl(-4.4, 0.9, -2.2, 0.35, 0.4, 1.8, "#f4efe2", tex="marble")
    s.cyl(-5.3, 0.4, -2.0, 0.38, 0.42, 0.8, "#ddd5c2", tex="marble")
    s.mound(-3.9, -2.8, 1.1, 0.8, "#6f6a78", tex="stone")
    s.mound(-1.8, -3.4, 1.4, 0.7, "#7a7585", tex="stone")
    s.cyl(-6.4, 1.0, -2.6, 0.12, 0.18, 2.0, "#6b4a2a")
    s.ball(-6.4, 2.3, -2.6, 0.9, "#6c8a4a")
    s.mound(6.8, -2.6, 1.1, 0.7, "#6f6a78", tex="stone")
    s.mound(8.5, -3.2, 1.6, 0.9, "#7a7585", tex="stone")
    s.light(4.0, -0.9, "#ffd870", 3.4, 0.45)
    s.light(0.0, -0.9, "#fff3c4", 3.0, 0.25)
    s.shaft(4.1, 8.0, -2.2, "#fff0c2", 1.6, -8, 0.3)
    s.shaft(1.5, 8.0, -2.6, "#fff6d6", 1.0, 14, 0.22)
    s.shaft(-2.5, 8.0, -3.0, "#ffffff", 1.2, 24, 0.18)


# ------------------------------------------------------------------------------------------------ Zeus's throne hall
def castle(g):
    s = g.S("olympus-castle", "Olympus throne hall", "indoor", "#e8e2d2", "#f1ead8",
            "Zeus's throne hall on Olympus in the clouds: marble columns, purple banners, sky windows with light shafts, golden "
            "throne on a dais at stage centre. Councils, judgement.")
    s.floor_decal("#cdc3ae", "marble", z=1.0, d=7.2)
    s.rug(0, -0.1, 1.5, 5.4, "#7a2f8f", edge="#8d3ba3")
    for x in (-0.8, 0.8):
        s.box(x, 0.045, -0.1, 0.08, 0.04, 5.4, "#d9b84a", out=False)
    s.wall(0, 0.25, 16, 0.5, "#d9b84a")                                                  # gold skirting
    s.wall(0, 1.3, 16, 1.6, "#e9e2cf", tex="marble")                                     # marble dado
    s.wall(0, 4.7, 16, 0.3, "#d9b84a")                                                   # cornice
    # the alcove behind the throne: gold frame, purple recess, a frieze with the name
    s.panel(0, 2.35, 3.2, 4.3, "#d9b84a")
    s.panel(0, 2.3, 2.8, 4.0, "#4a2a6a", z=-2.5)
    s.box(0, 4.0, -2.45, 2.2, 0.5, 0.05, "#d9b84a", bd=True,
          label=dict(text="OLYMPUS", color="#4a2a6a", size=0.32, plate=None))
    # sky windows and the light they throw across the carpet
    for x in (-3.5, 3.5):
        s.window(x, 2.7, 1.5, 2.5, glass="#a9c8ee", frame="#d9b84a", bars=False)
        s.ball(x - 0.2, 2.0, -2.44, 0.4, "#ffffff", bd=True, out=False)
        s.ball(x + 0.25, 2.25, -2.44, 0.3, "#ffffff", bd=True, out=False)
    # columns (the near pair frames the shot)
    for x in (-2.3, 2.3, -5.4, 5.4):
        s.box(x, 0.15, -2.15, 0.9, 0.3, 0.9, "#ece6d6", bd=True)
        s.cyl(x, 2.5, -2.15, 0.3, 0.36, 4.0, "#f4efe2", bd=True, tex="marble")
        s.box(x, 4.55, -2.15, 0.9, 0.25, 0.9, "#d9b84a", bd=True)
    # the throne on a three-step dais, at stage centre
    s.box(0, 0.12, -1.85, 3.4, 0.24, 1.4, "#ece6d6", tex="marble")
    s.box(0, 0.32, -1.95, 2.8, 0.16, 1.1, "#d9b84a")
    s.box(0, 0.5, -2.0, 2.2, 0.2, 0.9, "#ece6d6", tex="marble")
    s.box(0, 0.95, -2.1, 1.0, 0.7, 0.6, "#f6d86a")                                       # seat
    s.box(0, 2.0, -2.38, 1.0, 1.9, 0.2, "#f6d86a")                                       # back
    s.box(-0.62, 1.25, -2.1, 0.2, 0.7, 0.6, "#d9b84a")                                   # arms
    s.box(0.62, 1.25, -2.1, 0.2, 0.7, 0.6, "#d9b84a")
    s.box(0, 3.1, -2.4, 0.7, 0.3, 0.2, "#d9b84a")                                        # crest
    for x in (-1.95, 1.95):                                                              # purple banners
        s.panel(x, 3.1, 0.5, 2.0, "#7a2f8f")
        s.box(x, 4.15, -2.48, 0.62, 0.1, 0.05, "#d9b84a", bd=True, out=False)
        s.ball(x, 3.3, -2.45, 0.16, "#f6d86a", bd=True, out=False)
    # braziers and statues on plinths
    for x in (-1.6, 1.6):
        s.cyl(x, 0.6, -1.45, 0.3, 0.2, 1.2, "#5a4a2a", tex="stone")
        s.ball(x, 1.4, -1.45, 0.26, "#ffb347", out=False)
    for x in (-3.3, 3.3):
        s.box(x, 0.4, -1.6, 0.6, 0.8, 0.6, "#ece6d6", tex="marble")
        s.cyl(x, 1.4, -1.6, 0.18, 0.28, 1.2, "#f4efe2", tex="marble")
        s.ball(x, 2.18, -1.6, 0.22, "#f4efe2")
    s.light(0, -0.8, "#ffe9a8", 2.8, 0.4)
    s.light(-1.6, -1.0, "#ffb347", 1.8, 0.55)
    s.light(1.6, -1.0, "#ffb347", 1.8, 0.55)
    s.shaft(-3.5, 4.3, -2.4, "#fff3c4", 1.3, 22, 0.3)
    s.shaft(3.5, 4.3, -2.4, "#fff3c4", 1.3, -22, 0.3)
    s.shaft(-3.9, 4.3, -2.3, "#ffffff", 0.7, 14, 0.2)
    s.shaft(3.9, 4.3, -2.3, "#ffffff", 0.7, -14, 0.2)


# ------------------------------------------------------------------------------------------------ Hades's realm
def underworld(g):
    s = g.S("underworld", "Underworld", "outdoor", "#3a2d3d", "#5a1f2a",
            "Hades's realm: dark cavern, river of fire with Charon's boat, red-lit rocks, bones, skull gate, Hades's throne on "
            "the right, Cerberus's chained post on the left")
    # cavern: far walls, red-lit cliffs, stalactites
    s.mound(-14, -30, 14, 1.4, "#2b1f2e", bd=True)
    s.mound(13, -34, 16, 1.2, "#34243a", bd=True)
    s.mound(0, -28, 12, 0.9, "#3d2b42", bd=True)
    for x, w, h in ((-10, 5, 6.5), (-5.5, 4, 5.0), (5.5, 4, 5.5), (10, 5, 7.0), (0, 6, 3.0)):
        s.box(x, h / 2, -11.0, w, h, 2.0, "#4a2f3a", bd=True, tex="stone")               # red-lit cliffs behind the river
    for x, z, h in ((-9, -7, 3.0), (-6, -7, 2.2), (-2.5, -8, 2.8), (1.5, -7.5, 2.4), (5.5, -8, 3.2), (9, -7, 2.6)):
        s.cyl(x, 8.0 - h / 2, z, 0.7, 0.05, h, "#4a3a52", bd=True, tex="stone")          # stalactites
    # river of fire
    s.box(0, 0.05, -4.6, 40, 0.1, 2.6, "#ff6a1a", bd=True, out=False)
    s.box(0, 0.06, -4.6, 40, 0.1, 1.2, "#ffc93c", bd=True, out=False)
    for x, z, rad in ((-5.0, -4.4, 0.35), (1.5, -4.6, 0.45), (6.5, -4.3, 0.3), (-1.8, -4.8, 0.3)):
        s.ball(x, 0.5, z, rad, "#ffd45e", bd=True, out=False)
    # Charon's boat on the river
    s.box(-2.4, 0.35, -4.7, 1.9, 0.45, 0.8, "#3a2a1c", bd=True, tex="planks")
    s.box(-3.3, 0.65, -4.7, 0.3, 0.3, 0.4, "#3a2a1c", bd=True)
    g.lamp_post(s, -1.6, -4.7, pole="#4a3a52", glow="#ff8a2a", h=1.8, bd=True)
    s.cyl(-2.8, 0.8, -4.3, 0.03, 0.03, 1.8, "#6b4a2a", bd=True)
    # the stone gate with a skull, over the river's far bank
    for x in (-3.3, 3.3):
        s.box(x, 2.4, -8.0, 1.0, 4.8, 1.0, "#4a3a52", bd=True, tex="stone")
    s.box(0, 5.1, -8.0, 7.6, 0.9, 1.0, "#5a4663", bd=True, tex="stone",
          label=dict(text="ABANDON HOPE", color="#e8e0d0", size=0.5, plate=None))
    s.box(0, 5.9, -8.0, 3.0, 0.8, 1.0, "#6b5578", bd=True, tex="stone")
    s.ball(0, 6.5, -7.4, 0.45, "#e8e0d0", bd=True)
    s.box(0, 6.2, -7.4, 0.5, 0.15, 0.2, "#e8e0d0", bd=True)
    # Hades's throne (right of centre) on a two-step dais
    s.box(1.4, 0.15, -2.1, 2.2, 0.3, 1.0, "#4a3a52", tex="stone")
    s.box(1.4, 0.45, -2.2, 1.6, 0.3, 0.8, "#3a2c40", tex="stone")
    s.box(1.4, 1.9, -2.62, 1.5, 3.0, 0.05, "#7a2430", bd=True, out=False)
    s.box(1.4, 0.95, -2.3, 0.9, 0.7, 0.55, "#3a2850")
    s.box(1.4, 1.9, -2.5, 0.9, 1.9, 0.2, "#3a2850")
    s.box(1.4, 3.05, -2.5, 0.9, 0.4, 0.2, "#3a2c40")
    s.ball(1.4, 2.4, -2.38, 0.18, "#ff4a2a", out=False)
    for x in (0.2, 2.6):                                                                 # braziers either side
        s.cyl(x, 0.7, -2.0, 0.2, 0.1, 1.4, "#3a2c40", tex="stone")
        s.ball(x, 1.5, -2.0, 0.3, "#ff8a2a", out=False)
    # Cerberus's post (left): chained stake, bone bowl, gnawed bones
    s.cyl(-1.9, 0.7, -1.6, 0.1, 0.14, 1.4, "#3a2c40", tex="stone")
    s.box(-1.9, 0.045, -1.4, 1.0, 0.04, 0.9, "#2a1f2e", out=False)
    s.cyl(-1.35, 0.1, -1.45, 0.3, 0.22, 0.2, "#6b5578")
    s.cyl(-1.35, 0.21, -1.45, 0.24, 0.24, 0.02, "#e8e0d0", out=False)
    s.cyl(-2.4, 0.12, -1.4, 0.07, 0.07, 0.5, "#e8e0d0")
    s.ball(-2.4, 0.12, -1.15, 0.1, "#e8e0d0")
    s.box(-1.9, 1.3, -1.6, 0.9, 0.08, 0.08, "#6b6b75")                                    # the chain
    # bones: skulls, a femur, a pile
    s.ball(-0.7, 0.18, -1.3, 0.2, "#e8e0d0")
    s.ball(0.5, 0.1, -1.4, 0.14, "#e8e0d0")
    s.cyl(3.0, 0.13, -1.5, 0.05, 0.05, 0.9, "#e8e0d0")
    s.ball(3.0, 0.3, -1.5, 0.08, "#e8e0d0")
    s.mound(5.0, -3.0, 1.3, 0.55, "#e8e0d0", tex="stone")
    # red-lit rocks and a welcome sign
    for x, z, rad, hf in ((-5.0, -3.2, 2.2, 0.8), (-7.5, -5.8, 2.6, 0.9), (6.5, -3.5, 2.4, 0.9), (9.5, -6.0, 3.0, 1.0)):
        s.mound(x, z, rad, hf, "#5a2d3a", tex="stone")
    s.cyl(3.4, 0.9, -1.4, 0.05, 0.07, 1.8, "#3a2c40")
    s.box(3.4, 1.7, -1.4, 1.7, 0.42, 0.06, "#3a2c40", tex="planks",
          label=dict(text="WELCOME TO HADES", color="#ff9a3a", size=0.2, plate=None))
    s.light(-2.5, -3.2, "#ff7a1a", 4.0, 0.5)
    s.light(2.5, -3.2, "#ff7a1a", 4.0, 0.5)
    s.light(1.4, -1.4, "#ff4a2a", 2.4, 0.35)
    s.light(-1.9, -1.2, "#ff8a4a", 1.8, 0.3)
    s.light(0.0, -2.6, "#ffc93c", 3.0, 0.3)
    s.shaft(0.8, 7.5, -2.5, "#ff8a4a", 1.4, -10, 0.25)
    s.shaft(-2.0, 7.5, -3.0, "#b05aff", 1.0, 16, 0.15)
