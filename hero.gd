class_name HyperHero
extends Node3D
## A HyperLoot hero put together from the separate files, by the rules in models/wardrobe.json.
## Copy this file and the folder "models" into another Godot project to use him there:
##   var hero := HyperHero.new(); add_child(hero); hero.wear_set("plate"); hero.look.weapon = "maul"; hero.dress(); hero.move("Walk")
## He looks along +Z.

const PARTS := ["chest", "waist", "head", "hands", "feet"]
const EXTRAS := {"face": "faces", "eyes": "eyes", "ring": "rings", "neck": "necks", "weapon": "weapons", "left": "lefthand"}
const LOOPS := ["Idle", "Walk", "Run", "Sit", "Dance"]
const BLEND := 0.2

static var wardrobe: Dictionary = _read_wardrobe()
static var _clips := {} # movements of one variant only, shared by all heroes

var look := {"head": "none", "chest": "none", "waist": "none", "hands": "none", "feet": "none", "face": "aurum", "eyes": "opened", "ring": "gold-og", "neck": "none", "weapon": "none", "left": "none"}
var moving := "Idle"
var _pieces: Array[Dictionary] = []
var _weapon: Node3D
var _stroke := 0
var _stroke_left := 0.0


static func _read_wardrobe() -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string("res://models/wardrobe.json"))


static func item(kind: String, id: String) -> Dictionary:
	for o: Dictionary in wardrobe[EXTRAS.get(kind, kind)]:
		if o.id == id:
			return o
	return {}


## A whole set, with the face, eyes and jewel that belong to it.
func wear_set(id: String) -> void:
	for k: String in PARTS:
		look[k] = id if item(k, id) else "none"
	var head := item("head", look.head)
	look.face = head.face
	look.eyes = head.eyes
	var neck: Variant = item("chest", look.chest).neck
	look.neck = neck if neck else "none"
	dress()


## Puts on everything that `look` names.
func dress() -> void:
	for p in _pieces:
		p.root.queue_free()
	_pieces.clear()
	_weapon = null
	var build: String = item("chest", look.chest).build
	for k: String in PARTS:
		var it := item(k, look[k])
		var variant := "Build_" + build
		if k == "chest":
			variant = "Chest"
		elif k == "waist":
			variant = "Fits_" + look.chest
		elif k == "head":
			variant = "With_" + look.waist if ("With_" + look.waist) in it.variants else "Plain"
		_add_piece(it.file, variant)
	for k: String in EXTRAS:
		if look[k] == "none" or (k == "eyes" and item("face", look.face).get("ownEyes")):
			continue
		var node := _attach(item(k, look[k]))
		if k == "weapon":
			_weapon = node
	_play(0.0)


func _add_piece(file: String, variant: String) -> void:
	var root: Node3D = load("res://models/" + file).instantiate()
	var body: Node3D
	for c in root.get_children():
		if c.name == variant:
			body = c
		elif c is Node3D:
			root.remove_child(c)
			c.free()
	assert(body != null, "%s: no %s" % [file, variant])
	body.visible = true
	add_child(root)
	var skeletons := body.find_children("*", "Skeleton3D", true, false) # a file for "nothing" has only places, no bones
	var source: AnimationPlayer = root.find_children("*", "AnimationPlayer", true, false)[0]
	source.active = false
	# The first one moves everything and puts a bone back when a movement does not name it. The second one lays the left arm over it.
	var players: Array[AnimationPlayer] = []
	for i in 2:
		var p := AnimationPlayer.new()
		p.callback_mode_process = AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
		p.deterministic = i == 0
		root.add_child(p)
		p.root_node = p.get_path_to(root)
		p.add_animation_library("", AnimationLibrary.new())
		players.append(p)
	_pieces.append({"root": root, "file": file, "variant": variant, "body": body, "skeleton": skeletons[0] if skeletons else null, "source": source, "base": players[0], "arm": players[1]})


