# Unity

**Nobody has tested this in Unity yet.** The files follow the glTF 2.0 standard, and the script uses the documented glTFast 6 interface. Please open an issue if something does not work.

Unity cannot read `.glb` files by itself. Install the free package **glTFast** first: open the Package Manager, choose to add a package by name, and enter `com.unity.cloud.gltfast`.

## A hero who keeps his clothes on

1. Copy a file from `characters` into `Assets`, for example `characters/armed/plate-maul-shield.glb`.
2. Drag it into the scene.
3. Select the file and look for the animation setting in the Inspector. Choose Mecanim if you want to use an Animator Controller.
4. Set `Idle`, `Walk`, `Run`, `Sit` and `Dance` to loop. Imported clips are read-only, so you may have to duplicate them first.

There is one skeleton. The meshes are `Character`, and `Weapon` and `LeftHand` if he holds something.

## A hero who changes clothes

1. Also install the package `com.unity.nuget.newtonsoft-json`.
2. Copy the folder `models` to `Assets/StreamingAssets/models`. You can leave out the `.import` files, which are for Godot.
3. Copy `HyperHero.cs` into `Assets` and put it on an empty GameObject.
4. Choose a set, a weapon and a thing for the left hand in the Inspector, and press Play.

```csharp
hero.Move("Walk");
hero.Attack();
hero.Look["chest"] = "divine";
await hero.Dress();
```

- **Finished builds:** glTFast picks its shaders while the game runs, so Unity may leave them out of a build. If he is pink or missing in the build but fine in the Editor, look up shader inclusion in the glTFast manual.
- **Android and WebGL:** files in StreamingAssets cannot be read directly there. The script reads `wardrobe.json` directly, so change that line to use `UnityWebRequest`.

The rules behind the script are in [docs/models.md](../docs/models.md).
