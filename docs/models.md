# Putting a hero together from single pieces

This page is for programmers whose heroes change clothes in the game. [`hero.gd`](../hero.gd) does all of it for Godot, and [`HyperHero.cs`](../unity/HyperHero.cs) is the same for Unity. If your hero never changes clothes, use a file from `characters` instead.

Everything here is also in `models/wardrobe.json`, for your code to read.

## 1. Load five files

One each of `chest`, `waist`, `head`, `hands` and `feet`, all in the same place. For an empty slot use the file that ends in `none`.

## 2. Show one variant in each file

A file holds the same piece cut for several neighbours. Show the one that fits and hide or delete the others. If you show the wrong one, layers poke through each other.

| File | Variant to show |
|---|---|
| `chest` | `Chest`, the only one |
| `waist` | `Fits_<chest id>` |
| `head` | `With_<waist id>` if the file has it, otherwise `Plain` |
| `hands`, `feet` | `Build_<build of the chest>`: `robe`, `slim` or `bulk` |

## 3. Play the same movement in all five

Play the same clip at the same time in every piece, and they move as one hero. Each variant has its own skeleton, and its bone names end with the variant: `HandR__Build_slim`.

## 4. Hang the other things on their sockets

Put the file on the socket with no offset. Sockets end with the name of the variant too, such as `WeaponSocket__Build_slim`.

| Things | Socket | In the file |
|---|---|---|
| `faces`, `eyes` | `FaceSocket` | `head` |
| `rings` | `RingSocket` | `head` |
| `necks` | `NeckSocket` | `waist` |
| `weapons` | `WeaponSocket`, books on `BookSocket` | `hands` |
| `lefthand` | `LeftSocket`, `HangSocket` or `UprightSocket`: see `socket` in `wardrobe.json` | `hands` |

A face with `ownEyes` needs no eyes.

## 5. Movements for what he holds

`Idle`, `Walk` and `Attack` have one version for each kind of weapon, which is `moves` in `wardrobe.json`:

| Kind | Weapons |
|---|---|
| `Sword` | Short Sword, Falchion, Scimitar |
| `Longsword` | Long Sword, Katana. Rests on his shoulder |
| `Club` | Club, Mace |
| `Hammer` | Maul, Warhammer. Rests on his shoulder |
| `Staff` | Quarterstaff |
| `Wand` | Wand, Bone Wand, Ghost Wand, Grave Wand |
| `Book` | Book, Tome, Chronicle, Grimoire |

The names are `Idle_Hammer`, `Walk_Hammer`, `Attack_Hammer_1` and so on. Hide the weapon during `Run`, `Sit` and `Dance`.

## 6. The left arm

While he holds something in the left hand, play `Left_<kind>_<movement>` on top of the other movement, for the bones under `ShoulderL` only. The movements are `Idle`, `Walk`, `Run`, `Sit` and `Attack`. `Dance` needs none.

| Kind | Things |
|---|---|
| `Shield` | Shield |
| `Up` | Pan, Marshmallow, Rose |
| `Hang` | things that dangle, such as Carrot, Teddy and the mana bottles |
| `Perch` | the toad and the horse, which sit on his fist |

- Only the `chest` and `hands` files have these clips.
- Two-handed weapons need another attack while the left hand is busy: `Longsword` uses `Sword`, `Hammer` and `Staff` use `Club`.
- Godot adds still tracks for all the other bones when it imports a file. Leave those out, or they hold the whole body still. `hero.gd` shows how.
