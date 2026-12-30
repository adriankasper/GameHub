// The whole match. Runs on the host only; players see it through view.js
import {AI, HQ, HQ_X, MACHINES, RULES, VEHICLES, STRUCTURES} from '../data.js'
import {CELLS, DEPTH, WIDTH, cellAt, cellX, cellZ, clamp} from './grid.js'
import {generateMap} from './map.js'
import {nearestFree} from './path.js'
import {updateVision} from './vision.js'
import {findEnemy, makeId, stepShells} from './combat.js'
import {createUnit, formation, giveOrder, stepUnits} from './units.js'
import {createSite, plannedKind, stepBuildings, stepRepairs} from './sites.js'
import {tell} from './events.js'
import {createAI, think} from './ai.js'
import {cancel, createFactory, demolish, enqueue, place, stepFactory, toggle} from './factory.js'

const STEP = 0.1

export function createState(seats = [], seed = Math.floor(Math.random() * 1e9)) {
	const map = generateMap(seed)
	const state = {
		ids: [seats[0] ?? null, seats[1] ?? null],
		// A lone player first picks an opponent, the match waits for that
		choosing: !!seats[0] && !seats[1],
		// The computer opponent, or null. Without one the enemy base stays empty
		ai: null,
		round: 0,
		time: 0,
		rest: 0,
		step: 0,
		winner: null,
		reason: null,
		votes: [],
		terrain: map.terrain,
		blocked: map.blocked,
		hqs: [0, 1].map(owner => ({
			id: `hq${owner}`, owner, x: owner ? HQ_X : -HQ_X, z: 0, hp: HQ.hp, seen: [owner === 0, owner === 1], hitBy: null, hitAt: -99,
			reload: 0, aim: 0, target: null
		})),
		sites: map.sites.map(createSite),
		units: [],
		shells: [],
		flights: [],
		wrecks: [],
		players: [0, 1].map(() => ({...createFactory(), plans: {}, alerts: {}, known: new Array(CELLS).fill(0), events: [], eventNo: 0})),
		audience: {events: [], eventNo: 0}
	}
	for (const owner of [0, 1]) {
		RULES.startUnits.forEach((type, i) => spawn(state, owner, type, state.hqs[owner], 14, (i - (RULES.startUnits.length - 1) / 2) * 6))
	}
	updateVision(state)
	return state
}

// New vehicles appear on the side facing the enemy
function spawn(state, owner, type, at, ahead, aside) {
	const cell = nearestFree(state.blocked, cellAt(at.x + (owner ? -ahead : ahead), at.z + aside))
	const unit = createUnit(type, owner, cellX(cell), cellZ(cell))
	unit.cargo = VEHICLES[type].cargo ?? 0
	state.units.push(unit)
	return unit
}

// A bomber crosses the target area in a straight line and spreads its bombs over it
function bombRun(state, f, dt) {
	const {flight, bomb} = VEHICLES.bomber
	const {speed, radius, bombs} = flight
	const [ahead, aside] = [Math.sin(f.rot), Math.cos(f.rot)]
	f.t += speed * dt
	f.x += ahead * speed * dt
	f.z += aside * speed * dt
	while (f.dropped < bombs && f.t >= (f.dropped + 0.5) * 2 * radius / bombs) {
		const along = (f.dropped + 0.5) * 2 * radius / bombs - radius
		const across = (Math.random() * 2 - 1) * Math.sqrt(radius ** 2 - along ** 2)
		const spot = inside(f.tx + ahead * along + aside * across, f.tz + aside * along - ahead * across)
		state.shells.push({id: makeId(), type: 'bomber', owner: f.owner, by: f.id, x: f.x, z: f.z, tx: spot.x, tz: spot.z, t: 0, time: bomb.fall})
		f.dropped++
	}
	if (f.t >= 2 * radius) {
		f.phase = 'back'
	}
}

function stepFlights(state, dt) {
	const {time} = VEHICLES.recon.flight
	for (const f of state.flights) {
		const {speed, radius} = VEHICLES[f.type].flight
		if (f.phase === 'bomb') {
			bombRun(state, f, dt)
			continue
		}
		if (f.phase === 'over') {
			f.t += dt
			// Circles above the area while it is revealed
			f.rot += dt * 1.6
			f.x = f.tx - Math.cos(f.rot) * 10
			f.z = f.tz + Math.sin(f.rot) * 10
			if (f.t >= time) {
				f.phase = 'back'
			}
			continue
		}
		const home = state.hqs[f.owner]
		const goal = f.phase === 'out' ? {x: f.tx, z: f.tz} : home
		const d = Math.hypot(goal.x - f.x, goal.z - f.z)
		f.rot = Math.atan2(goal.x - f.x, goal.z - f.z)
		if (d < (f.phase === 'out' && radius || 10)) {
			f.phase = f.phase === 'back' ? 'done' : f.type === 'bomber' ? 'bomb' : 'over'
			continue
		}
		f.x += Math.sin(f.rot) * speed * dt
		f.z += Math.cos(f.rot) * speed * dt
	}
	state.flights = state.flights.filter(f => f.phase !== 'done')
}

export function tick(state, dt, players) {
	const left = state.ids.findIndex(id => id && !players.some(p => p.id === id))
	if (left >= 0 && state.winner === null && state.ids[1 - left]) {
		state.winner = 1 - left
		state.reason = 'left'
	}
	// Equal steps keep results independent of how evenly the browser calls us
	state.rest += dt
	while (state.rest >= STEP - 1e-6) {
		state.rest -= STEP
		if (state.winner === null && !state.choosing) {
			step(state, STEP)
		}
	}
}

