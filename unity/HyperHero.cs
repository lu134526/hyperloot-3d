// A HyperLoot hero put together from the separate files at run time, by the rules in wardrobe.json.
// Needs the packages glTFast (com.unity.cloud.gltfast) and Newtonsoft Json (com.unity.nuget.newtonsoft-json).
// NOT TESTED in the Unity Editor yet. For a hero who never changes clothes use a finished file from "characters" instead: it needs no script.
//
// 1. Copy the folder "models" to Assets/StreamingAssets/models
// 2. Put this component on an empty GameObject and choose a set
// 3. From another script: hero.Move("Walk"); hero.Attack(); hero.Look["chest"] = "divine"; await hero.Dress();
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using GLTFast;
using Newtonsoft.Json.Linq;
using UnityEngine;

public class HyperHero : MonoBehaviour
{
    static readonly string[] Parts = { "chest", "waist", "head", "hands", "feet" };
    static readonly Dictionary<string, string> Extras = new Dictionary<string, string> { { "face", "faces" }, { "eyes", "eyes" }, { "ring", "rings" }, { "neck", "necks" }, { "weapon", "weapons" }, { "left", "lefthand" } };
    static readonly HashSet<string> Loops = new HashSet<string> { "Idle", "Walk", "Run", "Sit", "Dance" };
    static JObject wardrobe;

    [Tooltip("plate, dragon, divine ... see the chest list in wardrobe.json")] public string set = "plate";
    public string weapon = "maul", left = "shield";
    public readonly Dictionary<string, string> Look = new Dictionary<string, string>();

    readonly List<Animation> bodies = new List<Animation>();
    readonly List<GltfImport> imports = new List<GltfImport>();
    GameObject weaponObject;
    string moving = "Idle";
    int stroke, dressing;
    float strokeLeft;

    static string Folder => Path.Combine(Application.streamingAssetsPath, "models");
    static JObject Item(string kind, string id) => (JObject)wardrobe[Extras.TryGetValue(kind, out var list) ? list : kind].FirstOrDefault(o => (string)o["id"] == id);

    async void Start()
    {
        try { await WearSet(set); }
        catch (Exception e) { Debug.LogException(e, this); }
    }

    /// A whole set, with the face, eyes and jewel that belong to it.
    public Task WearSet(string id)
    {
        // On Android and WebGL StreamingAssets are not plain files: read wardrobe.json with UnityWebRequest there.
        wardrobe ??= JObject.Parse(File.ReadAllText(Path.Combine(Folder, "wardrobe.json")));
        foreach (var k in Parts) Look[k] = Item(k, id) != null ? id : "none";
        var head = Item("head", Look["head"]);
        Look["face"] = (string)head["face"];
        Look["eyes"] = (string)head["eyes"];
        Look["ring"] = "gold-og";
        Look["neck"] = (string)Item("chest", Look["chest"])["neck"] ?? "none";
        Look["weapon"] = weapon;
        Look["left"] = left;
        return Dress();
    }

    /// Puts on everything that Look names.
    public async Task Dress()
    {
        var my = ++dressing;
        var next = new GameObject("Clothes");
        next.transform.SetParent(transform, false);
        next.SetActive(false);
        var animations = new List<Animation>();
        var used = new List<GltfImport>();
        GameObject held = null;
        var chest = Item("chest", Look["chest"]);
        foreach (var k in Parts)
        {
            var it = Item(k, Look[k]);
            var variant = k == "chest" ? "Chest" : k == "waist" ? "Fits_" + Look["chest"] : k == "head" ? (it["variants"].Any(v => (string)v == "With_" + Look["waist"]) ? "With_" + Look["waist"] : "Plain") : "Build_" + (string)chest["build"];
            var (root, animation) = await Load((string)it["file"], next.transform, used);
            // the file holds the same piece cut for several neighbours: keep the one that fits
            foreach (var t in root.GetComponentsInChildren<Transform>(true))
                if (t != null && (t.name.StartsWith("Fits_") || t.name.StartsWith("With_") || t.name.StartsWith("Build_") || t.name == "Plain") && t.name != variant) DestroyImmediate(t.gameObject);
            if (animation == null) continue;
            Prepare(animation, root);
            animations.Add(animation);
        }
        foreach (var k in Extras.Keys)
        {
            if (Look[k] == "none" || (k == "eyes" && Look["face"] != "none" && (bool?)Item("face", Look["face"])["ownEyes"] == true)) continue;
            var it = Item(k, Look[k]);
            var socket = next.GetComponentsInChildren<Transform>(true).First(t => t.name.StartsWith((string)it["socket"] + "__"));
            var (thing, _) = await Load((string)it["file"], socket, used);
            if (k == "weapon") held = thing;
        }
        if (my != dressing || this == null) { Destroy(next); used.ForEach(i => i.Dispose()); return; } // he has changed his mind meanwhile
        foreach (Transform old in transform) if (old.name == "Clothes" && old.gameObject != next) Destroy(old.gameObject);
        imports.ForEach(i => i.Dispose());
        imports.Clear(); imports.AddRange(used);
        bodies.Clear(); bodies.AddRange(animations);
        weaponObject = held;
        next.SetActive(true);
        Play(0);
    }

