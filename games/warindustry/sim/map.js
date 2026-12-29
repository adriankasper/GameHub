// Random battlefields. One half is generated and then rotated onto the other, so both sides are equally good
import {MAP, HQ, HQ_X, STRUCTURES} from '../data.js'
import {FIELD, FOREST, ROAD, LAKE, CELLS, DEPTH, WIDTH, cellAt, cellX, cellZ, eachCellNear} from './grid.js'
import {search} from './path.js'

const PAD = STRUCTURES.turret.radius
// Through roads stay this far from a position, a short side road leads up to it
const KEEP_OUT = 10
const SIDE_ROAD = 17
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

const between = (random, a, b) => a + random() * (b - a)
const twin = p => ({x: -p.x, z: -p.z})

// Four near the base, two on the way to the middle. The centre one is shared
function placeSites(random) {
	const near = [[-112, -66], [-46, -14], [14, 46], [66, 112]]
	const forward = [[-95, -38], [38, 95]]
	return [
		...near.map(([a, b]) => ({x: between(random, -160, -112), z: between(random, a, b)})),
		...forward.map(([a, b]) => ({x: between(random, -88, -42), z: between(random, a, b)}))
	]
}

// Where the side road of a position leaves the through road
function placeJunction(random, site, isFree) {
	const start = random() * Math.PI * 2
	for (let n = 0; n < 12; n++) {
		const angle = start + n * Math.PI / 6
		const spot = {x: site.x + Math.cos(angle) * SIDE_ROAD, z: site.z + Math.sin(angle) * SIDE_ROAD}
		if (Math.abs(spot.z) < DEPTH / 2 - 8 && isFree(spot)) {
			return spot
		}
	}
	return null
}

function paint(terrain, i) {
	for (const n of [i, i + 1, i + MAP.cols, i + MAP.cols + 1]) {
		if (n < CELLS && terrain[n] !== LAKE) {
			terrain[n] = ROAD
			terrain[mirror(n)] = ROAD
		}
	}
}

function paintRoad(terrain, random, closed, a, b) {
	const bumps = Array.from({length: 6}, () => [between(random, 0.02, 0.09), between(random, 0.02, 0.09), random() * 6.28])
	// Wandering prices make roads bend instead of running dead straight
	const weight = i => closed[i] ? Infinity : terrain[i] === ROAD ? 0.6 :
		1.6 + bumps.reduce((sum, [u, v, p]) => sum + Math.sin(cellX(i) * u + cellZ(i) * v + p), 0) / 6
	const cells = search(weight, cellAt(a.x, a.z), cellAt(b.x, b.z), 0.6)
	cells?.forEach(i => paint(terrain, i))
	return !!cells
}

function paintSideRoad(terrain, from, to) {
	const length = Math.hypot(to.x - from.x, to.z - from.z)
	for (let d = 0; d < length - PAD; d++) {
		paint(terrain, cellAt(from.x + (to.x - from.x) * d / length, from.z + (to.z - from.z) * d / length))
	}
}

function attempt(random, withLakes) {
	const terrain = new Array(CELLS).fill(FIELD)
	const half = placeSites(random)
	const centre = {x: 0, z: 0}
	const sites = [...half, centre, ...half.map(twin)]
	const base = {x: -HQ_X, z: 0}

	const lakes = withLakes ? 5 + Math.floor(random() * 3) : 0
	for (let n = 0, tries = 0; n < lakes && tries < 120; tries++) {
		const spot = {x: between(random, -165, -8), z: between(random, -DEPTH / 2, DEPTH / 2)}
		const radius = between(random, 8, 19)
		if (distance(spot, base) > radius + 32 && sites.every(s => distance(s, spot) > radius * 1.3 + SIDE_ROAD + 4)) {
			blob(terrain, random, spot.x, spot.z, radius, LAKE)
			n++
		}
	}

	// Through roads keep away from water and from the positions themselves
	const closed = new Uint8Array(CELLS)
	terrain.forEach((type, i) => {
		if (type === LAKE) {
			eachCellNear(cellX(i), cellZ(i), MAP.cell * 1.5, n => closed[n] = 1)
		}
	})
	for (const s of sites) {
		eachCellNear(s.x, s.z, KEEP_OUT, i => closed[i] = 1)
	}
	const isFree = spot => !closed[cellAt(spot.x, spot.z)]
	const junctions = [...half, centre].map(s => placeJunction(random, s, isFree))
	if (junctions.includes(null)) {
		return null
	}
	const [n1, n2, n3, n4, f1, f2, middle] = junctions
	// One route along each edge and one through the centre, so no single road decides the match
	const roads = [
		[base, n2], [base, n3], [n2, n1], [n3, n4], [n1, f1], [n4, f2],
		[f1, twin(f2)], [f1, middle], [n3, middle], [middle, twin(middle)]
	]
	if (!roads.every(([a, b]) => paintRoad(terrain, random, closed, a, b))) {
		return null
	}
	;[...half, centre].forEach((s, i) => paintSideRoad(terrain, junctions[i], s))

	// Forest chains along both edges give a hidden way across, the rest is for ambushes
	const open = (x, z, r) => distance({x, z}, base) > r + 20
	for (const lane of [-1, 1]) {
		const z = between(random, 75, 115) * lane
		for (let x = -165; x <= 0; x += between(random, 15, 21)) {
			blob(terrain, random, x, z + between(random, -12, 12), between(random, 7, 12), FOREST)
		}
	}
	for (let n = 0; n < 24; n++) {
		const x = between(random, -175, 0)
		const z = between(random, -125, 125)
		const r = between(random, 4, 11)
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
