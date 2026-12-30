# Make your own mascot or room

A model is one `.glb` file (binary glTF, exported by Blender and most 3D tools).
Copy it to the configuration folder of Home Assistant, then reload the page:

- mascots: `config/home_mascotte/mascots/my-robot.glb`
- rooms: `config/home_mascotte/rooms/my-garage.glb`

It appears in the appearance panel under the name of the file. Updates of the
integration never touch this folder. These files are served without a login on
your network, so put nothing private in them.

## Mascot

Any size works: the mascot is scaled to one unit and its feet put on the floor.
It must stand up (+Y) and look forward (+Z, "Front" in Blender).

The ready-made animations move the nodes below, by name. Every one is optional:
a missing part is simply not animated. The origin of a node is its joint, so put
the origin of an arm at the shoulder.

| Node | What it is |
|---|---|
| `body` | Everything above the legs. Parent of the face and the arms |
| `eye_l`, `eye_r` | Eyes (they blink) |
| `mouth` | Mouth, holding `mouth_smile` (at rest) and `mouth_open` (talking, it follows the voice) |
| `arm_l`, `arm_r` | Arms. `l` is the mascot's left, at +X |
| `hand_l`, `hand_r` | Inside the arm, where the cord, the crank or a tool is held |
| `leg_l`, `leg_r` | Legs, outside `body` |

Without arms, the mascot jumps and catches the cord or the crank with its mouth (`mouth`),
and holds its tools there.
"Goutte" is an example.

## Room

One unit is the height of a mascot. The back wall is around z = -1.9 and the
camera looks from the front, slightly from the right.

| Name | Kind | What it does |
|---|---|---|
| `anchor_mascot` | empty node | Where the mascot stands |
| `anchor_cord` | empty node | Where the top of the cord is tied |
| `anchor_lamp` | empty node | Where the light comes from |
| `spot_sit`, `spot_sleep` | empty node | Where it sits or sleeps, on top of the seat or bed |
| `spot_window` | empty node | Where it stands to look at the node named `window` |
| `anchor_crank` | empty node | Where the crank of the shutters stands, on the floor. Keep 1 unit free towards the middle of the room for the mascot. Without it: next to `spot_window` |
| `anchor_stove`, `anchor_tv`, `anchor_radio` | empty node | Where the stove, the television and the radio stand, on the floor. Without them: a free place is found |
| `spot_1`, `spot_2`… | empty node | Where it likes to stroll |
| `lamp…` | material | Shines when a light of the area is on |
| `sky…` | material | Pane of a window drawn on a plain wall: it becomes a hole. Put it just in front of the wall |

### The outside

The sky, the land, the rain and the snow are a 3D world of their own, all around the
house. They are not part of the room, so any model gets them with nothing to prepare:

- a real opening in a wall, a missing wall or see-through glass shows the outside;
- a window painted on a solid wall needs a pane with a `sky…` material;
- rain and snow never fall in the space taken by the model, nor in front of it.

The sun and the moon cross the `sky…` panes, or the whole picture without any.

### The shutters

The shutter and its crank are not part of the room either. When the area has a shutter,
a blind or a curtain in Home Assistant, they are added in front of each window: every
`sky…` pane, or else the node named `window` if it holds the frame of a real opening. A
room without either still gets the crank.

### The stove, the television and the radio

They are added too, only when the area has a heater, a television or a speaker. Without an
anchor, each one takes the free place of the floor closest to where it looks best. Up to
1 by 0.6 units each, and the pipe of the stove goes up to the ceiling.

Keep files light: the shipped ones weigh 0.2 to 0.5 MB, with no texture. The
shipped models are drawn by `tools/build-models.mjs` (`npm run models`), which can
serve as a template.