## One movement, without the tracks of the variants he does not wear. Null if the file does not have it.
func _clip(p: Dictionary, clip: String) -> Animation:
	var key := "%s|%s|%s" % [p.file, p.variant, clip]
	if not _clips.has(key):
		var made: Animation = null
		if p.source.has_animation(clip):
			var from: Animation = p.source.get_animation(clip)
			made = Animation.new()
			made.length = from.length
			for i in from.get_track_count():
				if String(from.track_get_path(i)).begins_with(p.variant + "/") and (not clip.begins_with("Left_") or _in_left_arm(p.skeleton, from.track_get_path(i))):
					from.copy_track(i, made)
			var first := clip.trim_prefix("Left_").get_slice("_", 0)
			made.loop_mode = Animation.LOOP_LINEAR if clip.begins_with("Left_") or first in LOOPS else Animation.LOOP_NONE
		_clips[key] = made
	return _clips[key]


## Godot gives the bones that a movement does not name a still track. Over the other movement these would hold the whole body.
func _in_left_arm(s: Skeleton3D, path: NodePath) -> bool:
	var b := s.find_bone(path.get_concatenated_subnames())
	while b >= 0:
		if s.get_bone_name(b).begins_with("ShoulderL"):
			return true
		b = s.get_bone_parent(b)
	return false


func _attach(it: Dictionary) -> Node3D:
	for p in _pieces:
		var s: Skeleton3D = p.skeleton
		if not s:
			var places: Array = p.body.find_children(it.socket + "__*", "Node3D", true, false)
			if places:
				var thing: Node3D = load("res://models/" + it.file).instantiate()
				places[0].add_child(thing)
				return thing
			continue
		for b in s.get_bone_count():
			if s.get_bone_name(b).begins_with(it.socket + "__"):
				var at := BoneAttachment3D.new()
				at.bone_name = s.get_bone_name(b)
				s.add_child(at)
				var node: Node3D = load("res://models/" + it.file).instantiate()
				at.add_child(node)
				return node
	push_error("%s: no %s" % [it.file, it.socket])
	return null


## Idle, Walk, Run, Sit, Dance. An attack that has begun is finished first.
func move(what: String) -> void:
	if what == moving:
		return
	moving = what
	if _stroke_left <= 0.0:
		_play(BLEND)


## One stroke. Called again and again he goes through all three.
func attack() -> void:
	if _stroke_left > 0.25:
		return
	_stroke = _stroke % 3 + 1
	_stroke_left = 1.2
	_play(0.1)


func attacking() -> bool:
	return _stroke_left > 0.0


func clip_names() -> Array[String]: # [the movement, what the left arm does over it]
	var what := "Attack" if attacking() else moving
	var hands_free := what in ["Run", "Sit", "Dance"] # the weapon is put away for these
	var hold: String = "" if look.weapon == "none" or hands_free else item("weapon", look.weapon).moves
	if what == "Attack" and look.left != "none":
		hold = wardrobe.withLeftHand.get(hold, hold)
	var base := what + ("_" + hold if hold else "") + ("_%d" % _stroke if what == "Attack" else "")
	var arm := "" if look.left == "none" or what == "Dance" else "Left_%s_%s" % [item("left", look.left).moves, what]
	return [base, arm]


func _play(blend: float) -> void:
	var names := clip_names()
	for p in _pieces:
		for i in 2:
			var player: AnimationPlayer = [p.base, p.arm][i]
			var clip: Animation = _clip(p, names[i]) if names[i] else null
			if not clip:
				player.stop()
				continue
			var library := player.get_animation_library("")
			if not library.has_animation(names[i]):
				library.add_animation(names[i], clip)
			player.play(names[i], blend)
			if blend == 0.0 or names[i].begins_with("Attack"):
				player.seek(0.0)
	if _weapon:
		_weapon.visible = attacking() or moving in ["Idle", "Walk"]


func _process(delta: float) -> void:
	if _stroke_left > 0.0:
		_stroke_left -= delta
		if _stroke_left <= 0.0:
			_play(BLEND)
	for p in _pieces: # all pieces take the same step, so they stay one hero
		p.base.advance(delta)
		if p.arm.is_playing():
			p.arm.advance(delta)
