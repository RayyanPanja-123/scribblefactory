# Camera and World Tests

@set wheat-farm
@weather clear
@mood bright
@flow on
@cast general, scout
@item truck: army-truck stage center ready
@face general: proud
@do general: point
@cam wide hold
The general's truck waited in the golden wheat at dawn.
@face scout: worried
@do general: enter truck, scout: enter truck
They climbed in, and the scout begged him to slow down.
@mood tense
@sfx bass_impact
@face general: determined
@do truck: drive right
@cam on truck mount front push_in fast
The general floored it, and the road rushed straight at their faces.
@face scout: surprised
@do truck: drive right
The scout screamed as the golden fields blurred past them.
@do truck: drive right
@cam on truck mount behind
Behind them, the whole valley smeared away like wet paint.
@mood dark
@sfx metallic_riser
@item truck: state broken
@fx camshake 0.9 for 0.6
@fx debris on truck count 40
@fx dust on truck
@cam close push_in fast shake
Then the bridge collapsed ahead, and the truck slammed to a stop!
@face general: shocked
@face scout: shocked
@do general: exit truck, scout: exit truck
@fx dust on general
@fx dust on scout
The general and the scout crawled out of the wreck, coated in dust.
@mood bright
@set countryside
@weather clear
@cast general, scout
@face scout: worried
@do scout: double-take
@cam wide ascend on world
From above, the general and the scout could see exactly how far they had come.
@transition zoom
@set orchard
@weather clear
@cast general, scout
@face general: proud
@do general: smug-nod
@cam wide descend on world
And down in the orchard, the general and the scout finally laughed.
@face scout: proud
Then the dust fell off them.
