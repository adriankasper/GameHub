// The whole match. Runs on the host only; players see it through view.js
import {AI, HQ, HQ_X, MACHINES, NEUTRAL, SETTINGS, VEHICLES, STRUCTURES} from '../data.js'
import {CELLS, cellAt, cellX, cellZ, inside} from './grid.js'
import {generateMap} from './map.js'
import {roadPoints} from './roadlines.js'
import {nearestFree} from './path.js'
import {knowsSite, updateVision} from './vision.js'
import {findEnemy, gap, stepShells} from './combat.js'
import {launch, stepFlights} from './flights.js'
import {createUnit, formation, giveOrder, selfDestruct, stepUnits} from './units.js'
import {countdown, createSite, isEndless, plannedKind, stepBuildings, stepRepairs, stepShields} from './sites.js'
import {tell} from './events.js'
import {assignWrecks, stepWrecks, unloadOrder} from './salvage.js'
import {createAI, think} from './ai.js'
import {testAction} from './testing.js'
import {createHistory, record} from './history.js'
import {armyLimit, cancel, createFactory, demolish, enqueue, isInUse, loadPrice, order, place, rally, repeat, stepFactory, toggle} from './factory.js'

const STEP = 0.1

// host: who sets up the match. If they only watch, the first player does
export function createState(seats = [], seed = Math.floor(Math.random() * 1e9), host = null) {
	const map = generateMap(seed)
	const state = {
		ids: [seats[0] ?? null, seats[1] ?? null],
		host,
		// Someone first chooses the settings, and a lone player an opponent. The match waits for that
		choosing: true,
		settings: null,
		pace: 1, // how fast time passes, only changes in testing mode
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
		roads: roadPoints(map.terrain),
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
		audience: {events: [], eventNo: 0},
		history: createHistory()
	}
	updateVision(state)
	return state
}

// The seat of whoever chooses the settings
export const chooser = state => state.host && state.ids[1] === state.host ? 1 : 0

// How many starting vehicles stand next to each other
const START_ROW = 5

// Only what is on offer. Anything else becomes the normal value
export function begin(state, level = null, chosen = {}) {
	const settings = Object.fromEntries(Object.entries(SETTINGS).map(([name, {options, start}]) => [name, options.includes(chosen?.[name]) ? chosen[name] : start]))
	state.settings = {...settings, testing: chosen?.testing === true}
	const {income, speed, materials, army} = settings
	state.players.forEach(me => Object.assign(me, {income, speed, materials, army}))
	const types = Object.keys(SETTINGS).filter(name => SETTINGS[name].vehicle).flatMap(type => Array(settings[type]).fill(type))
	// Next to a lake several would end up on the same free spot
	const taken = [...state.blocked]
	for (const owner of [0, 1]) {
		types.forEach((type, i) => {
			const row = Math.floor(i / START_ROW)
			const wide = Math.min(START_ROW, types.length - row * START_ROW)
			const unit = spawn(state, owner, type, state.hqs[owner], 14 + row * 6, (i % START_ROW - (wide - 1) / 2) * 6, taken)
			for (let c = 0; c < taken.length; c++) {
				taken[c] ||= Math.hypot(cellX(c) - unit.x, cellZ(c) - unit.z) < 4.5
			}
		})
	}
	updateVision(state)
	state.choosing = false
	state.ai = level && createAI(level)
}

// New vehicles appear on the side facing the enemy
function spawn(state, owner, type, at, ahead, aside, taken = state.blocked) {
	const cell = nearestFree(taken, cellAt(at.x + (owner ? -ahead : ahead), at.z + aside))
	const unit = createUnit(type, owner, cellX(cell), cellZ(cell))
	unit.cargo = VEHICLES[type].cargo ?? 0
	state.units.push(unit)
	return unit
}