    static async Task<(GameObject, Animation)> Load(string file, Transform parent, List<GltfImport> used)
    {
        var import = new GltfImport();
        used.Add(import);
        var settings = new ImportSettings { AnimationMethod = AnimationMethod.Legacy };
        if (!await import.Load(new Uri(Path.Combine(Folder, file)), settings)) throw new Exception("Could not load " + file);
        var root = new GameObject(Path.GetFileNameWithoutExtension(file));
        root.transform.SetParent(parent, false);
        var instantiator = new GameObjectInstantiator(import, root.transform);
        await import.InstantiateMainSceneAsync(instantiator);
        return (root, instantiator.SceneInstance.LegacyAnimation);
    }

    static void Prepare(Animation a, GameObject root)
    {
        a.Stop();
        a.playAutomatically = false;
        a.cullingType = AnimationCullingType.AlwaysAnimate;
        var arm = root.GetComponentsInChildren<Transform>(true).FirstOrDefault(t => t.name.StartsWith("ShoulderL__"));
        foreach (AnimationState s in a)
        {
            var over = s.name.StartsWith("Left_");
            s.wrapMode = over || Loops.Contains(s.name.Split('_')[0]) ? WrapMode.Loop : WrapMode.ClampForever;
            if (!over) continue;
            s.layer = 1; // the left arm goes over the other movement
            if (arm != null) s.AddMixingTransform(arm, true);
        }
    }

    /// Idle, Walk, Run, Sit or Dance. An attack that has begun is finished first.
    public void Move(string what)
    {
        if (what == moving) return;
        moving = what;
        if (strokeLeft <= 0) Play(.2f);
    }

    /// One stroke. Called again and again he goes through all three.
    public void Attack()
    {
        if (strokeLeft > .25f) return;
        stroke = stroke % 3 + 1;
        strokeLeft = 1.2f;
        Play(.1f);
    }

    void Play(float blend)
    {
        if (bodies.Count == 0) return;
        var what = strokeLeft > 0 ? "Attack" : moving;
        var away = what == "Run" || what == "Sit" || what == "Dance"; // the weapon is put away for these
        var hold = Look["weapon"] == "none" || away ? "" : (string)Item("weapon", Look["weapon"])["moves"];
        if (what == "Attack" && Look["left"] != "none") hold = (string)wardrobe["withLeftHand"][hold] ?? hold;
        var clip = what + (hold == "" ? "" : "_" + hold) + (what == "Attack" ? "_" + stroke : "");
        var arm = Look["left"] == "none" || what == "Dance" ? "" : $"Left_{(string)Item("left", Look["left"])["moves"]}_{what}";
        foreach (var a in bodies)
        {
            if (what == "Attack") a[clip].time = 0;
            a.CrossFade(clip, blend, PlayMode.StopSameLayer);
            if (arm != "" && a[arm] != null) a.CrossFade(arm, blend, PlayMode.StopSameLayer);
            else foreach (AnimationState s in a) if (s.layer == 1 && s.enabled) a.Blend(s.name, 0, blend);
        }
        if (weaponObject != null) weaponObject.SetActive(!away);
    }

    void Update()
    {
        if (strokeLeft <= 0) return;
        strokeLeft -= Time.deltaTime;
        if (strokeLeft <= 0) Play(.2f);
    }

    void OnDestroy() => imports.ForEach(i => i.Dispose());
}