function step(state, dt) {
	state.time += dt
	state.step++
	stepFactory(state, 0, dt)
	stepFactory(state, 1, dt)
	stepUnits(state, dt)
	stepBuildings(state, dt)
	stepRepairs(state, dt)
	stepShells(state, dt)
	stepFlights(state, dt)
	for (const wreck of state.wrecks) {
		wreck.left -= dt
	}
	state.wrecks = state.wrecks.filter(w => w.left > 0)
	updateVision(state)
	if (state.ai) {
		think(state, 1, state.ai, action => ACTIONS[action.type](state, 1, action))
	}
}

const ACTIONS = {
	order(state, player, {ids, order, x, z, target, site}) {
		const units = own(state, player, ids)
		if (order === 'stop') {
			units.forEach(u => giveOrder(u, null))
		} else if (order === 'focus') {
			// Only what the player can see may be targeted, or this would reveal hidden units
			const enemy = findEnemy(state, player, target)
			if (enemy?.seen[player]) {
				units.filter(u => VEHICLES[u.type].weapon).forEach(u => giveOrder(u, {type: 'focus', target, x: enemy.x, z: enemy.z}))
			}
		} else if (order === 'supply') {
			const place = supplyGoal(state, player, site)
			if (place) {
				units.filter(u => u.cargo).forEach(u => giveOrder(u, {type: 'supply', site, x: place.x, z: place.z}))
			}
		} else if (['move', 'attack', 'defend', 'retreat', 'bombard'].includes(order) && isPoint(x, z)) {
			const able = order === 'bombard' ? units.filter(u => VEHICLES[u.type].weapon?.shell) : units
			const spots = formation(order === 'bombard' ? 1 : able.length)
			able.forEach((u, i) => {
				const spot = spots[i % spots.length]
				giveOrder(u, {type: order, ...inside(x + spot.x, z + spot.z)})
			})
		}
	},
	mode(state, player, {ids, silent}) {
		own(state, player, ids).forEach(u => u.silent = !!silent)
	},
	build(state, player, {machine, x, y, turned}) {
		if (Object.hasOwn(MACHINES, machine) && Number.isInteger(x) && Number.isInteger(y)) {
			place(state.players[player], machine, x, y, !!turned)
		}
	},
	demolish: (state, player, {id}) => demolish(state.players[player], id),
	toggle: (state, player, {id}) => toggle(state.players[player], id),
	queue: (state, player, {id, vehicle}) => enqueue(state.players[player], id, vehicle),
	cancel: (state, player, {id, item}) => cancel(state.players[player], id, item),
	plan(state, player, {site, kind}) {
		const place = state.sites.find(s => s.id === site && s.found[player])
		if (place && Object.hasOwn(STRUCTURES, kind)) {
			state.players[player].plans[site] = kind
		}
	},
	deploy(state, player, {id, point, site, x, z}) {
		const me = state.players[player]
		const index = me.ready.findIndex(r => r.id === id)
		if (index < 0) {
			return
		}
		const {type} = me.ready[index]
		const {cargo, flight} = VEHICLES[type]
		if (flight) {
			if (isPoint(x, z)) {
				const hq = state.hqs[player]
				state.flights.push({id: makeId(), type, owner: player, x: hq.x, z: hq.z, rot: 0, phase: 'out', t: 0, dropped: 0, tx: inside(x, z).x, tz: inside(x, z).z})
				me.ready.splice(index, 1)
			}
			return
		}
		const depot = state.sites.find(s => s.id === point && s.owner === player && s.kind === 'depot' && s.status === 'active')
		if (state.units.filter(u => u.owner === player).length >= RULES.unitCap || me.materials < (cargo ?? 0) || cargo && site && !supplyGoal(state, player, site)) {
			return
		}
		me.ready.splice(index, 1)
		me.materials -= cargo ?? 0
		// Trucks load at the main factory, so they always start from the base
		const from = cargo || !depot ? state.hqs[player] : depot
		const unit = spawn(state, player, type, from, from === depot ? 8 : 14, Math.random() * 16 - 8)
		if (cargo && site) {
			ACTIONS.order(state, player, {ids: [unit.id], order: 'supply', site})
		}
	}
}

// Supplies can only be sent once it's decided what they are for
function supplyGoal(state, player, id) {
	const site = state.sites.find(s => s.id === id && s.found[player])
	if (site && !plannedKind(state, player, site)) {
		tell(state, player, {type: 'text', tone: 'bad', text: 'Choose what to build there first', x: site.x, z: site.z})
		return null
	}
	return site
}

const own = (state, player, ids) => Array.isArray(ids) ? state.units.filter(u => u.owner === player && ids.includes(u.id)) : []
const isPoint = (x, z) => Number.isFinite(x) && Number.isFinite(z)
const inside = (x, z) => ({x: clamp(x, 1 - WIDTH / 2, WIDTH / 2 - 1), z: clamp(z, 1 - DEPTH / 2, DEPTH / 2 - 1)})

export function onAction(state, playerId, action) {
	const player = state.ids.indexOf(playerId)
	// The round number drops late clicks from an earlier match
	if (player < 0 || !action || action.round !== state.round) {
		return
	}
	if (action.type === 'rematch') {
		if (state.winner !== null && !state.votes.includes(player)) {
			state.votes.push(player)
			if (state.votes.length === state.ids.filter(Boolean).length) {
				Object.assign(state, createState(state.ids), {round: state.round + 1})
			}
		}
	} else if (state.choosing) {
		if (action.type === 'opponent' && (action.level === null || Object.hasOwn(AI, action.level))) {
			state.choosing = false
			state.ai = action.level && createAI(action.level)
		}
	} else if (state.winner === null && Object.hasOwn(ACTIONS, action.type)) {
		ACTIONS[action.type](state, player, action)
	}
}
