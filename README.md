# HyperLoot 3D

Animated 3D models of [HyperLoot](https://github.com/hyperloot-nft/hyperloot-assets) heroes as `.glb` files. Every piece of clothing, face, ring and weapon can be mixed with every other one, and layers are cut so that they do not poke through each other.

**Fan-made. Not an official HyperLoot project.**

![All sixteen sets](docs/sets.jpg)

## Try it in your browser

**[Open the fitting room](https://lu134526.github.io/hyperloot-3d/)**

Mix any clothes, faces, rings and weapons, or enter the number of a HyperLoot NFT to see it in 3D with all its traits. One button saves the character you see as a `.glb` file with 8 movements. In English, Thai and Japanese.

![The fitting room](docs/viewer.jpg)

To run it on your own computer, start `python -m http.server` in this folder and open http://localhost:8000. Opening the file with a double click does not work.

## Where to start

| You use | Do this | Tested |
|---|---|---|
| **Godot 4.8** | Import `project.godot` from this folder and press Play. You can walk about and change everything he wears | Yes, on Windows |
| **Unity** | Use a file from `characters`, or the script for changing clothes. See [unity/README.md](unity/README.md) | **Not yet** |
| **Unreal Engine 5** | Use a file from `characters`. See [unreal/README.md](unreal/README.md) | **Not yet** |
| **Blender 5.3** | File > Import > glTF 2.0, and choose a file from `characters`, or from `remix` to edit the clothes. See [Remix the clothes](#remix-the-clothes) | Yes, on Windows |
| **three.js or anything else** | Load a file from `characters` | All 20 load and move in three.js |

If you try it in Unity or Unreal, please open an issue and say how it went.

![The Godot scene](docs/godot.jpg)

## What is in here

| Folder | What it is |
|---|---|
| `characters` | 16 finished heroes, one for each set, with one skeleton and 43 movements. Best for a hero who keeps his clothes on |
| `characters/armed` | 4 examples who hold something, with 8 movements made for it |
| `remix` | the 16 sets again, with every piece a separate object. Best for changing colours and shapes in Blender. `body` is the hero without clothes, and `wool-extras` has the Strapped Sash, Wool Gloves and Wool Shoes, which belong to no set |
| `models` | every piece on its own: 88 clothing files, 18 weapons, 13 things for the left hand, 26 faces, 14 eyes, 10 rings, 3 neck jewels. Best for a player who changes clothes in the game |
| `models/wardrobe.json` | the list of all pieces and the rules for putting them together |
| `hero.gd`, `main.gd`, `main.tscn` | the Godot example |
| `viewer` | the fitting room, a web page that needs no server program. `nft-traits.json` holds the traits of the NFTs |
| `tools/compose.py` | makes a finished hero from any mix you like |

## Make your own hero

You need Python 3.9 or newer and nothing else.

```
python tools/compose.py --set plate --weapon maul --left shield --out knight.glb
python tools/compose.py --chest divine --head royal --face polaris --eyes blue --out queen.glb
```

`python tools/compose.py --list chest` shows the names you can use. It works for `chest`, `waist`, `head`, `hands`, `feet`, `face`, `eyes`, `ring`, `neck`, `weapon` and `left`.

The movements already fit what he holds: a hero with a maul and a shield rests the maul on his shoulder and carries the shield in front of him.

## Remix the clothes

Import a file from `remix` into Blender. `Head`, `Chest`, `Waist`, `Hands`, `Feet`, `Face`, `Eyes`, `Ring` and `Neck` are separate objects on one skeleton, so you can hide, delete, reshape or recolour one and leave the rest alone. What goes round the neck or over the shoulders is part of `Waist`.

![Left: Plate with the Royal crown. Right: the same file after changes in Blender](docs/remix.jpg)

- **Mix sets first, then edit.** The pieces are cut to fit each other, so let the script put them together: `python tools/compose.py --set plate --head royal --split --out remix.glb`
- **Colour:** every piece has materials of its own. Plain ones, such as `Chest PauldronRim`, have a Base Color to change. The others use a picture, which you can paint in Texture Paint.
- **Pictures can be shared** by pieces of the same set. To paint only one piece, first click the number next to the picture's name in its material to make a copy.
- **Shape:** move or sculpt the points that are there and they keep following the skeleton. New points need weights: use Weight Paint, or Data Transfer from the old shape.
- **Save:** File > Export > glTF 2.0. The skeleton and all 8 movements stay in the file.
- **On another character:** the clothes are made for this body. For another one you have to refit the shape and weight it to that skeleton.

## Movements

| Name | What it is | Repeats |
|---|---|---|
| `Idle`, `Walk`, `Run`, `Dance` | as they say. Walk and Run stay on the spot, so your game moves him: about 1.9 m/s and 3.4 m/s | yes |
| `Sit` | on a seat 0.28 m high, both feet on the ground, hands on his knees | yes |
| `Attack_1`, `Attack_2`, `Attack_3` | three strokes, 1.2 s each | no |

The 16 heroes in `characters` also have `Idle`, `Walk` and the attacks for each kind of weapon, such as `Idle_Hammer` or `Attack_Staff_2`. The kinds are in [docs/models.md](docs/models.md).

glTF files cannot say which movements repeat, so set that in your engine.

![Sitting, carrying, holding](docs/poses.jpg)

## Blender

Every movement is an action. Select the skeleton and choose one in the Action Editor.

Before you change to another action, go to Pose Mode, select all bones and use Pose > Clear Transform > All. Some movements leave out bones that stay at rest, and Blender would keep those bones where the last action left them.

The importer adds a small object called `Icosphere`. It is only Blender's shape for drawing bones and not part of the hero.

## Good to know

- One unit is one metre. He is about 2 m tall, stands on the ground at 0 and looks along +Z in the file.
- Cloth and the dragon's tail move as recorded in each movement. They are not simulated.
- The long Crimson and Divine robes reach up to 16 cm into the floor when he sits.
- Items called "of Skill" or "+1" look the same as the plain item.
- Twelve pieces have a name of their own here. HyperLoot calls Crimson "Hood", "Robe" and "Sash"; Obsidian "Linen Hood", "Linen Robe", "Linen Gloves" and "Linen Shoes"; Arcane "Silk Hood", "Silk Robe", "Wool Sash", "Silk Gloves" and "Silk Slippers". `trait` in `wardrobe.json` holds these names. All clothes, faces, eyes, rings and things to hold in the NFT collection have a model.

## Licence

The code and models are under the [MIT licence](LICENSE), so you may use them in games you sell. Keep the licence text with them. The original HyperLoot artwork is [CC0 1.0](https://github.com/hyperloot-nft/hyperloot-assets).

The fitting room uses [three.js](https://threejs.org), also under the MIT licence. Its licence text is in `viewer/three`.

Some items are based on other CC0 collections, such as Nouns, CrypToadz, Blitmap and Chain Runners. This project is not connected to any of them.


## Full-set character animation update

The 16 standalone GLBs in [characters](characters/) contain 28 finger joints and 113 clips per character. The original 43 clip names remain available, including the 5.2-second Dance. The 70 additional clips are baked for specific handle sizes. No viewer script is needed for finger movement.

Attach the matching weapon from [models/weapons](models/weapons/) to WeaponSocket with an identity local transform. Play the matching animation, for example Idle__longsword, Walk__longsword or Attack_1__longsword. Attack_2 and Attack_3 use the same double-underscore suffix. Hide or detach the weapon for Dance, Run and Sit.

Supported suffixes: longsword, katana, shortsword, falchion, scimitar, mace, club, maul, warhammer, quarterstaff, wand, ghostwand, bonewand, gravewand. Other weapons can use the original generic clips. These poses do not include live IK for custom handles. The armed examples are unchanged. The [web viewer](https://lu134526.github.io/hyperloot-3d/viewer/) exports a customized GLB with eight clips, 28 animated finger joints and the equipped items. Select the outfit and weapons before exporting. The 113-clip sets above are separate downloads.

Finger rig adapted from Handcraft. See [license and attribution](characters/Grip-license.txt).
