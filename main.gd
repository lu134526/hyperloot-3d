extends Node3D
## The test scene: one hero to walk about with, a panel to change everything he wears, and friends to see how many the computer can take.

const WALK := 1.9
const RUN := 3.4
const ROWS := [["head", "Head"], ["chest", "Chest"], ["waist", "Waist"], ["hands", "Hands"], ["feet", "Feet"], ["face", "Face"], ["eyes", "Eyes"], ["ring", "Ring"], ["neck", "Neck"], ["weapon", "Right"], ["left", "Left"]]

var hero := HyperHero.new()
var camera := Camera3D.new()
var seat := MeshInstance3D.new()
var friends: Array[HyperHero] = []
var pickers := {}
var set_picker: OptionButton
var info := Label.new()
var pose := "" # Sit or Dance until he walks again
var yaw := 0.35
var pitch := 0.12
var distance := 5.2


func _ready() -> void:
	_stage()
	add_child(hero)
	hero.look.weapon = "maul"
	hero.look.left = "shield"
	hero.wear_set("plate")
	_panel()
	_refresh()


func _stage() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("6d7a68")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("e8e4ee")
	env.ambient_light_energy = 0.75
	var world := WorldEnvironment.new()
	world.environment = env
	add_child(world)
	for l: Array in [[Vector3(-1.5, 3, 4), Color("fff4e0"), 1.0, true], [Vector3(2, 3, -4), Color("dfe8ff"), 0.5, false]]:
		var sun := DirectionalLight3D.new()
		add_child(sun)
		sun.look_at_from_position(l[0], Vector3.ZERO)
		sun.light_color = l[1]
		sun.light_energy = l[2]
		sun.shadow_enabled = l[3]
		sun.directional_shadow_max_distance = 30.0
	var plane := PlaneMesh.new()
	plane.size = Vector2(60, 60)
	var board := Image.create(2, 2, false, Image.FORMAT_RGB8) # squares of one metre, so walking shows
	for x in 2:
		for y in 2:
			board.set_pixel(x, y, Color("59664f") if (x + y) % 2 else Color("616f57"))
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = ImageTexture.create_from_image(board)
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	mat.uv1_scale = Vector3(30, 30, 1)
	mat.roughness = 1.0
	var ground := MeshInstance3D.new()
	ground.mesh = plane
	ground.material_override = mat
	add_child(ground)
	var height: float = HyperHero.wardrobe.seat.height
	var box := BoxMesh.new()
	box.size = Vector3(0.56, height, 0.4)
	var wood := StandardMaterial3D.new()
	wood.albedo_color = Color("8a6a48")
	box.material = wood
	seat.mesh = box
	seat.position = Vector3(0, height / 2, -0.06)
	seat.visible = false
	hero.add_child(seat)
	camera.fov = 35
	add_child(camera)


# ---- the panel
func _panel() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	var back := PanelContainer.new()
	back.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE)
	back.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	back.custom_minimum_size.x = 330
	var frame := StyleBoxFlat.new()
	frame.bg_color = Color("2b2228")
	frame.set_content_margin_all(12)
	back.add_theme_stylebox_override("panel", frame)
	layer.add_child(back)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	back.add_child(scroll)
	var box := VBoxContainer.new()
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(box)
	var sets: Array = HyperHero.wardrobe.chest.map(func(o: Dictionary) -> Dictionary: return {"id": o.id, "name": "Nothing" if o.id == "none" else String(o.id).capitalize()})
	set_picker = _row(box, "Full set", sets, func(id: String) -> void: hero.wear_set(id))
	for r: Array in ROWS:
		var k: String = r[0]
		var list: Array = HyperHero.wardrobe[HyperHero.EXTRAS.get(k, k)].duplicate()
		if HyperHero.EXTRAS.has(k):
			list.push_front({"id": "none", "name": "Nothing"})
		if k == "weapon" or k == "head":
			box.add_child(HSeparator.new())
		pickers[k] = _row(box, r[1], list, func(id: String) -> void:
			hero.look[k] = id
			hero.dress())
	box.add_child(HSeparator.new())
	var grid := GridContainer.new()
	grid.columns = 2
	box.add_child(grid)
	_button(grid, "Sit (C)", _toggle.bind("Sit"))
	_button(grid, "Dance (V)", _toggle.bind("Dance"))
	_button(grid, "Fight (Space)", _fight)
	_button(grid, "Random mix (R)", _mix)
	_button(grid, "Add 10 friends", _more_friends)
	_button(grid, "Remove friends", _no_friends)
	info.position = Vector2(16, 12)
	info.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.6))
	info.add_theme_constant_override("outline_size", 6)
	layer.add_child(info)


