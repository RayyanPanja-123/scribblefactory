"""starter props: clipboard, stopwatch, bottle, syringe, apple and medal become ordinary library props (they were drawn by
engine code, so they could not be edited or deleted). Added once to every library, only where the id is free; the engine's
@do eat (apple) and @do give (medal) defaults use them.

Revision ID: 0007
Revises: 0006
"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007"
down_revision: Union[str, Sequence[str], None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PROPS = json.loads(r'''[{"id":"clipboard","name":"Clipboard","use_for":"officials, coaches, anyone keeping score","shapes":[{"shape":"rect","pts":[[-6.0,-48.0],[74.0,58.0]],"r":null,"fill":"#a8743a","width":8.0},{"shape":"rect","pts":[[4.0,-30.0],[64.0,50.0]],"r":null,"fill":"#fbf8ef","width":4.0},{"shape":"rect","pts":[[22.0,-56.0],[46.0,-40.0]],"r":null,"fill":"#9e9e9e","width":6.0},{"shape":"line","pts":[[12.0,-14.0],[56.0,-14.0]],"r":null,"fill":null,"width":4.0},{"shape":"line","pts":[[12.0,2.0],[56.0,2.0]],"r":null,"fill":null,"width":4.0},{"shape":"line","pts":[[12.0,18.0],[46.0,18.0]],"r":null,"fill":null,"width":4.0}],"angle":0.0,"grip":null},{"id":"stopwatch","name":"Stopwatch","use_for":"timekeepers at the start and finish","shapes":[{"shape":"rect","pts":[[2.0,-66.0],[14.0,-54.0]],"r":null,"fill":"#cfd3d6","width":6.0},{"shape":"circle","pts":[[8.0,-26.0]],"r":30.0,"fill":"#cfd3d6","width":8.0},{"shape":"circle","pts":[[8.0,-26.0]],"r":20.0,"fill":"#ffffff","width":4.0},{"shape":"line","pts":[[8.0,-26.0],[17.0,-38.0]],"r":null,"fill":null,"width":4.0}],"angle":0.0,"grip":null},{"id":"bottle","name":"Bottle","use_for":"water, or something stronger","shapes":[{"shape":"rect","pts":[[-7.0,-96.0],[7.0,-68.0]],"r":null,"fill":"#7fb8d6","width":7.0},{"shape":"rect","pts":[[-9.0,-108.0],[9.0,-96.0]],"r":null,"fill":"#d84a3a","width":6.0},{"shape":"rect","pts":[[-15.0,-72.0],[15.0,22.0]],"r":null,"fill":"#7fb8d6","width":8.0},{"shape":"rect","pts":[[-15.0,-42.0],[15.0,-14.0]],"r":null,"fill":"#ffffff","width":4.0}],"angle":0.0,"grip":null},{"id":"syringe","name":"Syringe","use_for":"the trainer's tonic","shapes":[{"shape":"line","pts":[[-10.0,0.0],[-36.0,0.0]],"r":null,"fill":null,"width":7.0},{"shape":"line","pts":[[-36.0,-13.0],[-36.0,13.0]],"r":null,"fill":null,"width":7.0},{"shape":"rect","pts":[[-10.0,-12.0],[70.0,12.0]],"r":null,"fill":"#eef6f8","width":7.0},{"shape":"rect","pts":[[22.0,-6.0],[66.0,6.0]],"r":null,"fill":"#e05656","width":0.0},{"shape":"line","pts":[[-4.0,-22.0],[-4.0,22.0]],"r":null,"fill":null,"width":6.0},{"shape":"line","pts":[[70.0,0.0],[106.0,0.0]],"r":null,"fill":null,"width":3.0}],"angle":0.0,"grip":null},{"id":"apple","name":"Apple","use_for":"default for @do eat","shapes":[{"shape":"line","pts":[[6.0,-48.0],[10.0,-66.0]],"r":null,"fill":null,"width":6.0},{"shape":"poly","pts":[[35.3,-68.5],[35.2,-65.0],[32.2,-60.8],[27.0,-56.8],[21.0,-54.2],[15.7,-53.8],[12.7,-55.5],[12.8,-59.0],[15.8,-63.2],[21.0,-67.2],[27.0,-69.8],[32.2,-70.2]],"r":null,"fill":"#4f9a3a","width":5.0},{"shape":"circle","pts":[[6.0,-24.0]],"r":27.0,"fill":"#d93a2b","width":8.0}],"angle":0.0,"grip":null},{"id":"medal","name":"Medal","use_for":"handed over with @do give","shapes":[{"shape":"rect","pts":[[-12.0,-4.0],[12.0,48.0]],"r":null,"fill":"#2f5fb3","width":6.0},{"shape":"circle","pts":[[0.0,70.0]],"r":24.0,"fill":"#e8b923","width":8.0},{"shape":"circle","pts":[[0.0,70.0]],"r":13.0,"fill":null,"width":4.0}],"angle":0.0,"grip":null}]''')


def upgrade() -> None:
    conn = op.get_bind()
    have = {r[0] for r in conn.execute(sa.text("select item_id from catalog_item where kind = 'props'"))}
    for p in PROPS:
        if p["id"] not in have:
            conn.execute(sa.text("insert into catalog_item (kind, item_id, data) values ('props', :i, :d)"), {"i": p["id"], "d": json.dumps(p)})


def downgrade() -> None:
    pass  # the props are ordinary library data now: deleting them is the user's call
