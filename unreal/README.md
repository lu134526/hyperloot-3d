# Unreal Engine 5

**Nobody has tested this in Unreal yet.** The files follow the glTF 2.0 standard. Please open an issue if something does not work.

Use the files in `characters`, not the ones in `models`. The files in `models` hold many variants with a skeleton each, and Unreal would make hundreds of assets out of them.

## Bring in a hero

1. Make an empty folder in the Content Browser and drag in a file from `characters`, for example `characters/armed/plate-maul-shield.glb`.
2. In the import window, keep skeletal meshes and animations turned on. If there is an option to combine skeletal meshes, turn it on.
3. Expect one skeleton, a skeletal mesh, and an animation sequence for each movement.
4. Make a Blend Space or an Animation Blueprint with `Idle`, `Walk` and `Run`, and set these to loop.

He looks along +Z in the file, so you may have to turn the mesh inside your Character Blueprint until he faces the red arrow.

## Another outfit

Make a file for every outfit you need. See "Make your own hero" in the [main README](../README.md):

```
python tools/compose.py --set dragon --weapon warhammer --out dragon.glb
```

## Weapons that change in the game

1. Import a hero from `characters`, which has the movements for every kind of weapon.
2. Import the weapons you need from `models/weapons` as static meshes.
3. Attach the weapon to the bone `WeaponSocket`, or to `BookSocket` for books.
4. Play the movements of its kind, such as `Idle_Hammer`. The kinds are in [docs/models.md](../docs/models.md).

The gems on neck jewels are coloured with vertex colours. If they look white, use a material with a Vertex Color node.
