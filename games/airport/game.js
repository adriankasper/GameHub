// The client side: renderer, own character, camera, vehicles and syncing positions
import {THREE, person, animate, label, fuelTruck, trolley as trolleyModel} from './models.js'
import {buildWorld} from './world.js'
import {createActors} from './actors.js'
import {createUI} from './ui.js'
import {interactions} from './interactions.js'
import {GATES, WALLS, FURNITURE, BOUNDS, SPAWNS} from './layout.js'
import {play} from './audio.js'

const COLORS = [0x2f80ed, 0xeb5757]
const RADIUS = 0.4

export function mount(el, {selfId, players, send, broadcast, onBroadcast, leave, endGame, state}) {
	const root = document.createElement('div')
	root.className = 'ap-root'
	const css = document.createElement('link')
	css.rel = 'stylesheet'
	css.href = new URL('./ui.css', import.meta.url)
	root.append(css)
	document.body.append(root)

	const renderer = new THREE.WebGLRenderer({antialias: true})
	renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
	renderer.shadowMap.enabled = true
	renderer.shadowMap.type = THREE.PCFSoftShadowMap
	root.append(renderer.domElement)

	const scene = new THREE.Scene()
	const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400)
	const rollers = buildWorld(scene)
	const actors = createActors(scene)
	const ui = createUI(root, {send, leave, endGame})
	const truckMesh = fuelTruck()
	const trolleyMesh = trolleyModel()
	scene.add(truckMesh, trolleyMesh)

	const index = players.findIndex(p => p.id === selfId)
	const spectator = index < 0
	const seat = Math.max(0, index)
	const me = {id: selfId, ...SPAWNS[seat % 2], y: 0, vy: 0, rot: Math.PI, speed: 0}
	const figures = new Map()
	const remote = new Map()
	const keys = new Set()
	// Local copies of the vehicles; whoever drives one owns its position
	const poses = {truck: {...state.truck, speed: 0}, trolley: {...state.trolley}}
	let yaw = 0
	let pitch = 0.55
	let time = state.time
	let current = state
	let target = null
	// When the E key hold started, or -1 once it has fired
	let holdStart = 0
	let holding = 0
	let sendClock = 0
	let last = performance.now()
	let frame = 0

	onBroadcast((data, from) => remote.set(from, data))

	function figureFor(id) {
		const index = players.findIndex(p => p.id === id)
		let figure = figures.get(id)
		if (!figure) {
			figure = person(COLORS[index % 2], true)
			const tag = label(players[index].name, 0.5)
			tag.position.y = 2.35
			figure.add(tag)
			scene.add(figure)
			figures.set(id, figure)
		}
		return figure
	}

	function colliders() {
		const list = [...WALLS, ...FURNITURE]
		for (const f of current.flights) {
			if (f.status === 'parked') {
				const x = GATES[f.gate].x
				list.push({x1: x - 1.4, x2: x + 1.4, z1: -29, z2: -15.5, h: 4})
			}
		}
		return list
	}

	// Push a circle out of every box it overlaps
	function collide(pos, radius, height, list) {
		for (const c of list) {
			if (height >= c.h) {
				continue
			}
			const nx = Math.max(c.x1, Math.min(pos.x, c.x2))
			const nz = Math.max(c.z1, Math.min(pos.z, c.z2))
			const d = Math.hypot(pos.x - nx, pos.z - nz)
			if (d >= radius) {
				continue
			}
			if (d > 0.001) {
				pos.x = nx + (pos.x - nx) / d * radius
				pos.z = nz + (pos.z - nz) / d * radius
			} else {
				const exits = [[pos.x - c.x1, c.x1 - radius, 'x'], [c.x2 - pos.x, c.x2 + radius, 'x'], [pos.z - c.z1, c.z1 - radius, 'z'], [c.z2 - pos.z, c.z2 + radius, 'z']]
				const [, value, axis] = exits.sort((a, b) => a[0] - b[0])[0]
				pos[axis] = value
			}
		}
		pos.x = Math.max(BOUNDS.x1, Math.min(BOUNDS.x2, pos.x))
		pos.z = Math.max(BOUNDS.z1, Math.min(BOUNDS.z2, pos.z))
	}

	const axis = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0)

	function drive(dt, list) {
		const t = poses.truck
		const gas = ui.open ? 0 : axis('KeyW', 'KeyS')
		const steer = ui.open ? 0 : axis('KeyA', 'KeyD')
		t.speed += (gas * (gas > 0 ? 11 : 5) - t.speed) * Math.min(1, dt * 2)
		t.rot += steer * dt * 1.9 * Math.max(-1, Math.min(1, t.speed / 3))
		t.x += Math.sin(t.rot) * t.speed * dt
		t.z += Math.cos(t.rot) * t.speed * dt
		const before = {x: t.x, z: t.z}
		collide(t, 1.5, 0, list)
		if (Math.hypot(t.x - before.x, t.z - before.z) > 0.01) {
			t.speed *= 0.5
		}
		me.x = t.x
		me.z = t.z
		me.rot = t.rot
	}

	function walk(dt, list) {
		let ix = 0
		let iz = 0
		if (!ui.open && !current.over && !spectator) {
			ix = axis('KeyD', 'KeyA')
			iz = axis('KeyS', 'KeyW')
		}
		const towing = current.trolley.driver === selfId
		const pace = keys.has('ShiftLeft') || keys.has('ShiftRight') ? (towing ? 7 : 9) : 5
		const length = Math.hypot(ix, iz)
		me.speed += ((length ? pace : 0) - me.speed) * Math.min(1, dt * 12)
		if (length) {
			const dx = (ix * Math.cos(yaw) + iz * Math.sin(yaw)) / length
			const dz = (-ix * Math.sin(yaw) + iz * Math.cos(yaw)) / length
			const wanted = Math.atan2(dx, dz)
			const turn = Math.atan2(Math.sin(wanted - me.rot), Math.cos(wanted - me.rot))
			me.rot += turn * Math.min(1, dt * 14)
			me.x += dx * me.speed * dt
			me.z += dz * me.speed * dt
		}
		if (keys.has('Space') && me.y === 0 && !ui.open && !towing) {
			me.vy = 6
		}
		me.vy -= 18 * dt
		me.y = Math.max(0, me.y + me.vy * dt)
		if (me.y === 0) {
			me.vy = 0
		}
		collide(me, RADIUS, me.y, list)

		if (towing) {
			// The trolley trails behind, pulled by its hitch
			const t = poses.trolley
			const dx = me.x - t.x
			const dz = me.z - t.z
			const d = Math.hypot(dx, dz)
			t.rot = Math.atan2(dx, dz)
			if (d > 2.5) {
				t.x += dx / d * (d - 2.5)
				t.z += dz / d * (d - 2.5)
			}
		}
	}

	function syncVehicle(name) {
		const shared = current[name]
		const pose = poses[name]
		if (shared.driver === selfId) {
			return
		}
		const goal = shared.driver ? remote.get(shared.driver)?.[name] ?? shared : shared
		pose.x = goal.x
		pose.z = goal.z
		pose.rot = goal.rot
		pose.speed = 0
	}

	function updateCamera(dt, list) {
		const driving = current.truck.driver === selfId
		const focus = new THREE.Vector3(me.x, me.y + (driving ? 2.2 : 1.6), me.z)
		const distance = driving ? 11 : 7.5
		const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
		// Pull the camera in if something solid is between it and the player
		let reach = distance
		for (let d = 1; d <= distance; d += 0.25) {
			const p = focus.clone().addScaledVector(dir, d)
			if (list.some(c => p.y < c.h && p.x > c.x1 - 0.2 && p.x < c.x2 + 0.2 && p.z > c.z1 - 0.2 && p.z < c.z2 + 0.2)) {
				reach = Math.max(1.2, d - 0.4)
				break
			}
		}
		camera.position.lerp(focus.clone().addScaledVector(dir, reach), Math.min(1, dt * 12))
		camera.lookAt(focus)
	}

	function release() {
		for (const name of ['truck', 'trolley']) {
			if (current[name].driver === selfId) {
				const {x, z, rot} = poses[name]
				send({type: 'release', x, z, rot})
				if (name === 'truck') {
					// Step out to the side of the cab
					me.x = x + Math.cos(rot) * 2.2
					me.z = z - Math.sin(rot) * 2.2
				}
			}
		}
	}

	function use() {
		const run = target?.run
		if (!run) {
			return
		}
		if (run.ui) {
			ui.show(run.ui)
		} else if (run.type === 'release') {
			release()
		} else if (!target.hold) {
			play('click')
			send(run)
		}
	}

	function onKeyDown(e) {
		if (e.code === 'Space' || e.code.startsWith('Arrow')) {
			e.preventDefault()
		}
		keys.add(e.code)
		if (e.repeat || spectator) {
			return
		}
		if (ui.open) {
			ui.key(e.code === 'KeyE' ? 'Escape' : e.code)
		} else if (e.code === 'KeyE') {
			use()
		} else if (e.code === 'KeyQ') {
			send({type: 'drop', x: me.x + Math.sin(me.rot), z: me.z + Math.cos(me.rot)})
		}
	}
	const onKeyUp = e => keys.delete(e.code)
	const onBlur = () => keys.clear()
	const onMouse = e => {
		if (document.pointerLockElement === renderer.domElement || e.buttons) {
			yaw -= e.movementX * 0.003
			pitch = Math.max(0.15, Math.min(1.3, pitch + e.movementY * 0.003))
		}
	}
	const onResize = () => {
		renderer.setSize(innerWidth, innerHeight)
		camera.aspect = innerWidth / innerHeight
		camera.updateProjectionMatrix()
	}
	addEventListener('keydown', onKeyDown)
	addEventListener('keyup', onKeyUp)
	addEventListener('blur', onBlur)
	addEventListener('resize', onResize)
	renderer.domElement.addEventListener('mousemove', onMouse)
	renderer.domElement.addEventListener('click', () => renderer.domElement.requestPointerLock?.()?.catch?.(() => {}))
	onResize()
	camera.position.set(me.x, 8, me.z + 8)
	ui.update(state)

	function loop(now) {
		frame = requestAnimationFrame(loop)
		const dt = Math.min(0.05, (now - last) / 1000)
		last = now
		// Run a smooth clock between host updates
		time += current.over ? 0 : dt

		syncVehicle('truck')
		syncVehicle('trolley')
		const list = colliders()
		if (current.truck.driver === selfId) {
			drive(dt, list)
		} else {
			walk(dt, list)
		}

		// Spectators' cameras follow the first player
		const followed = spectator && remote.get(players[0]?.id)
		if (followed) {
			Object.assign(me, {x: followed.x, y: followed.y, z: followed.z})
		}

		for (const p of players) {
			const figure = figureFor(p.id)
			const data = p.id === selfId ? me : remote.get(p.id)
			figure.visible = !!data && current.truck.driver !== p.id
			if (!data) {
				continue
			}
			if (p.id === selfId) {
				figure.position.set(me.x, me.y, me.z)
			} else {
				figure.position.lerp(new THREE.Vector3(data.x, data.y, data.z), Math.min(1, dt * 15))
			}
			figure.rotation.y = data.rot
			animate(figure, data.speed, dt, current.bags.some(b => b.status === 'carried' && b.holder === p.id))
		}
		for (const [id, figure] of figures) {
			if (!players.some(p => p.id === id)) {
				scene.remove(figure)
				figures.delete(id)
			}
		}

		for (const [mesh, pose] of [[truckMesh, poses.truck], [trolleyMesh, poses.trolley]]) {
			mesh.position.set(pose.x, 0, pose.z)
			mesh.rotation.y = pose.rot
		}
		actors.update(current, time, dt, figures, poses)
		rollers.forEach((r, i) => r.position.x = -4.4 + (((i * 0.6 - time) % 17.4) + 17.4) % 17.4)

		target = spectator || current.over ? null : interactions(current, me, poses, actors.bagPositions)[0] ?? null
		if (target?.hold && keys.has('KeyE') && !ui.open) {
			// Wall clock time, so a low frame rate doesn't make holding take longer
			holdStart ||= now
			holding = holdStart < 0 ? 0 : (now - holdStart) / 1000
			if (holding >= target.hold) {
				holdStart = -1
				holding = 0
				send(target.run)
			}
		} else {
			holdStart = 0
			holding = 0
		}
		ui.prompt(spectator ? 'Watching: the airport only takes two players' : ui.open || !target ? '' :
			`${target.run ? '[E] ' : ''}${target.label}${holding > 0 ? ` ${Math.round(holding / target.hold * 100)}%` : ''}`)

		updateCamera(dt, list)
		renderer.render(scene, camera)

		sendClock += dt
		if (sendClock > 0.066 && !spectator) {
			sendClock = 0
			const data = {x: me.x, y: me.y, z: me.z, rot: me.rot, speed: me.speed}
			for (const name of ['truck', 'trolley']) {
				if (current[name].driver === selfId) {
					const {x, z, rot} = poses[name]
					data[name] = {x, z, rot}
				}
			}
			broadcast(data)
		}
	}
	frame = requestAnimationFrame(loop)

	return {
		update(next, nextPlayers) {
			players = nextPlayers
			current = next
			if (next.over) {
				document.exitPointerLock?.()
			}
			if (Math.abs(next.time - time) > 0.3) {
				time = next.time
			}
			ui.update(next)
		},
		destroy() {
			cancelAnimationFrame(frame)
			removeEventListener('keydown', onKeyDown)
			removeEventListener('keyup', onKeyUp)
			removeEventListener('blur', onBlur)
			removeEventListener('resize', onResize)
			renderer.dispose()
			renderer.forceContextLoss()
			root.remove()
		},
		// Handy for debugging in the console
		debug: {me, poses, send, teleport: (x, z) => Object.assign(me, {x, z}), get state() {
			return current
		}}
	}
}
