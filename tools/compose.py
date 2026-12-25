#!/usr/bin/env python3
"""Makes one ready-to-use .glb character from the separate files in models/.

The result has one skeleton, and the movements already fit what he holds.
Needs Python 3.9 or newer and nothing else.

  python tools/compose.py --set plate --weapon maul --left shield --out knight.glb
  python tools/compose.py --chest divine --head royal --face polaris --eyes blue --out queen.glb
  python tools/compose.py --set dragon --moves all --out dragon.glb
  python tools/compose.py --chest plate --head royal --split --out remix.glb
  python tools/compose.py --list head

--moves used   (default) Idle, Walk, Run, Sit, Dance, Attack_1..3, made for the weapon and the thing in the left hand.
               The weapon shrinks out of sight in Run, Sit and Dance.
--moves all    every movement for every kind of weapon. Attach weapons yourself to the bone WeaponSocket or BookSocket.
--split        for editing: head, chest, waist, hands, feet and the rest stay separate objects with materials of their own.
"""
import argparse, hashlib, json, math, struct, sys
from array import array
from pathlib import Path

MODELS = Path(__file__).resolve().parent.parent / "models"
PIECES = ["chest", "hands", "feet", "waist", "head"]
EXTRAS = {"face": "faces", "eyes": "eyes", "ring": "rings", "neck": "necks", "weapon": "weapons", "left": "lefthand"}
SIZE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
KIND = {5121: "B", 5123: "H", 5125: "I", 5126: "f"}
FPS = 30


class Glb:
    def __init__(self, path):
        data = path.read_bytes()
        n = struct.unpack_from("<I", data, 12)[0]
        self.j, self.bin = json.loads(data[20:20 + n]), data[28 + n:]

    def read(self, i):
        a = self.j["accessors"][i]
        v = self.j["bufferViews"][a["bufferView"]]
        code, width = KIND[a["componentType"]], SIZE[a["type"]]
        step = struct.calcsize(code) * width
        start, stride = v.get("byteOffset", 0) + a.get("byteOffset", 0), v.get("byteStride", step)
        out = array(code)
        if stride == step:
            out.frombytes(self.bin[start:start + step * a["count"]])
        else:
            out.frombytes(b"".join(self.bin[start + k * stride:start + k * stride + step] for k in range(a["count"])))
        return out


# ---- matrices, by columns as in glTF
def mul(a, b):
    return [sum(a[k * 4 + r] * b[c * 4 + k] for k in range(4)) for c in range(4) for r in range(4)]


def place(n):
    if "matrix" in n:
        return list(n["matrix"])
    (x, y, z, w), (a, b, c), t = n.get("rotation", [0, 0, 0, 1]), n.get("scale", [1, 1, 1]), n.get("translation", [0, 0, 0])
    return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0,
            2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
            2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, *t, 1]


def invert(m):
    a, b, c, d, e, f, g, h, i = m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]
    det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
    r = [(e * i - f * h) / det, (f * g - d * i) / det, (d * h - e * g) / det, 0, (c * h - b * i) / det, (a * i - c * g) / det, (b * g - a * h) / det, 0,
         (b * f - c * e) / det, (c * d - a * f) / det, (a * e - b * d) / det, 0]
    return r + [-(r[0 + k] * m[12] + r[4 + k] * m[13] + r[8 + k] * m[14]) for k in range(3)] + [1]


def close(a, b, by):
    return len(a) == len(b) and all(abs(x - y) <= by for x, y in zip(a, b))