func _row(box: Control, label: String, list: Array, chosen: Callable) -> OptionButton:
	var row := HBoxContainer.new()
	box.add_child(row)
	var text := Label.new()
	text.text = label
	text.custom_minimum_size.x = 62
	row.add_child(text)
	var pick := OptionButton.new()
	pick.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pick.clip_text = true
	pick.fit_to_longest_item = false
	pick.focus_mode = Control.FOCUS_NONE
	for o: Dictionary in list:
		pick.add_item(o.name)
		pick.set_item_metadata(-1, o.id)
	var go := func(i: int) -> void:
		pick.select(i)
		chosen.call(pick.get_item_metadata(i))
		_refresh()
	pick.item_selected.connect(go)
	for by: int in [-1, 1]:
		var b := Button.new()
		b.text = "‹" if by < 0 else "›"
		b.custom_minimum_size.x = 30
		b.focus_mode = Control.FOCUS_NONE
		b.pressed.connect(func() -> void: go.call(posmod(pick.selected + by, pick.item_count)))
		row.add_child(b)
		if by < 0:
			row.add_child(pick)
	return pick


func _button(box: Control, label: String, pressed: Callable) -> void:
	var b := Button.new()
	b.text = label
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b.focus_mode = Control.FOCUS_NONE
	b.pressed.connect(pressed)
	box.add_child(b)


func _refresh() -> void:
	for k: String in pickers:
		_select(pickers[k], hero.look[k])
	_select(set_picker, hero.look.chest)
	pickers.eyes.disabled = bool(HyperHero.item("face", hero.look.face).get("ownEyes", false))


func _select(pick: OptionButton, id: String) -> void:
	for i in pick.item_count:
		if pick.get_item_metadata(i) == id:
			pick.select(i)


# ---- what he does
func _toggle(what: String) -> void:
	pose = "" if pose == what else what


func _fight() -> void:
	pose = ""
	hero.attack()


func _random_look(who: HyperHero) -> void:
	for k: String in who.look:
		var list: Array = HyperHero.wardrobe[HyperHero.EXTRAS.get(k, k)].filter(func(o: Dictionary) -> bool: return o.id != "none")
		who.look[k] = list.pick_random().id
	who.dress()


func _mix() -> void:
	_random_look(hero)
	_refresh()


func _more_friends() -> void:
	for i in 10:
		var f := HyperHero.new()
		add_child(f)
		_random_look(f)
		var n := friends.size()
		f.position = Vector3((n % 5 - 2) * 1.7, 0, -2.5 - floorf(n / 5.0) * 1.8)
		f.move(["Idle", "Walk", "Run", "Dance"].pick_random())
		friends.append(f)


func _no_friends() -> void:
	for f in friends:
		f.queue_free()
	friends.clear()


func _process(delta: float) -> void:
	var way := Vector2(
		float(Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT)) - float(Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT)),
		float(Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN)) - float(Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP)))
	var fast := Input.is_physical_key_pressed(KEY_SHIFT)
	if way and not hero.attacking():
		pose = ""
		var dir := Vector3(way.x, 0, way.y).normalized().rotated(Vector3.UP, yaw)
		hero.rotation.y = lerp_angle(hero.rotation.y, atan2(dir.x, dir.z), 1.0 - exp(-12.0 * delta))
		hero.position += dir * (RUN if fast else WALK) * delta
		hero.move("Run" if fast else "Walk")
	else:
		hero.move(pose if pose else "Idle")
	seat.visible = hero.moving == "Sit" and not hero.attacking()
	var middle := hero.position + Vector3(0, 1.1, 0)
	camera.position = middle + Vector3(0, 0, distance).rotated(Vector3.RIGHT, -pitch).rotated(Vector3.UP, yaw)
	camera.look_at(middle)
	camera.h_offset = distance * 0.12
	info.text = "Walk: W A S D    Run: hold Shift    Fight: Space    Sit: C    Dance: V    Random: R\nCamera: drag    Zoom: mouse wheel\n%d frames per second    %d characters    Playing: %s" % [Engine.get_frames_per_second(), friends.size() + 1, "  +  ".join(hero.clip_names().filter(func(s: String) -> bool: return s != ""))]


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and event.button_mask:
		yaw -= event.relative.x * 0.008
		pitch = clampf(pitch + event.relative.y * 0.006, -0.1, 1.2)
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			distance = maxf(2.0, distance * 0.9)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			distance = minf(20.0, distance * 1.1)
	elif event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_SPACE: _fight()
			KEY_C: _toggle("Sit")
			KEY_V: _toggle("Dance")
			KEY_R: _mix()
