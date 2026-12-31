// Turns the latest view into moving models, health bars and effects
import {FACTORY, HQ, RULES, STRUCTURES, VEHICLES} from '../data.js'
import {angleTo, clamp} from '../sim/grid.js'
import {footprint, isWorking} from '../sim/factory.js'
import {fullHealth} from '../sim/sites.js'
import {THREE, factoryToWorld} from './scene.js'
import {createShield} from './shield.js'
import {createSmoke} from './smoke.js'
import {ENEMY, GUARD, LAMPS, MINE, WINDOWS, assembly, machineModel, model, shade, tint, wreckModel} from './models.js'

const ORDER_COLOURS = {move: 0x7ee08a, attack: 0xff6b5e, focus: 0xff6b5e, bombard: 0xffa53d, defend: 0x6bb6ff, retreat: 0xf5e36b, supply: 0xd9b36b, collect: 0xd9b36b, unload: 0xd9b36b, rally: 0x9fe6ff}
// With more vehicles selected, only the artillery still shows its range
const MOST_RANGES = 4
const REPAIR = 0x6fdc7c
const BUILDING = 0xf2c230
// Everything about wrecks and what they are collected for, like the supply orders
const SALVAGE = 0xd9b36b
// The middle position earns more, so it stands out while it's free
const CENTRE = 0xffd94a
// Steps between light and shadow, so vehicles fade when they drive into a forest
const SHADES = 8
// Below these shares of its health something smokes, and then burns
const SMOKES = 0.5
const BURNS = 0.25
const DUST = 0xa8926a
const FIRE = 0xff8a1f
// Health bars stay above cranes and masts
const TALL = {works: 7.6, radio: 9.9}
const SIZES = {hq: HQ.radius + 1, site: 4}