class Character:
    def __init__(self, split=False):
        self.split = split
        self.bones, self.index = [], {}  # each bone: name, parent, node, world, moves {clip: {path: (times, values)}}
        self.buffer, self.views, self.accessors, self.seen = bytearray(), [], [], {}
        self.materials, self.textures, self.images, self.samplers, self.extensions = [], [], [], [], set()
        self.meshes, self.clips = {}, []

    # ---- bones: the same bone in two pieces becomes one, if it really is the same
    def add_bones(self, glb, kind, root, tail):
        j, to = glb.j, {}
        moves = {}
        for a in j.get("animations", []):
            if a["name"] not in self.clips:
                self.clips.append(a["name"])
            for c in a["channels"]:
                s = a["samplers"][c["sampler"]]
                moves.setdefault(c["target"]["node"], {}).setdefault(a["name"], {})[c["target"]["path"]] = (s["input"], s["output"])

        def walk(i, parent):
            n = j["nodes"][i]
            if "mesh" in n:
                return
            mine = {clip: {p: (glb.read(t), glb.read(v)) for p, (t, v) in paths.items()} for clip, paths in moves.get(i, {}).items()}
            name = n["name"][:-len(tail)] if n["name"].endswith(tail) else n["name"]
            old = self.index.get(name)
            if old is not None:
                o = self.bones[old]
                same = o["parent"] == parent and close(place(o["node"]), place(n), 1e-4) and o["moves"].keys() == mine.keys() and all(
                    o["moves"][c].keys() == mine[c].keys() and all(close(o["moves"][c][p][1], mine[c][p][1], 2e-3) for p in mine[c]) for c in mine)
                if not same:
                    name, old = f"{name}_{kind}", None
            if old is None:
                world = place(n) if parent is None else mul(self.bones[parent]["world"], place(n))
                old = self.index[name] = len(self.bones)
                self.bones.append({"name": name, "parent": parent, "node": n, "world": world, "moves": mine})
            to[i] = old
            for c in n.get("children", []):
                walk(c, old)

        for c in j["nodes"][root].get("children", []):
            walk(c, None)
        return to

    # ---- data
    def view(self, raw, target=None):
        key = (hashlib.sha256(raw).digest(), target)
        if key not in self.seen:
            self.buffer += b"\0" * (-len(self.buffer) % 4)
            v = {"buffer": 0, "byteOffset": len(self.buffer), "byteLength": len(raw)}
            if target:
                v["target"] = target
            self.buffer += raw
            self.views.append(v)
            self.seen[key] = len(self.views) - 1
        return self.seen[key]

    def store(self, data, kind, target=None, limits=False):
        a = {"bufferView": self.view(data.tobytes(), target), "componentType": {v: k for k, v in KIND.items()}[data.typecode], "count": len(data) // SIZE[kind], "type": kind}
        if limits:
            w = SIZE[kind]
            a["min"], a["max"] = [min(data[k::w]) for k in range(w)], [max(data[k::w]) for k in range(w)]
        key = json.dumps(a)
        if key not in self.seen:
            self.accessors.append(a)
            self.seen[key] = len(self.accessors) - 1
        return self.seen[key]

    @staticmethod
    def once(items, x):
        if x not in items:
            items.append(x)
        return items.index(x)

    def material(self, glb, i, part=""):
        j, m = glb.j, json.loads(json.dumps(glb.j["materials"][i]))
        if part:  # so a new colour on one piece leaves the others alone
            m["name"] = f"{part} {m.get('name', i)}"

        def fix(o):
            for k, v in o.items():
                if isinstance(v, dict):
                    if k.endswith("Texture"):
                        t = dict(j["textures"][v["index"]])
                        img = j["images"][t["source"]]
                        b = j["bufferViews"][img["bufferView"]]
                        at = b.get("byteOffset", 0)
                        t["source"] = self.once(self.images, {"bufferView": self.view(glb.bin[at:at + b["byteLength"]]), "mimeType": img["mimeType"]})
                        if "sampler" in t:
                            t["sampler"] = self.once(self.samplers, j["samplers"][t["sampler"]])
                        v["index"] = self.once(self.textures, t)
                    else:
                        fix(v)
        fix(m)
        self.extensions |= set(j.get("extensionsUsed", []))
        return self.once(self.materials, m)

    # ---- meshes: everything becomes skin of the one skeleton
    def add_mesh(self, part, glb, i, joints=None, bone=None, at=None):
        for p in glb.j["meshes"][i]["primitives"]:
            d = {k: glb.read(v) for k, v in p["attributes"].items()}
            n = len(d["POSITION"]) // 3
            if joints is not None:
                d["JOINTS_0"] = array("H", (joints[x] for x in d["JOINTS_0"]))
            else:  # a hard thing on a socket
                r = invert(at)
                for name, turn, move in (("POSITION", [at[0:3], at[4:7], at[8:11]], at[12:15]), ("NORMAL", [[r[0], r[4], r[8]], [r[1], r[5], r[9]], [r[2], r[6], r[10]]], None)):
                    out, s = array("f"), d[name]
                    for v in range(n):
                        x, y, z = s[v * 3:v * 3 + 3]
                        q = [turn[0][k] * x + turn[1][k] * y + turn[2][k] * z + (move[k] if move else 0) for k in range(3)]
                        if not move:
                            l = math.sqrt(sum(e * e for e in q)) or 1
                            q = [e / l for e in q]
                        out.extend(q)
                    d[name] = out
                d["JOINTS_0"], d["WEIGHTS_0"] = array("H", [bone, 0, 0, 0] * n), array("f", [1, 0, 0, 0] * n)
            q = {"attributes": {}, "material": self.material(glb, p["material"], part if self.split else "")}
            shade = glb.j["accessors"][p["attributes"]["COLOR_0"]]["type"] if "COLOR_0" in d else None
            for k, kind in (("POSITION", "VEC3"), ("NORMAL", "VEC3"), ("TEXCOORD_0", "VEC2"), ("COLOR_0", shade), ("JOINTS_0", "VEC4"), ("WEIGHTS_0", "VEC4")):
                if k in d:
                    q["attributes"][k] = self.store(d[k], kind, 34962, k == "POSITION")
            if "indices" in p:
                q["indices"] = self.store(glb.read(p["indices"]), "SCALAR", 34963)
            self.meshes.setdefault(part, []).append(q)

    def add_piece(self, path, kind, variant):
        glb = Glb(path)
        j = glb.j
        root = next(i for i in j["scenes"][0]["nodes"] if j["nodes"][i]["name"] == variant)
        to = self.add_bones(glb, kind, root, "__" + variant)
        for i in j["nodes"][root].get("children", []):
            n = j["nodes"][i]
            if "mesh" in n:
                skin = j["skins"][n["skin"]]
                joints = [to[x] for x in skin["joints"]]
                bind = glb.read(skin["inverseBindMatrices"])
                for k, b in enumerate(joints):  # the merged skeleton must stand exactly as this piece was made
                    assert close(bind[k * 16:k * 16 + 16], invert(self.bones[b]["world"]), 1e-3), (path.name, self.bones[b]["name"])
                self.add_mesh(kind.capitalize() if self.split else "Character", glb, n["mesh"], joints)

    def add_extra(self, part, path, socket):
        glb = Glb(path)
        bone = self.index[socket]

        def walk(i, m):
            n = glb.j["nodes"][i]
            m = mul(m, place(n))
            if "mesh" in n:
                self.add_mesh(part, glb, n["mesh"], bone=bone, at=m)
            for c in n.get("children", []):
                walk(c, m)
        for i in glb.j["scenes"][0]["nodes"]:
            walk(i, self.bones[bone]["world"])

    # ---- movements
    def length(self, clip):
        return max((t[-1] for b in self.bones for t, _ in b["moves"].get(clip, {}).values()), default=0)

    def movement(self, clip, over=None, hide=None, armed=False):
        tracks, end = [], self.length(clip)
        again = max(1, round(self.length(over) / end)) if over else 1
        for i, b in enumerate(self.bones):
            top = b["moves"].get(over, {}) if over else {}
            for path in ("translation", "rotation", "scale"):
                src = top.get(path) or b["moves"].get(clip, {}).get(path)
                if not src:
                    continue
                t, v = src
                if again > 1 and path not in top:  # a short loop under a longer one is played more than once
                    w, first = len(v) // len(t), len(t)
                    t, v = array("f", t), array("f", v)
                    for k in range(1, again):
                        t.extend(k * end + x for x in src[0][1:first])
                        v.extend(src[1][w:])
                tracks.append((i, path, t, v))
            if armed and b["name"] in ("WeaponSocket", "BookSocket"):
                s = .001 if hide else 1
                tracks.append((i, "scale", array("f", [0, max(end * again, 1 / FPS)]), array("f", [s] * 6)))
        return tracks

    def save(self, path, moves):
        nodes = []
        for b in self.bones:
            nodes.append({"name": b["name"], **{k: b["node"][k] for k in ("translation", "rotation", "scale", "matrix") if k in b["node"]}})
        for i, b in enumerate(self.bones):
            if b["parent"] is not None:
                nodes[b["parent"]].setdefault("children", []).append(i)
        roots, meshes = [i for i, b in enumerate(self.bones) if b["parent"] is None], []
        assert len(roots) == 1, "the pieces do not share one root"
        bind = array("f", (x for b in self.bones for x in invert(b["world"])))
        skin = {"inverseBindMatrices": self.store(bind, "MAT4"), "joints": list(range(len(self.bones))), "skeleton": roots[0]}
        scene = list(roots)
        for name, prims in self.meshes.items():
            meshes.append({"name": name, "primitives": prims})
            scene.append(len(nodes))
            nodes.append({"name": name, "mesh": len(meshes) - 1, "skin": 0})
        animations = []
        for name, tracks in moves.items():
            a = {"name": name, "channels": [], "samplers": []}
            for bone, p, t, v in tracks:
                a["samplers"].append({"input": self.store(t, "SCALAR", None, True), "output": self.store(v, "VEC4" if p == "rotation" else "VEC3"), "interpolation": "LINEAR"})
                a["channels"].append({"sampler": len(a["samplers"]) - 1, "target": {"node": bone, "path": p}})
            animations.append(a)
        j = {"asset": {"version": "2.0", "generator": "hyperloot-3d compose.py"}, "scene": 0, "scenes": [{"nodes": scene}], "nodes": nodes, "meshes": meshes, "skins": [skin], "animations": animations, "materials": self.materials,
             "accessors": self.accessors, "bufferViews": self.views, "buffers": [{"byteLength": len(self.buffer) + -len(self.buffer) % 4}]}
        for k, v in (("textures", self.textures), ("images", self.images), ("samplers", self.samplers), ("extensionsUsed", sorted(self.extensions))):
            if v:
                j[k] = v
        text = json.dumps(j, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        self.buffer += b"\0" * (-len(self.buffer) % 4)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(self.buffer), len(text), 0x4E4F534A) + text + struct.pack("<II", len(self.buffer), 0x004E4942) + self.buffer)