// Vehicles from factories with a rally point leave on their own, from the nearest place they can start at
function gather(state, player) {
	const me = state.players[player]
	for (const item of me.ready.filter(r => r.from && VEHICLES[r.type].weapon)) {
		const point = me.machines.find(m => m.id === item.from)?.rally
		if (!point) {
			continue
		}
		const army = state.units.filter(u => u.owner === player)
		if (army.length >= armyLimit(me)) {
			return
		}
		me.ready.splice(me.ready.indexOf(item), 1)
		const hq = state.hqs[player]
		const from = state.sites.filter(s => s.owner === player && s.kind === 'depot' && s.status === 'active')
			.reduce((best, s) => gap(s, point) < gap(best, point) ? s : best, hq)
		const unit = spawn(state, player, item.type, from, from === hq ? 14 : 8, Math.random() * 16 - 8)
		// The first place around the point that nobody else stands on or drives to. Wide apart, because of bombers
		const spots = formation(army.length + 1).map(s => inside(point.x + s.x * 1.8, point.z + s.z * 1.8))
		const spot = spots.find(s => army.every(u => gap(u.order ?? u, s) > 5)) ?? point
		giveOrder(unit, {type: 'attack', x: spot.x, z: spot.z})
	}
}

export function tick(state, dt, players) {
	const left = state.ids.findIndex(id => id && !players.some(p => p.id === id))
	if (left >= 0 && state.winner === null && state.ids[1 - left]) {
		state.winner = 1 - left
		state.reason = 'left'
		record(state)
	}
	// Equal steps keep results independent of how evenly the browser calls us
	state.rest += dt * state.pace
	while (state.rest >= STEP - 1e-6) {
		state.rest -= STEP
		if (state.winner === null && !state.choosing) {
			step(state, STEP)
		}
	}
}

function step(state, dt) {
	const before = state.time
	state.time += dt
	state.step++
	stepShields(state, before)
	stepFactory(state, 0, dt)
	stepFactory(state, 1, dt)
	gather(state, 0)
	gather(state, 1)
	stepUnits(state, dt)
	stepBuildings(state, dt)
	stepRepairs(state, dt)
	stepShells(state, dt)
	stepFlights(state, dt)
	stepWrecks(state, dt)
	updateVision(state)
	if (state.ai) {
		think(state, 1, state.ai, action => ACTIONS[action.type](state, 1, action))
	}
	record(state)
}