export function createActors({scene, camera}, side) {
	// Spectators see the first player in blue
	const home = Math.max(0, side)
	const actors = new Map()
	const effects = []
	const wreckPaint = new THREE.MeshLambertMaterial({color: 0x2c2a27})
	const landmark = new THREE.MeshBasicMaterial({color: ENEMY, transparent: true, opacity: 0.3, depthTest: false})
	const ghostGood = new THREE.MeshBasicMaterial({color: 0x7ee08a, transparent: true, opacity: 0.55})
	const ghostBad = new THREE.MeshBasicMaterial({color: 0xff6b5e, transparent: true, opacity: 0.55})
	const barShape = new THREE.PlaneGeometry(1, 1)
	const flash = new THREE.SphereGeometry(1, 12, 8)
	const cross = new THREE.ShapeGeometry(new THREE.Shape([[-1, -0.3], [-0.3, -0.3], [-0.3, -1], [0.3, -1], [0.3, -0.3], [1, -0.3], [1, 0.3], [0.3, 0.3], [0.3, 1], [-0.3, 1], [-0.3, 0.3], [-1, 0.3]].map(p => new THREE.Vector2(...p))))
	// Fire from a barrel along z: one long flame and short ones to the sides
	const flame = new THREE.BufferGeometry()
	{
		const corners = []
		const spike = (length, wide, turn, tilt) => {
			const g = new THREE.ConeGeometry(wide, length, 4).translate(0, length / 2, 0).rotateX(tilt).rotateZ(turn).toNonIndexed()
			corners.push(...g.attributes.position.array)
			g.dispose()
		}
		spike(1.5, 0.22, 0, Math.PI / 2)
		for (let i = 0; i < 5; i++) {
			spike(0.75, 0.13, i * Math.PI * 0.4, 0.75)
		}
		flame.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
	}
	// Shells and bombs fly nose first
	const shell = new THREE.CapsuleGeometry(0.16, 0.5, 3, 8).rotateX(Math.PI / 2)
	const shellPaint = new THREE.MeshLambertMaterial({color: 0x3a3d36})
	const shared = [flash, cross, flame]
	const smoke = createSmoke(scene)
	let clock = 0
	let ghost = null
	let ghostKey = ''

	const paint = (color, opacity = 1) => new THREE.MeshBasicMaterial({color, transparent: true, opacity, depthTest: false, depthWrite: false})

	const flagPaints = [paint(0x8fc0ff), paint(0xff8a80)]
	const disc = new THREE.CircleGeometry(1, 72)
	const circles = new Map()
	const paints = new Map()

	// A flat circle on the ground. Shapes and paints are kept, there are only a few different ones
	function circle(r, colour, filled) {
		if (!circles.has(r)) {
			circles.set(r, new THREE.RingGeometry(r - 0.55, r, 96))
		}
		if (!paints.has(colour)) {
			paints.set(colour, {line: paint(colour, 0.75), area: paint(colour, 0.07)})
		}
		const group = new THREE.Group()
		const line = new THREE.Mesh(circles.get(r), paints.get(colour).line)
		line.renderOrder = 6
		group.add(line)
		if (filled) {
			const area = new THREE.Mesh(disc, paints.get(colour).area)
			area.scale.setScalar(r)
			area.renderOrder = 6
			group.add(area)
		}
		group.rotation.x = -Math.PI / 2
		group.position.y = 0.25
		return group
	}

	// rings: [radius, colour, filled]. Only rebuilt when they change
	function showRanges(actor, rings) {
		const key = rings.join()
		if ((actor.ringKey ?? '') === key) {
			return
		}
		actor.ringKey = key
		actor.ranges?.forEach(r => actor.root.remove(r))
		actor.ranges = rings.map(ring => circle(...ring))
		actor.ranges.forEach(r => actor.root.add(r))
	}

	const weaponRings = (weapon, colour) => !weapon ? [] :
		[[weapon.range, colour, true], ...(weapon.minRange ? [[weapon.minRange, 0xff6b5e, false]] : [])]

	// Where a plane will fly: dashes on the ground that move along the path
	const route = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({color: 0xffd94a, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide}))
	route.renderOrder = 6
	route.frustumCulled = false
	route.visible = false
	scene.add(route)
	const DASH = 6
	const GAP = 4

	function drawRoute(points) {
		const corners = []
		// How far into the pattern of dashes the path starts
		let at = clock * 14 % (DASH + GAP) - DASH - GAP
		for (let i = 1; i < points.length; i++) {
			const [a, b] = [points[i - 1], points[i]]
			const length = Math.hypot(b.x - a.x, b.z - a.z)
			const [dx, dz] = [(b.x - a.x) / length, (b.z - a.z) / length]
			for (let start = at; start < length; start += DASH + GAP) {
				const from = Math.max(0, start)
				const to = Math.min(length, start + DASH)
				if (to > from) {
					const corner = (d, side) => [a.x + dx * d - dz * side, 0.4, a.z + dz * d + dx * side]
					const [p, q, r, s] = [corner(from, 0.45), corner(from, -0.45), corner(to, 0.45), corner(to, -0.45)]
					corners.push(...p, ...q, ...r, ...q, ...s, ...r)
				}
			}
			at = (at - length) % (DASH + GAP)
		}
		route.geometry.dispose()
		route.geometry = new THREE.BufferGeometry()
		route.geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
	}

	const area = new THREE.Mesh(disc, paint(0xffd94a, 0.3))
	area.rotation.x = -Math.PI / 2
	area.renderOrder = 6
	area.visible = false
	scene.add(area)

	// Bars and rings are drawn over trees, so units in a forest can still be found by their owner
	// two: a second bar under the first, in this colour. small: for wrecks
	function addMarks(actor, size, mine, two, small, neutral) {
		const ring = new THREE.Mesh(new THREE.RingGeometry(size, size + 0.3, 32), paint(mine ? 0xffffff : 0xff6b5e))
		ring.rotation.x = -Math.PI / 2
		ring.position.y = 0.15
		ring.renderOrder = 6
		ring.visible = false
		const bar = new THREE.Group()
		bar.position.y = actor.height
		bar.quaternion.copy(camera.quaternion)
		const width = small ? 1.8 : Math.max(2.6, size * 1.1)
		const thick = small ? 0.6 : 1
		const addBar = (colour, y) => {
			const back = new THREE.Mesh(barShape, paint(0x101410, 0.8))
			const fill = new THREE.Mesh(barShape, paint(colour))
			back.scale.set(width + 0.2 * thick, 0.6 * thick, 1)
			fill.scale.set(width, 0.36 * thick, 1)
			back.position.y = fill.position.y = y
			back.renderOrder = 7
			fill.renderOrder = 8
			const both = new THREE.Group()
			both.add(back, fill)
			bar.add(both)
			return fill
		}
		const fill = addBar(small ? SALVAGE : neutral ? GUARD : mine ? 0x6fdc7c : 0xff6b5e, 0)
		const second = two ? addBar(two, -0.75) : null
		actor.root.add(ring, bar)
		Object.assign(actor, {ring, bar, fill, second, width})
	}

	function addActor(key, look, {mine, neutral, size, height, two, small, marks = true, build = () => model(look, mine, neutral)}) {
		const {group, turret, moves = [], muzzles = []} = build()
		const root = new THREE.Group()
		root.add(group)
		scene.add(root)
		const state = {dt: 0, time: Math.random() * 60, roll: 0, left: 0, right: 0, steer: 0, raise: 0, lift: 0, kicks: [0, 0], spin: 0, turned: 0, busy: 0, work: Math.random() * 60, progress: 0.5, pace: 0}
		const actor = {root, body: group, turret, moves, muzzles, state, shots: 0, look, height: height ?? 3.4, fresh: true, goal: {x: 0, z: 0, y: 0, rot: 0, aim: 0}}
		if (marks) {
			addMarks(actor, size, mine, two, small, neutral)
		}
		actors.set(key, actor)
		return actor
	}

	function remove(key) {
		const actor = actors.get(key)
		scene.remove(actor.root)
		// Shared shapes stay, marks belong to one actor
		actor.ring?.geometry.dispose()
		actor.ring?.material.dispose()
		actor.bar?.traverse(o => o.material?.dispose())
		actor.shield?.dispose()
		dropLine(actor)
		actors.delete(key)
	}

	function fillBar(actor, fill, share) {
		fill.scale.x = Math.max(0.01, actor.width * share)
		fill.position.x = (share - 1) * actor.width / 2
	}

	function setBar(actor, share, always) {
		actor.bar.visible = always || share < 0.995
		fillBar(actor, actor.fill, share)
	}

	// Get the actor for a key, replaced when it should look different
	function ensure(key, look, options, alive) {
		alive.add(key)
		if (actors.has(key) && actors.get(key).look !== look) {
			remove(key)
		}
		return actors.get(key) ?? addActor(key, look, options)
	}

	function dropLine({line}) {
		if (line) {
			scene.remove(line)
			for (const o of [line, ...line.children]) {
				o.geometry.dispose()
				o.material.dispose()
			}
		}
	}

	// A line through everything the unit was told to do, with a dot at each stop
	function showOrder(actor, unit, selected) {
		const stops = selected && unit.order ? [unit.order, ...unit.queue ?? []] : []
		const key = stops.map(s => `${s.type} ${s.x} ${s.z}`).join()
		if ((actor.lineKey ?? '') === key) {
			return
		}
		actor.lineKey = key
		dropLine(actor)
		actor.line = null
		if (!stops.length) {
			return
		}
		const points = stops.flatMap((s, i) => i ? [stops[i - 1].x, 0.5, stops[i - 1].z, s.x, 0.5, s.z] : [unit.x, 0.5, unit.z, s.x, 0.5, s.z])
		const colours = stops.flatMap(s => {
			const {r, g, b} = new THREE.Color(ORDER_COLOURS[s.type])
			return [r, g, b, r, g, b]
		})
		const look = {vertexColors: true, transparent: true, depthTest: false}
		const lines = new THREE.BufferGeometry()
		lines.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
		lines.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
		const ends = new THREE.BufferGeometry()
		ends.setAttribute('position', lines.attributes.position)
		ends.setAttribute('color', lines.attributes.color)
		ends.setIndex(stops.map((s, i) => i * 2 + 1))
		actor.line = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({...look, opacity: 0.6}))
		actor.line.add(new THREE.Points(ends, new THREE.PointsMaterial({...look, size: 7, sizeAttenuation: false})))
		for (const o of [actor.line, actor.line.children[0]]) {
			o.renderOrder = 6
			o.frustumCulled = false
		}
		scene.add(actor.line)
	}

	function sync(view, selection) {
		const alive = new Set()
		const few = view.units.filter(u => selection.has(u.id)).length <= MOST_RANGES
		for (const u of view.units) {
			const def = VEHICLES[u.type]
			const mine = u.owner === home
			const actor = ensure(u.id, u.type, {mine, size: def.radius + 0.4, two: def.scrap && SALVAGE}, alive)
			Object.assign(actor.goal, {x: u.x, z: u.z, rot: u.rot, aim: u.aim})
			// How far a jeep is from becoming a truck
			const collecting = u.scrap > 0 || u.order?.type === 'collect'
			setBar(actor, u.hp / def.hp, selection.has(u.id) || collecting)
			if (actor.second) {
				actor.second.parent.visible = collecting
				fillBar(actor, actor.second, (u.scrap ?? 0) / def.scrap)
			}
			actor.ring.visible = selection.has(u.id) || !!u.silent
			// Silent units keep a purple ring, so it's clear why they don't shoot
			actor.ring.material.color.set(u.silent ? 0xc58bff : mine ? 0xffffff : 0xff6b5e)
			actor.ring.material.opacity = selection.has(u.id) ? 1 : 0.5
			showOrder(actor, u, selection.has(u.id))
			showRanges(actor, selection.has(u.id) && (few || u.type === 'artillery') ? weaponRings(def.weapon, mine ? 0xffffff : 0xff6b5e) : [])
			actor.repairing = mine && u.repairing
			actor.hidden = !!u.hidden
			actor.radius = def.radius
			actor.health = u.hp / def.hp
		}
		for (const h of view.hqs) {
			const mine = h.owner === home
			const actor = ensure(h.id, 'hq', {mine, size: SIZES.hq, height: 11}, alive)
			// A gun that hasn't been used yet points at the battlefield
			const ahead = h.owner ? -Math.PI / 2 : Math.PI / 2
			Object.assign(actor.goal, {x: h.x, z: h.z, rot: ahead, aim: h.aim || ahead})
			setBar(actor, (h.hp ?? HQ.hp) / HQ.hp, h.seen)
			actor.health = h.seen ? h.hp / HQ.hp : 1
			actor.ring.visible = selection.has(h.id)
			showRanges(actor, selection.has(h.id) ? [...weaponRings(HQ.weapon, mine ? 0xffffff : 0xff6b5e), [RULES.repair.range + HQ.radius, REPAIR, false]] : [])
			if (actor.seen !== h.seen) {
				// Out of sight it is only a faint outline above the fog
				remove(h.id)
				const next = ensure(h.id, 'hq', {mine, size: SIZES.hq, height: 11}, alive)
				next.seen = h.seen
				Object.assign(next.goal, actor.goal)
				setBar(next, (h.hp ?? HQ.hp) / HQ.hp, h.seen)
				if (!h.seen) {
					tint(next.body, landmark).traverse(o => o.renderOrder = 9)
				}
			}
		}
		for (const s of view.sites) {
			const look = !s.kind ? 'pad' : s.status === 'active' ? s.kind : 'works'
			const mine = s.side === 'mine'
			const neutral = s.side === 'guard'
			const def = STRUCTURES[look]
			// How far the enemy is with building isn't known
			const progress = look === 'works' ? s.progress : undefined
			// The same building in another colour
			if (actors.has(s.id) && actors.get(s.id).owner !== s.owner) {
				remove(s.id)
			}
			const actor = ensure(s.id, look, {mine, neutral, size: SIZES.site, height: TALL[look] ?? 6, two: progress !== undefined && BUILDING}, alive)
			actor.owner = s.owner
			if (s.safe > 0 && !actor.shield) {
				actor.shield = createShield()
				actor.root.add(actor.shield.group)
			}
			actor.shield?.set(s.safe ?? 0)
			// The front is always on the side of the one who looks
			Object.assign(actor.goal, {x: s.x, z: s.z, rot: side === 1 ? Math.PI : 0, aim: s.aim ?? 0})
			setBar(actor, s.kind ? s.hp / fullHealth(s) : 1, look === 'works')
			if (actor.second) {
				fillBar(actor, actor.second, progress ?? 0)
			}
			// Out of sight it is only a memory, so nothing moves there
			actor.still = !s.seen
			actor.health = s.seen && s.kind ? s.hp / fullHealth(s) : 1
			actor.state.progress = progress ?? 0.5
			actor.busy = look === 'works' ? s.status === 'building' : look === 'depot' && s.seen && view.units.some(u => u.owner === s.owner && Math.hypot(u.x - s.x, u.z - s.z) < RULES.repair.range + def.radius)
			actor.ring.visible = true
			actor.ring.material.color.set(mine ? MINE : s.side === 'enemy' ? ENEMY : neutral ? GUARD : s.centre ? CENTRE : s.seen ? 0xffffff : 0x9aa294)
			actor.ring.material.opacity = selection.has(s.id) ? 1 : 0.45
			showRanges(actor, !selection.has(s.id) || !def ? [] :
				look === 'depot' ? [[RULES.repair.range + def.radius, REPAIR, true]] : weaponRings(def.weapon, mine ? 0xffffff : neutral ? GUARD : 0xff6b5e))
		}
		for (const s of view.shells) {
			alive.add(s.id)
			if (!actors.has(s.id)) {
				const root = new THREE.Mesh(shell, shellPaint)
				root.scale.setScalar(1.5)
				scene.add(root)
				actors.set(s.id, {root, look: 'shell', fresh: true, goal: {}})
			}
			Object.assign(actors.get(s.id).goal, {x: s.x, z: s.z, y: s.y})
		}
		for (const f of view.flights) {
			const actor = ensure(f.id, f.type, {mine: f.owner === home, marks: false}, alive)
			if (!actor.plane) {
				// Turned first, then the nose goes down, then it leans
				actor.plane = true
				actor.body.rotation.order = 'YXZ'
			}
			actor.falling = f.falling
			Object.assign(actor.goal, {x: f.x, z: f.z, y: f.y, rot: f.rot})
		}
		for (const w of view.wrecks) {
			const key = `w${w.id}`
			const useful = w.left !== undefined
			// After the match even the enemy's wrecks have a timer, so they are drawn anew
			const actor = ensure(key, `wreck ${w.type} ${useful}`, {mine: true, marks: useful, size: VEHICLES[w.type].radius ?? 3, height: 2.6, small: true, build: () => wreckModel(w.type, wreckPaint)}, alive)
			actor.body.rotation.z = 0.12
			if (useful) {
				actor.ring.visible = true
				actor.ring.material.color.set(SALVAGE)
				actor.ring.material.opacity = 0.6
				setBar(actor, w.left, true)
			}
			Object.assign(actor.goal, {x: w.x, z: w.z, rot: w.rot, y: -0.15})
		}
		const machines = view.factories ? view.factories.flatMap((me, owner) => me.machines.map(m => [m, owner, me])) : view.me.machines.map(m => [m, side, view.me])
		for (const [m, owner, me] of machines) {
			const {w, h} = footprint(m)
			const at = factoryToWorld(owner, m.x + w / 2, m.y + h / 2)
			alive.add(m.id)
			if (m.rally) {
				const isNew = !actors.has(`rally${m.id}`)
				const flag = ensure(`rally${m.id}`, 'flag', {mine: owner === home, marks: false}, alive)
				if (isNew) {
					// Often stands where nothing is in sight, so it is drawn above the fog
					tint(flag.body, flagPaints[owner === home ? 0 : 1]).traverse(o => o.renderOrder = 9)
				}
				Object.assign(flag.goal, {x: m.rally.x, z: m.rally.z})
			}
			if (!actors.has(m.id)) {
				// Grid columns run along z, rows along x
				const body = machineModel(m.type, h * FACTORY.cell, w * FACTORY.cell, side === 1)
				const root = new THREE.Group()
				root.add(body)
				scene.add(root)
				const actor = {root, body, look: m.type, fresh: true, height: 7, goal: {rot: body.rotation.y}}
				addMarks(actor, Math.max(w, h) * 1.5, true)
				actors.set(m.id, actor)
			}
			const actor = actors.get(m.id)
			Object.assign(actor.goal, {x: at.x, z: at.z})
			actor.body.scale.y = 0.15 + 0.85 * m.built
			const working = isWorking(me, m)
			Object.assign(actor, {parts: actor.body.userData, working})
			if (actor.parts.lamp) {
				actor.parts.lamp.material = LAMPS[working ? 'working' : m.built < 1 ? 'idle' : m.waiting || m.paused ? 'waiting' : !m.on || m.queue.length ? 'stopped' : 'idle']
			}
			if (actor.parts.windows) {
				actor.parts.windows.material = WINDOWS[working ? 'on' : 'off']
			}
			showWork(actor, m, owner === home, h * FACTORY.cell, w * FACTORY.cell)
			// An idle machine has nothing to show
			setBar(actor, m.built < 1 ? m.built : m.work || 1, false)
			actor.fill.material.color.set(m.built < 1 ? BUILDING : 0x6fdc7c)
			actor.ring.visible = selection.has(m.id) || !m.on
			actor.ring.material.color.set(m.on ? 0xffffff : 0xff6b5e)
		}
		for (const key of [...actors.keys()]) {
			if (!alive.has(key)) {
				remove(key)
			}
		}
	}

	function addEffect(object, life, update) {
		scene.add(object)
		effects.push({object, life, age: 0, update})
	}

	function nearest([x, z], wanted, best = 5) {
		let found = null
		for (const a of actors.values()) {
			const far = wanted(a) ? Math.hypot(a.root.position.x - x, a.root.position.z - z) : best
			if (far < best) {
				[found, best] = [a, far]
			}
		}
		return found
	}

	// Where a shot ends: at the wall of a building, not in the middle of it
	function surface([x, z], high, from) {
		const at = new THREE.Vector3(x, high, z)
		const building = from && high < 2 && nearest([x, z], a => a.look === 'hq' || a.look in STRUCTURES || a.look === 'works', 0.5)
		if (building) {
			const away = Math.hypot(from[0] - x, from[1] - z) || 1
			const r = building.look === 'hq' ? 4.6 : 2.4
			at.set(x + (from[0] - x) / away * r, building.look === 'hq' ? 2.4 : 1.3, z + (from[1] - z) / away * r)
		}
		return at
	}

	// The gun that fired jumps back and smokes. Returns the end of its barrel
	function recoil({from, to, by, heavy, high}) {
		const actor = nearest(from, a => a.look === by && a.muzzles?.length)
		if (!actor) {
			return null
		}
		const {state, muzzles} = actor
		const n = actor.shots++ % muzzles.length
		const at = muzzles[n].getWorldPosition(new THREE.Vector3())
		if (to && high) {
			// Guns point up at planes, and come down a moment later
			actor.lift = Math.min(1.35, Math.atan2(high - at.y, Math.hypot(to[0] - at.x, to[1] - at.z)))
			actor.liftUntil = clock + 1.2
			state.lift = actor.lift
			actor.moves.forEach(move => move(state))
			muzzles[n].getWorldPosition(at)
		}
		state.kicks[n] = 1
		state.spin = 1
		if (heavy) {
			const ahead = muzzles[n].getWorldDirection(new THREE.Vector3())
			for (let i = 0; i < (by === 'artillery' ? 7 : 3); i++) {
				const fast = 2 + Math.random() * 4
				smoke.puff(at.x, at.y, at.z, by === 'artillery' ? 0.45 : 0.24, 0.55, {life: 0.4 + Math.random() * 0.5, speed: [ahead.x * fast + Math.random() - 0.5, ahead.y * fast + 0.6, ahead.z * fast + Math.random() - 0.5]})
			}
		}
		return muzzles[n]
	}

	// Wheels and tracks follow the way the model really moved, guns and buildings live on their own
	function bringToLife(actor, moved, turned, dt) {
		const {state} = actor
		const calm = Math.min(1, dt * 5)
		state.dt = dt
		state.time += dt
		state.kicks = state.kicks.map(k => Math.max(0, k - dt * 5 * (0.25 + k)))
		state.spin = Math.max(0, state.spin - dt * 0.7)
		state.turned += state.spin * dt * 26
		state.lift += ((clock < actor.liftUntil ? actor.lift : 0) - state.lift) * Math.min(1, dt * 14)
		state.busy += ((actor.busy ? 1 : 0) - state.busy) * Math.min(1, dt * 2.5)
		state.work += dt * state.busy
		if (actor.radius) {
			state.roll += moved
			state.left += moved - turned * 1.15
			state.right += moved + turned * 1.15
			const speed = Math.abs(moved) / dt
			state.steer += (clamp(turned / dt * 0.8, -1, 1) - state.steer) * calm
			state.raise += ((speed > 0.4 ? 0 : 1) - state.raise) * Math.min(1, dt * 2.5)
			actor.dustIn = (actor.dustIn ?? 0) - dt
			if (speed > 3 && actor.dustIn <= 0 && smoke.busy() < 0.5) {
				actor.dustIn = 0.13
				const {x, z} = actor.root.position
				const [sin, cos] = [Math.sin(actor.body.rotation.y), Math.cos(actor.body.rotation.y)]
				const side = Math.random() < 0.5 ? -1 : 1
				smoke.puff(x - sin * 1.6 + cos * side, 0.3, z - cos * 1.6 - sin * side, 0.3, 0, {tint: DUST, life: 0.7, speed: [-sin * 0.8, 0.7, -cos * 0.8]})
			}
		}
		actor.moves.forEach(move => move(state))
	}

	// Smoke from badly damaged things, and flames shortly before the end
	function showDamage(actor, dt) {
		actor.burnIn = (actor.burnIn ?? 0) - dt
		if (actor.burnIn > 0 || smoke.busy() > 0.75) {
			return
		}
		actor.burnIn = (actor.radius ? 0.14 : 0.07) * (0.7 + Math.random() * 0.6)
		const large = !actor.radius
		const wide = 0.7
		// Always from the same spot of a building, so it looks like a column
		const off = large ? actor.look === 'hq' ? 2.6 : 1.2 : 0
		const [x, z] = [actor.root.position.x + off + (Math.random() - 0.5) * wide, actor.root.position.z + off + (Math.random() - 0.5) * wide]
		const y = large ? actor.look === 'hq' ? 4.4 : 2 : 1.4
		smoke.puff(x, y, z, large ? 0.8 : 0.42, 0.08 + Math.random() * 0.1, {life: large ? 2.2 : 1.4})
		if (actor.health < BURNS) {
			smoke.puff(x, y - 0.2, z, large ? 0.6 : 0.34, 0, {tint: FIRE, life: 0.45, speed: [0, 2, 0]})
		}
	}

	function play(event) {
		if (event.type === 'boom') {
			const ball = new THREE.Mesh(flash, new THREE.MeshBasicMaterial({color: 0xffb347, transparent: true, depthWrite: false}))
			ball.position.set(event.x, 0.8, event.z)
			ball.renderOrder = 9
			addEffect(ball, 0.3, k => {
				ball.scale.setScalar(event.size * (0.3 + 0.45 * Math.sqrt(k)))
				ball.material.opacity = 0.9 * (1 - k)
				ball.material.color.setRGB(1, 0.7 - k * 0.45, 0.28 * (1 - k))
			})
			// Bits fly around, dust and smoke stay for a moment
			const {x, z, size} = event
			for (let i = 0; i < size * 3; i++) {
				const [a, far] = [Math.random() * 6.3, 2 + Math.random() * size * 1.6]
				smoke.puff(x, 0.8, z, 0.1 + Math.random() * 0.05 * size, 0.06 + Math.random() * 0.1, {life: 1.1, falls: true, speed: [Math.cos(a) * far, 5 + Math.random() * size * 1.2, Math.sin(a) * far]})
			}
			for (let i = 0; i < size * 4; i++) {
				const a = Math.random() * 6.3
				const out = Math.random() * size * 0.45
				smoke.puff(x + Math.cos(a) * out, 0.5 + Math.random() * size * 0.3, z + Math.sin(a) * out, size * 0.17, 0, {tint: i % 3 ? FIRE : 0xffc94d, life: 0.35 + Math.random() * 0.4, speed: [Math.cos(a) * size * 0.6, 1 + Math.random() * size, Math.sin(a) * size * 0.6]})
			}
			for (let i = 0; i < size * 1.5; i++) {
				const a = Math.random() * 6.3
				smoke.puff(x + Math.cos(a) * size * 0.3, 0.6, z + Math.sin(a) * size * 0.3, size * 0.28, 0.12 + Math.random() * 0.2, {life: 1.4 + Math.random(), speed: [Math.cos(a) * size * 0.35, 1.5 + Math.random() * 2, Math.sin(a) * size * 0.35]})
			}
		} else if (event.type === 'shot') {
			// Shots at planes go up
			const {from, to, heavy, high = 1.2} = event
			const muzzle = from && recoil(event)
			const start = from && (muzzle?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(from[0], 1.7, from[1]))
			const hit = to && surface(to, high, from)
			if (from && to) {
				const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([start, hit]),
					new THREE.LineBasicMaterial({color: heavy ? 0xffd98a : 0xfff3b8, transparent: true, depthTest: false}))
				line.renderOrder = 9
				addEffect(line, heavy ? 0.16 : 0.08, k => line.material.opacity = 1 - k)
			}
			if (from) {
				const fire = new THREE.Mesh(flame, new THREE.MeshBasicMaterial({color: 0xffd668, transparent: true, opacity: 0.95, depthWrite: false}))
				const roll = Math.random() * 6
				addEffect(fire, 0.1, k => {
					// Stays at the barrel, which jumps back
					fire.position.copy(muzzle?.getWorldPosition(new THREE.Vector3()) ?? start)
					if (muzzle) {
						muzzle.getWorldQuaternion(fire.quaternion)
					} else if (hit) {
						fire.lookAt(hit)
					}
					fire.rotateZ(roll)
					fire.scale.setScalar((heavy ? 1.6 : 0.7) * (1 - k * 0.5))
				})
			}
			if (to) {
				const spark = new THREE.Mesh(flash, new THREE.MeshBasicMaterial({color: 0xffe08a, transparent: true, opacity: 0.9}))
				spark.position.copy(hit)
				addEffect(spark, 0.12, k => spark.scale.setScalar((heavy ? 0.7 : 0.25) * (1 - k * 0.6)))
				for (let i = 0; i < (heavy ? 7 : 2); i++) {
					const fast = () => (Math.random() - 0.5) * (heavy ? 9 : 5)
					smoke.puff(hit.x, hit.y, hit.z, heavy ? 0.09 : 0.06, 0, {tint: 0xffc04a, life: 0.5, falls: true, speed: [fast(), 2 + Math.random() * 4, fast()]})
				}
				if (heavy) {
					smoke.puff(hit.x, hit.y, hit.z, 0.7, 0.3, {life: 0.9, speed: [0.3, 1.6, 0]})
				}
			}
		}
	}

	// The vehicle in the making takes the place of the logo on the roof
	function showWork(actor, machine, mine, w, d) {
		const next = machine.built < 1 ? undefined : machine.queue[0]
		if (actor.making !== next?.id) {
			const {logo} = actor.body.userData
			if (actor.assembly) {
				actor.body.remove(actor.assembly.group)
			}
			actor.making = next?.id
			actor.assembly = next ? assembly(next.type, mine, w, d) : null
			actor.shown = machine.work
			logo.visible = !next
			if (next) {
				actor.assembly.group.position.copy(logo.position)
				actor.body.add(actor.assembly.group)
			}
		}
		actor.progress = machine.work
	}

	// Machines run up and down smoothly, and smoke only while they work
	function animate(actor, dt) {
		const {parts, root, body} = actor
		if (actor.assembly) {
			actor.shown += (actor.progress - actor.shown) * Math.min(1, dt * 5)
			actor.assembly.show(actor.shown)
			actor.assembly.work(actor.phase ?? 0, actor.pace ?? 0)
		}
		actor.pace = (actor.pace ?? 0) + ((actor.working ? 1 : 0) - (actor.pace ?? 0)) * Math.min(1, dt * 3)
		actor.phase = (actor.phase ?? Math.random() * 6) + dt * actor.pace
		parts.moves.forEach(move => move({work: actor.phase, pace: actor.pace, time: clock, dt}))
		for (const spot of actor.working ? parts.smoke : []) {
			spot.wait = (spot.wait ?? Math.random() * 0.4) - dt
			if (spot.wait <= 0) {
				spot.wait = 0.3 + Math.random() * 0.2
				smoke.puff(root.position.x + body.position.x + spot.x, spot.y, root.position.z + spot.z, spot.size, spot.shade)
			}
		}
	}

	// Black smoke behind a plane that was hit
	function trail(actor, dt) {
		actor.puffIn = (actor.puffIn ?? 0) - dt
		if (actor.puffIn <= 0) {
			actor.puffIn = 0.05
			const {x, y, z} = actor.root.position
			smoke.puff(x, y, z, 1.6, 0.12)
		}
	}

	// Vehicles in cover are darker, as long as their owner may think that nobody sees them
	function showShade(actor, most) {
		const before = actor.dark ?? 0
		actor.dark = before + clamp((actor.hidden ? 1 : 0) - before, -most, most)
		const level = Math.round(actor.dark * SHADES) / SHADES
		if (level !== (actor.level ?? 0)) {
			actor.level = level
			shade(actor.body, level)
		}
	}

	function showRepair(actor) {
		const mark = new THREE.Mesh(cross, paint(0xc9ffd2))
		mark.quaternion.copy(camera.quaternion)
		mark.renderOrder = 9
		const {x, z} = actor.root.position
		const aside = (Math.random() - 0.5) * 2.5
		addEffect(mark, 1.1, k => {
			mark.position.set(x + aside, 4.5 + k * 3, z)
			mark.material.opacity = 1 - k
		})
	}

	return {
		sync, play,
		// Where the vehicles on the ground are drawn right now
		vehicles: () => [...actors.values()].filter(a => a.radius).map(({root: {position}, radius}) => ({x: position.x, z: position.z, r: radius})),
		// The area a plane would cover, or nothing
		showArea(at, r) {
			area.visible = !!at
			if (at) {
				area.position.set(at.x, 0.3, at.z)
				area.scale.setScalar(r)
			}
		},
		// The way a plane would take, or nothing
		showRoute(points) {
			route.visible = !!points
			if (points) {
				drawRoute(points)
			}
		},
		// Shows where an order was given
		ping(x, z, type) {
			const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24), paint(ORDER_COLOURS[type] ?? 0xffffff))
			ring.rotation.x = -Math.PI / 2
			ring.position.set(x, 0.2, z)
			ring.renderOrder = 9
			addEffect(ring, 0.5, k => {
				ring.scale.setScalar(3.5 - 2.5 * k)
				ring.material.opacity = 1 - k
			})
		},
		// The machine about to be placed, or nothing
		showGhost(machine, good) {
			const key = machine ? `${machine.type}${machine.turned}` : ''
			if (key !== ghostKey) {
				if (ghost) {
					scene.remove(ghost)
				}
				ghostKey = key
				const size = machine && footprint(machine)
				ghost = machine ? machineModel(machine.type, size.h * FACTORY.cell, size.w * FACTORY.cell, side === 1) : null
				if (ghost) {
					scene.add(ghost)
				}
			}
			if (ghost) {
				const {w, h} = footprint(machine)
				const at = factoryToWorld(side, machine.x + w / 2, machine.y + h / 2)
				ghost.position.set(at.x, 0, at.z)
				tint(ghost, good ? ghostGood : ghostBad)
			}
		},
		draw(dt) {
			const k = 1 - Math.exp(-dt * 11)
			const beat = Math.floor(clock / 0.7) !== Math.floor((clock += dt) / 0.7)
			smoke.draw(dt)
			for (const actor of actors.values()) {
				if (actor.parts) {
					animate(actor, dt)
				}
				if (beat && actor.repairing) {
					showRepair(actor)
				}
				const {root, body, turret, goal} = actor
				const step = actor.fresh ? 1 : k
				if (actor.hidden !== undefined) {
					showShade(actor, actor.fresh ? 1 : dt * 3)
				}
				const isNew = actor.fresh
				actor.fresh = false
				const before = root.position.clone()
				const facing = body?.rotation.y
				root.position.x += (goal.x - root.position.x) * step
				root.position.z += (goal.z - root.position.z) * step
				root.position.y += ((goal.y ?? 0) - root.position.y) * step
				if (actor.look === 'shell' && !isNew) {
					root.lookAt(root.position.x * 2 - before.x, root.position.y * 2 - before.y, root.position.z * 2 - before.z)
				}
				if (body) {
					const turn = angleTo(body.rotation.y, goal.rot)
					body.rotation.y += turn * step
					if (actor.plane) {
						// Leans into the curve
						body.rotation.z += (clamp(turn * -5, -0.7, 0.7) + (actor.falling ? 1.2 : 0) - body.rotation.z) * Math.min(1, dt * 4)
						body.rotation.x += ((actor.falling ? 0.7 : 0) - body.rotation.x) * Math.min(1, dt * 4)
						if (actor.falling) {
							trail(actor, dt)
						}
					}
					if (turret) {
						actor.aim = (actor.aim ?? goal.aim) + angleTo(actor.aim ?? goal.aim, goal.aim) * step
						turret.rotation.y = actor.aim - body.rotation.y
					}
				}
				if (actor.moves && !actor.still && dt > 0) {
					const [sin, cos] = [Math.sin(body.rotation.y), Math.cos(body.rotation.y)]
					const moved = isNew ? 0 : (root.position.x - before.x) * sin + (root.position.z - before.z) * cos
					bringToLife(actor, moved, isNew ? 0 : body.rotation.y - facing, dt)
					if (actor.health < SMOKES) {
						showDamage(actor, dt)
					}
				}
				actor.bar?.quaternion.copy(camera.quaternion)
				if (actor.shield && !actor.shield.draw(dt, camera)) {
					root.remove(actor.shield.group)
					actor.shield.dispose()
					actor.shield = null
				}
				if (actor.line) {
					const {position} = actor.line.geometry.attributes
					position.setXYZ(0, root.position.x, 0.5, root.position.z)
					position.needsUpdate = true
				}
			}
			for (const e of [...effects]) {
				e.age += dt
				if (e.age >= e.life) {
					effects.splice(effects.indexOf(e), 1)
					scene.remove(e.object)
					e.object.material.dispose()
					if (!shared.includes(e.object.geometry)) {
						e.object.geometry.dispose()
					}
				} else {
					e.update(e.age / e.life)
				}
			}
		},
		reset() {
			for (const key of [...actors.keys()]) {
				remove(key)
			}
		}
	}
}