def compose(look, out, moves="used", split=False):
    w = json.loads((MODELS / "wardrobe.json").read_text(encoding="utf-8"))

    def item(kind, id):
        found = next((o for o in w[EXTRAS.get(kind, kind)] if o["id"] == id), None)
        if not found:
            sys.exit(f"There is no {kind} '{id}'. See: python tools/compose.py --list {kind}")
        return found
    chest, head = item("chest", look["chest"]), item("head", look["head"])
    for k, default in (("face", head["face"]), ("eyes", head["eyes"]), ("ring", "gold-og"), ("neck", chest["neck"] or "none"), ("weapon", "none"), ("left", "none")):
        look[k] = look.get(k) or default
    variants = {"chest": "Chest", "hands": "Build_" + chest["build"], "feet": "Build_" + chest["build"], "waist": "Fits_" + look["chest"],
                "head": "With_" + look["waist"] if "With_" + look["waist"] in head["variants"] else "Plain"}
    c = Character(split)
    for k in PIECES:
        c.add_piece(MODELS / item(k, look[k])["file"], k, variants[k])
    for k in EXTRAS:
        if look[k] == "none" or (k == "eyes" and look["face"] != "none" and item("face", look["face"]).get("ownEyes")):
            continue
        it = item(k, look[k])
        c.add_extra({"weapon": "Weapon", "left": "LeftHand"}.get(k, k.capitalize() if split else "Character"), MODELS / it["file"], it["socket"])
    if moves == "all":
        made = {clip: c.movement(clip) for clip in c.clips if not clip.startswith("Left_")}
    else:
        hold = item("weapon", look["weapon"])["moves"] if look["weapon"] != "none" else ""
        arm = item("left", look["left"])["moves"] if look["left"] != "none" else ""
        hit = w["withLeftHand"].get(hold, hold) if arm else hold
        tail, made = "_" + hold if hold else "", {}
        for name in ("Idle", "Walk", "Run", "Sit", "Dance"):
            away = name in ("Run", "Sit", "Dance")
            made[name] = c.movement(name + ("" if away else tail), f"Left_{arm}_{name}" if arm and name != "Dance" else None, away, bool(hold))
        for n in "123":
            made["Attack_" + n] = c.movement(f"Attack{'_' + hit if hit else ''}_{n}", f"Left_{arm}_Attack" if arm else None, False, bool(hold))
    c.save(Path(out), made)
    return c, made


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--set", default="none", help="a whole set; single pieces below go before it")
    for k in PIECES + list(EXTRAS):
        p.add_argument("--" + k)
    p.add_argument("--moves", choices=["used", "all"], default="used")
    p.add_argument("--split", action="store_true", help="keep every piece a separate object, for editing")
    p.add_argument("--out", default="character.glb")
    p.add_argument("--list", choices=PIECES + list(EXTRAS), help="show the ids of one kind")
    a = vars(p.parse_args())
    w = json.loads((MODELS / "wardrobe.json").read_text(encoding="utf-8"))
    if a["list"]:
        for o in w[EXTRAS.get(a["list"], a["list"])]:
            print(f"{o['id']:26}{o['name']}" + (f" (HyperLoot: {o['trait']})" if "trait" in o else ""))
        return
    look = {k: a[k] or (a["set"] if any(o["id"] == a["set"] for o in w[k]) else "none") for k in PIECES}
    if a["set"] != "none" and look["chest"] == "none" and not a["chest"]:
        sys.exit(f"There is no set '{a['set']}'. See: python tools/compose.py --list chest")
    look.update({k: a[k] for k in EXTRAS})
    c, made = compose(look, a["out"], a["moves"], a["split"])
    print(f"{a['out']}: {Path(a['out']).stat().st_size / 1e6:.1f} MB, {len(c.bones)} bones, {len(made)} movements")


if __name__ == "__main__":
    main()