const ACTIONS = {
	// queue: after the orders the vehicles already have
	order(state, player, {ids, order, x, z, target, site, queue}) {
		const units = own(state, player, ids)
		if (order === 'stop') {
			units.forEach(u => giveOrder(u, null))
		} else if (order === 'focus') {
			// Only what the player can see may be targeted, or this would reveal hidden units
			const enemy = findEnemy(state, player, target)
			// A shield nobody has seen stays a secret
			const shield = enemy?.seen[player] ? enemy.shield : enemy?.memory?.[player].shield
			if (shield > state.time) {
				tell(state, player, {type: 'text', tone: 'bad', text: isEndless(shield) ? 'Nothing can damage that while it has a shield' : `The shield there lasts for another ${countdown(Math.ceil(shield - state.time))}`, x: enemy.x, z: enemy.z})
			} else if (enemy?.seen[player]) {
				units.filter(u => VEHICLES[u.type].weapon).forEach(u => giveOrder(u, {type: 'focus', target, x: enemy.x, z: enemy.z}, queue))
			}
		} else if (order === 'supply') {
			const place = supplyGoal(state, player, site)
			if (place) {
				units.filter(u => carries(u, queue)).forEach(u => giveOrder(u, {type: 'supply', site, x: place.x, z: place.z}, queue))
			}
		} else if (order === 'collect') {
			const jobs = assignWrecks(state, player, units, target)
			jobs.forEach(j => giveOrder(j.unit, j.order, queue))
			if (!jobs.length) {
				tell(state, player, {type: 'text', tone: 'bad', text: 'None of your destroyed vehicles are left to collect'})
			}
		} else if (order === 'unload') {
			units.filter(u => carries(u, queue)).forEach(u => giveOrder(u, unloadOrder(state, u, target), queue))
		} else if (['move', 'attack', 'defend', 'retreat', 'bombard'].includes(order) && isPoint(x, z)) {
			const able = order === 'bombard' ? units.filter(u => VEHICLES[u.type].weapon?.shell) : units
			const spots = formation(order === 'bombard' ? 1 : able.length)
			able.forEach((u, i) => {
				const spot = spots[i % spots.length]
				giveOrder(u, {type: order, ...inside(x + spot.x, z + spot.z)}, queue)
			})
		}
	},
	mode(state, player, {ids, silent}) {
		own(state, player, ids).forEach(u => u.silent = !!silent)
	},
	// Makes room when the army is full. Harms nobody else, or cheap jeeps would become bombs
	destruct(state, player, {ids}) {
		const units = own(state, player, ids).filter(u => u.fuse === null)
		selfDestruct(units)
		if (units.length) {
			const [{type}] = units
			tell(state, player, {type: 'text', tone: 'bad', text: units.length === 1 ? `${VEHICLES[type].name} self-destructs` : `${units.length} vehicles self-destruct`})
		}
	},
	build(state, player, {machine, x, y, turned}) {
		if (Object.hasOwn(MACHINES, machine) && Number.isInteger(x) && Number.isInteger(y)) {
			place(state.players[player], machine, x, y, !!turned)
		}
	},
	demolish(state, player, {id}) {
		const me = state.players[player]
		const machine = me.machines.find(m => m.id === id)
		if (machine && !isInUse(me, machine, state.units.filter(u => u.owner === player).length)) {
			demolish(me, id)
		}
	},
	toggle: (state, player, {id}) => toggle(state.players[player], id),
	repeat: (state, player, {vehicle, on}) => repeat(state.players[player], vehicle, on),
	rally: (state, player, {id, x, z}) => rally(state.players[player], id, isPoint(x, z) ? inside(x, z) : null),
	// Without a factory the best one is chosen
	queue: (state, player, {id, vehicle}) => id ? enqueue(state.players[player], id, vehicle) : order(state.players[player], vehicle),
	cancel: (state, player, {vehicle}) => cancel(state.players[player], vehicle),
	plan(state, player, {site, kind}) {
		const place = state.sites.find(s => s.id === site && knowsSite(s, player))
		if (place && Object.hasOwn(STRUCTURES, kind)) {
			state.players[player].plans[site] = kind
		}
	},
	// A certain one, or any of a kind
	deploy(state, player, {id, vehicle, point, site, x, z}) {
		const me = state.players[player]
		const index = me.ready.findIndex(r => r.id === id || r.type === vehicle)
		if (index < 0) {
			return
		}
		const {type} = me.ready[index]
		const {cargo, flight} = VEHICLES[type]
		if (flight) {
			if (isPoint(x, z)) {
				launch(state, player, type, x, z)
				me.ready.splice(index, 1)
			}
			return
		}
		const depot = state.sites.find(s => s.id === point && s.owner === player && s.kind === 'depot' && s.status === 'active')
		if (state.units.filter(u => u.owner === player).length >= armyLimit(me) || me.materials < loadPrice(me, type) || cargo && site && !supplyGoal(state, player, site)) {
			return
		}
		me.ready.splice(index, 1)
		me.materials -= loadPrice(me, type)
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
	const site = state.sites.find(s => s.id === id && knowsSite(s, player))
	if (site?.owner === NEUTRAL) {
		tell(state, player, {type: 'text', tone: 'bad', text: 'The neutral building there has to be destroyed first', x: site.x, z: site.z})
		return null
	}
	if (site && !plannedKind(state, player, site)) {
		tell(state, player, {type: 'text', tone: 'bad', text: 'Choose what to build there first', x: site.x, z: site.z})
		return null
	}
	return site
}

// A jeep that is told to collect wrecks can already be told what to do as a truck
const carries = (unit, later) => unit.cargo || later && [unit.order, ...unit.queue].some(o => o?.type === 'collect')

const own = (state, player, ids) => Array.isArray(ids) ? state.units.filter(u => u.owner === player && ids.includes(u.id)) : []
const isPoint = (x, z) => Number.isFinite(x) && Number.isFinite(z)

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
				Object.assign(state, createState(state.ids, undefined, state.host), {round: state.round + 1})
			}
		}
	} else if (state.choosing) {
		const alone = !state.ids[1]
		if (action.type === 'start' && player === chooser(state) && (!alone || action.level === null || Object.hasOwn(AI, action.level))) {
			begin(state, alone ? action.level : null, action.settings)
		}
	} else if (action.type === 'test') {
		if (state.settings.testing && state.winner === null) {
			testAction(state, player, action)
		}
	} else if (state.winner === null && Object.hasOwn(ACTIONS, action.type)) {
		ACTIONS[action.type](state, player, action)
	}
}
