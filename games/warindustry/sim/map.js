// Random battlefields. One half is generated and then rotated onto the other, so both sides are equally good
import {MAP, HQ, HQ_X, STRUCTURES} from '../data.js'
import {FIELD, FOREST, ROAD, LAKE, CELLS, DEPTH, WIDTH, cellAt, cellX, cellZ, eachCellNear} from './grid.js'
import {search} from './path.js'

const PAD = STRUCTURES.turret.radius
const mirror = i => CELLS - 1 - i
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

function randomizer(seed) {
	let a = seed >>> 0
	return () => {
		a = a + 0x6d2b79f5 | 0
		let t = Math.imul(a ^ a >>> 15, 1 | a)
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
		return ((t ^ t >>> 14) >>> 0) / 4294967296
	}
}

// An uneven round patch, and its twin on the other side
function blob(terrain, random, x, z, radius, type) {
	const phase = random() * 6.28
	const lobes = 2 + Math.floor(random() * 3)
	eachCellNear(x, z, radius * 1.3, (i, d) => {
		const angle = Math.atan2(cellZ(i) - z, cellX(i) - x)
		if (d < radius * (1 + 0.28 * Math.sin(angle * lobes + phase)) && terrain[i] === FIELD) {
			terrain[i] = type
			terrain[mirror(i)] = type
		}
	})
}

function placeSites(random) {
	const between = (a, b) => a + random() * (b - a)
	const side = random() < 0.5 ? -1 : 1
	const half = [
		{x: between(-80, -50), z: between(-54, -28)},
		{x: between(-68, -50), z: between(-12, 12)},
		{x: between(-80, -50), z: between(28, 54)},
		// Only one on the way to the middle
		{x: between(-36, -20), z: between(20, 50) * side}
	]
	return {side, half}
}

function paintRoad(terrain, random, blockedByLake, a, b) {
	const bumps = Array.from({length: 6}, () => [between(random, 0.02, 0.09), between(random, 0.02, 0.09), random() * 6.28])
	// Wandering prices make roads bend instead of running dead straight
	const weight = i => blockedByLake[i] ? Infinity : terrain[i] === ROAD ? 0.6 :
		1.6 + bumps.reduce((sum, [u, v, p]) => sum + Math.sin(cellX(i) * u + cellZ(i) * v + p), 0) / 6
	const cells = search(weight, cellAt(a.x, a.z), cellAt(b.x, b.z), 0.6)
	if (!cells) {
		return false
	}
	for (const i of cells) {
		for (const n of [i, i + 1, i + MAP.cols, i + MAP.cols + 1]) {
			if (n < CELLS && terrain[n] !== LAKE) {
				terrain[n] = ROAD
				terrain[mirror(n)] = ROAD
			}
		}
	}
	return true
}

const between = (random, a, b) => a + random() * (b - a)

function attempt(random, withLakes) {
	const terrain = new Array(CELLS).fill(FIELD)
	const {side, half} = placeSites(random)
	const twin = p => ({x: -p.x, z: -p.z})
	const centre = {x: 0, z: 0}
	const sites = [...half, centre, ...half.map(twin)]
	const base = {x: -HQ_X, z: 0}

	const lakes = withLakes ? 2 + Math.floor(random() * 2) : 0
	for (let n = 0, tries = 0; n < lakes && tries < 60; tries++) {
		const spot = {x: between(random, -70, -4), z: between(random, -DEPTH / 2, DEPTH / 2)}
		const radius = between(random, 7, 13)
		if (distance(spot, base) > radius + 28 && sites.every(s => distance(s, spot) > radius * 1.3 + 9)) {
			blob(terrain, random, spot.x, spot.z, radius, LAKE)
			n++
		}
	}

	// Roads keep a cell away from the water
	const nearLake = new Uint8Array(CELLS)
	terrain.forEach((type, i) => {
		if (type === LAKE) {
			eachCellNear(cellX(i), cellZ(i), MAP.cell * 1.5, n => nearLake[n] = 1)
		}
	})
	const [top, middle, bottom, forward] = half
	const flank = side > 0 ? bottom : top
	const otherFlank = side > 0 ? top : bottom
	// Two flank routes and one through the centre, so no single road decides the match
	const roads = [[base, top], [base, middle], [base, bottom], [flank, forward], [middle, centre], [forward, centre], [otherFlank, twin(forward)]]
	if (!roads.every(([a, b]) => paintRoad(terrain, random, nearLake, a, b))) {
		return null
	}

	// Forest chains along both flanks give a hidden way across, the rest is for ambushes
	const open = (x, z, r) => distance({x, z}, base) > r + 18 && distance({x, z}, twin(base)) > r + 18
	for (const lane of [-1, 1]) {
		const z = between(random, 34, 58) * lane
		for (let x = -78; x <= 0; x += between(random, 13, 18)) {
			blob(terrain, random, x, z + between(random, -8, 8), between(random, 6, 9.5), FOREST)
		}
	}
	for (let n = 0; n < 6; n++) {
		const x = between(random, -85, 0)
		const z = between(random, -60, 60)
		const r = between(random, 4, 8)
		if (open(x, z, r)) {
			blob(terrain, random, x, z, r, FOREST)
		}
	}
	for (const s of sites) {
		eachCellNear(s.x, s.z, PAD + 5, i => {
			if (terrain[i] === FOREST) {
				terrain[i] = FIELD
			}
		})
	}

	// HQs and building pads are always solid, so paths never depend on hidden enemy buildings
	const blocked = terrain.map(type => type === LAKE ? 1 : 0)
	for (const s of [base, twin(base)]) {
		eachCellNear(s.x, s.z, HQ.radius, i => blocked[i] = 1)
	}
	for (const s of sites) {
		eachCellNear(s.x, s.z, PAD, i => blocked[i] = 1)
	}
	return {terrain, blocked, sites}
}

// Every position must be reachable, and there must be a way around the shortest route
export function isPlayable({blocked, sites}) {
	const start = cellAt(-HQ_X + HQ.radius + 4, 0)
	const goal = cellAt(HQ_X - HQ.radius - 4, 0)
	const open = i => blocked[i] ? Infinity : 1
	const route = search(open, start, goal, 1)
	if (!route || !sites.every(s => search(open, start, cellAt(s.x + PAD + 3, s.z), 1))) {
		return false
	}
	const taken = new Uint8Array(CELLS)
	for (const i of route) {
		if (Math.abs(cellX(i)) < WIDTH / 4) {
			eachCellNear(cellX(i), cellZ(i), 10, n => taken[n] = 1)
		}
	}
	return !!search(i => taken[i] ? Infinity : open(i), start, goal, 1)
}

export function generateMap(seed) {
	for (let n = 0; ; n++) {
		// Lakes are the only thing that can block a map, so give up on them if it keeps failing
		const map = attempt(randomizer(seed + n * 7919), n < 60)
		if (map && isPlayable(map)) {
			return map
		}
	}
}
