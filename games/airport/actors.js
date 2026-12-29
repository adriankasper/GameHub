// Everything that moves and is driven by the shared state: aircraft, bags, passengers, stairs, hose
import {THREE, airplane, stairs, suitcase, person, animate, label, mat} from './models.js'
import {GATES, ENTRANCE, CHECKIN, SEATS, COLLECT, SEARCH, SCANNER} from './layout.js'
import {TAXI_TIME, DEPART_TIME, PAX_GAP, PAX_WALK, BOARD_GAP, BOARD_WALK} from './sim.js'

const clamp = t => Math.max(0, Math.min(1, t))
const ease = t => t * t * (3 - 2 * t)

// Position along a list of [x, z, y] points, t from 0 to 1
function along(points, t) {
	const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
	let left = clamp(t) * lengths.reduce((a, b) => a + b, 0)
	let i = 0
	while (i < lengths.length - 1 && left > lengths[i]) {
		left -= lengths[i++]
	}
	const k = lengths[i] ? left / lengths[i] : 0
	const [a, b] = [points[i], points[i + 1]]
	return {
		x: a[0] + (b[0] - a[0]) * k,
		z: a[1] + (b[1] - a[1]) * k,
		y: (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * k,
		rot: Math.atan2(b[0] - a[0], b[1] - a[1])
	}
}

function planePose(f, time) {
	const gate = f.gate === null ? null : GATES[f.gate]
	const age = time - f.since
	if (f.status === 'taxiing') {
		return along([[-95, -45], [gate.x, -45], [gate.x, -22]], ease(clamp(age / TAXI_TIME)))
	}
	if (f.status === 'parked') {
		return {x: gate.x, z: -22, y: 0, rot: 0, pitch: 0}
	}
	// Departing: pushback, taxi to the runway, take off
	const t = age / DEPART_TIME
	if (t < 0.25) {
		return {x: gate.x, z: -22 - 23 * ease(t / 0.25), y: 0, rot: 0}
	}
	if (t < 0.55) {
		const p = along([[gate.x, -45], [-55, -45], [-70, -66]], (t - 0.25) / 0.3)
		return p
	}
	const k = (t - 0.55) / 0.45
	return {x: -70 + 190 * k * k, z: -66, y: 40 * Math.max(0, k - 0.5) ** 2 * 4, rot: Math.PI / 2, pitch: k > 0.5 ? -0.25 : 0}
}

export function createActors(scene) {
	const planes = new Map()
	const bags = new Map()
	const passengers = new Map()
	const bagPositions = new Map()
	const flyers = new Set()
	const hose = new THREE.Mesh(new THREE.BufferGeometry(), mat(0x222222))
	hose.visible = false
	scene.add(hose)
	let hoseKey = ''

	function makePlane(f) {
		const group = new THREE.Group()
		const body = airplane(f.color)
		const sign = label(f.code, 1)
		sign.position.set(0, 7, 0)
		group.add(body, sign)
		const steps = stairs()
		scene.add(group, steps)
		return {group, body, steps}
	}

	function updatePlanes(state, time) {
		for (const f of state.flights) {
			const visible = !['inbound', 'done'].includes(f.status)
			let plane = planes.get(f.id)
			if (!visible) {
				if (plane) {
					scene.remove(plane.group, plane.steps)
					planes.delete(f.id)
				}
				continue
			}
			if (!plane) {
				planes.set(f.id, plane = makePlane(f))
			}
			const p = planePose(f, time)
			plane.group.position.set(p.x, p.y ?? 0, p.z)
			plane.group.rotation.set(0, p.rot, 0)
			plane.body.rotation.x = p.pitch ?? 0
			const gate = GATES[f.gate]
			const ready = f.status === 'parked' && f.stairs
			plane.steps.visible = f.status === 'parked'
			plane.steps.position.set(ready ? gate.x - 2.4 : gate.x - 5.4, 0, ready ? -18 : -15)
		}
	}

	function updateHose(state, truck) {
		const f = state.flights.find(f => f.status === 'parked' && ['connected', 'fueling', 'full'].includes(f.fuel))
		hose.visible = !!f
		if (!f) {
			return
		}
		const from = new THREE.Vector3(truck.x - Math.sin(truck.rot) * 2, 1.1, truck.z - Math.cos(truck.rot) * 2)
		const to = new THREE.Vector3(GATES[f.gate].x + 2.6, 1.9, -22.3)
		const key = `${f.id} ${from.x.toFixed(1)} ${from.z.toFixed(1)}`
		if (key !== hoseKey) {
			hoseKey = key
			const mid = from.clone().lerp(to, 0.5)
			mid.y = 0.1
			hose.geometry.dispose()
			hose.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 24, 0.09, 8)
		}
	}

	// Where each bag should be right now
	function bagTarget(bag, state, queue, figures, trolley, slots) {
		switch (bag.status) {
		case 'belt':
		case 'scan':
		case 'suspect': {
			const place = queue.indexOf(bag.id)
			return {x: Math.min(SCANNER.x + place * 0.9, 12.5), y: 0.66, z: SCANNER.z}
		}
		case 'flagged':
			return {x: SEARCH.x - 0.7 + (slots.flagged++ % 3) * 0.7, y: 0.9, z: SEARCH.z + 1}
		case 'cleared': {
			if (bag.at) {
				return {x: bag.at.x, y: 0, z: bag.at.z}
			}
			const i = slots.cleared++
			return {x: COLLECT.x - (i % 4) * 0.9, y: Math.floor(i / 12) * 0.5, z: COLLECT.z - 1.2 + Math.floor(i / 4) % 3 * 0.8}
		}
		case 'carried': {
			const who = figures.get(bag.holder)
			return who && {x: who.position.x + Math.sin(who.rotation.y) * 0.55, y: who.position.y + 0.8, z: who.position.z + Math.cos(who.rotation.y) * 0.55, rot: who.rotation.y}
		}
		case 'trolley': {
			const i = slots.trolley++
			const side = (i % 2 ? 0.38 : -0.38)
			const back = -0.75 + Math.floor(i / 2) % 4 * 0.5
			return {
				x: trolley.x + Math.cos(trolley.rot) * side + Math.sin(trolley.rot) * back,
				y: 0.65,
				z: trolley.z - Math.sin(trolley.rot) * side + Math.cos(trolley.rot) * back,
				rot: trolley.rot
			}
		}
		}
	}

	function updateBags(state, dt, figures, trolley) {
		const queue = state.bags.filter(b => ['belt', 'scan', 'suspect'].includes(b.status)).map(b => b.id)
		const slots = {flagged: 0, cleared: 0, trolley: 0}
		const alive = new Set()
		bagPositions.clear()
		for (const bag of state.bags) {
			let mesh = bags.get(bag.id)
			if (bag.status === 'loaded') {
				if (mesh) {
					flyers.add({mesh, t: 0, from: mesh.position.clone(), flight: bag.flight})
					bags.delete(bag.id)
				}
				continue
			}
			const target = bagTarget(bag, state, queue, figures, trolley, slots)
			if (!target) {
				continue
			}
			alive.add(bag.id)
			if (!mesh) {
				mesh = suitcase(bag.id)
				mesh.position.set(CHECKIN.x - 1, 0.66, CHECKIN.z)
				scene.add(mesh)
				bags.set(bag.id, mesh)
			}
			const goal = new THREE.Vector3(target.x, target.y, target.z)
			const gap = mesh.position.distanceTo(goal)
			// Bags stick to whatever carries them; elsewhere they slide at belt speed
			if (bag.status === 'carried' || bag.status === 'trolley' || gap < 0.05) {
				mesh.position.copy(goal)
			} else {
				mesh.position.lerp(goal, Math.min(1, dt * Math.max(3.5, gap) / gap))
			}
			mesh.rotation.y = target.rot ?? 0
			bagPositions.set(bag.id, {x: target.x, z: target.z})
		}
		for (const [id, mesh] of bags) {
			if (!alive.has(id)) {
				scene.remove(mesh)
				bags.delete(id)
			}
		}
		// Bags arcing into the aircraft hold
		for (const flyer of flyers) {
			flyer.t += dt * 1.5
			const gate = GATES[state.flights.find(f => f.id === flyer.flight)?.gate]
			if (flyer.t >= 1 || !gate) {
				scene.remove(flyer.mesh)
				flyers.delete(flyer)
				continue
			}
			flyer.mesh.position.lerpVectors(flyer.from, new THREE.Vector3(gate.x - 1, 1.8, -25), flyer.t)
			flyer.mesh.position.y += Math.sin(flyer.t * Math.PI) * 1.5
		}
	}

	// Passengers follow timed paths, so both players see the same thing without syncing each one
	function updatePassengers(state, time, dt) {
		const alive = new Set()
		let seat = 0
		for (const f of state.flights) {
			if (f.status !== 'parked') {
				continue
			}
			const gate = GATES[f.gate]
			for (let i = 0; i < f.pax; i++) {
				const chair = SEATS[seat++ % SEATS.length]
				const age = time - f.since - i * PAX_GAP
				if (age < 0) {
					continue
				}
				const toSeat = [[CHECKIN.x + 0.3, CHECKIN.z + 1.7], [8, 18], [chair.x, 19.2], [chair.x, chair.z]]
				let pose
				let sitting = false
				const leave = f.boardStart === null ? -1 : time - f.boardStart - i * BOARD_GAP
				if (leave >= 0) {
					if (leave >= BOARD_WALK) {
						continue
					}
					pose = along([
						[chair.x, chair.z], [chair.x, 18], [-5, 11], [gate.x, 8], [gate.x, 5], [gate.x - 4, -11],
						[gate.x - 3.6, -18], [gate.x - 1.5, -18, 1.9]
					], leave / BOARD_WALK)
				} else if (age < PAX_WALK) {
					pose = along([[ENTRANCE.x, ENTRANCE.z], [CHECKIN.x, 18], [CHECKIN.x + 0.3, CHECKIN.z + 1.7]], age / PAX_WALK)
				} else {
					const t = (age - PAX_WALK - 0.8) / 6
					pose = along(toSeat, t)
					sitting = t >= 1
				}
				const key = `${f.id}-${i}`
				alive.add(key)
				let figure = passengers.get(key)
				if (!figure) {
					figure = person([0xe84393, 0x6c5ce7, 0x00b894, 0xfdcb6e, 0x636e72, 0xd35400][(f.id + i) % 6], false)
					figure.scale.setScalar(0.85)
					scene.add(figure)
					passengers.set(key, figure)
				}
				const moved = Math.hypot(pose.x - figure.position.x, pose.z - figure.position.z)
				figure.position.set(pose.x, sitting ? 0.05 : pose.y, pose.z)
				figure.rotation.y = sitting ? Math.PI : pose.rot
				animate(figure, moved > 0.001 ? 4 : 0, dt)
				if (sitting) {
					figure.userData.legs.forEach(leg => leg.rotation.x = -1.4)
				}
			}
		}
		for (const [key, figure] of passengers) {
			if (!alive.has(key)) {
				scene.remove(figure)
				passengers.delete(key)
			}
		}
	}

	return {
		bagPositions,
		update(state, time, dt, figures, poses) {
			updatePlanes(state, time)
			updateHose(state, poses.truck)
			updateBags(state, dt, figures, poses.trolley)
			updatePassengers(state, time, dt)
		}
	}
}
