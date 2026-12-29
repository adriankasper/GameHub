// Game rules. Runs on the host; no rendering here, so new services and events can be added in one place
import {GATES, TRUCK_HOME, TROLLEY_HOME} from './layout.js'

export const SHIFT_FLIGHTS = 5
export const ASSIGN_TIME = 45
export const TAXI_TIME = 14
export const DEPART_TIME = 16
export const PAX_GAP = 2.5
export const PAX_WALK = 5
export const BOARD_GAP = 0.9
export const BOARD_WALK = 9
export const FUEL_TIME = 12
export const TROLLEY_SIZE = 8

const AIRLINES = [
	{name: 'Baltic Breeze', code: 'BB', color: 0x2f80ed},
	{name: 'Sunny Jet', code: 'SJ', color: 0xf2994a},
	{name: 'Nordwing', code: 'NW', color: 0x27ae60},
	{name: 'Cherry Air', code: 'CH', color: 0xeb5757}
]
const TYPES = ['A220', 'B737', 'E190']

export const SAFE_ITEMS = ['shirt', 'shoe', 'bottle', 'laptop', 'camera', 'book', 'teddy', 'headphones', 'umbrella']
export const BAD_ITEMS = ['pistol', 'knife', 'dynamite', 'grenade']

const pick = list => list[Math.floor(Math.random() * list.length)]

export function createState() {
	return {
		time: 0,
		nextAt: 6,
		count: 0,
		serial: 0,
		flights: [],
		bags: [],
		score: 0,
		over: false,
		events: [],
		eventNo: 0,
		truck: {driver: null, ...TRUCK_HOME},
		trolley: {driver: null, ...TROLLEY_HOME},
		stats: {done: 0, delayed: 0, missed: 0, checks: 0, correct: 0, turnaround: 0}
	}
}

function event(state, sound, text) {
	state.events.push({n: ++state.eventNo, sound, text})
	if (state.events.length > 8) {
		state.events.shift()
	}
}

function makeContents(hasBad) {
	const items = []
	const total = 3 + Math.floor(Math.random() * 3)
	for (let i = 0; i < total; i++) {
		items.push({kind: pick(SAFE_ITEMS)})
	}
	if (hasBad) {
		items[Math.floor(Math.random() * total)] = {kind: pick(BAD_ITEMS)}
	}
	// One item per cell of a 3x2 grid, so nothing is fully hidden
	const cells = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5)
	items.forEach((item, i) => {
		item.x = cells[i] % 3
		item.y = Math.floor(cells[i] / 3)
		item.rot = Math.round((Math.random() - 0.5) * 90)
		item.tint = Math.floor(Math.random() * 3)
	})
	return items
}

function spawnFlight(state) {
	const n = ++state.count
	const airline = pick(AIRLINES)
	const pax = Math.min(3 + n * 2, 18)
	const bagCount = pax + Math.min(n, 6)
	const badChance = Math.min(0.15 + n * 0.04, 0.35)
	// The first flight always has one prohibited item, so players see the mechanic
	const forced = Math.floor(Math.random() * bagCount)
	state.flights.push({
		id: n,
		code: `${airline.code}${100 + Math.floor(Math.random() * 900)}`,
		airline: airline.name,
		color: airline.color,
		type: pick(TYPES),
		pax,
		bagCount,
		bad: Array.from({length: bagCount}, (_, i) => i === forced && n === 1 || Math.random() < badChance),
		status: 'inbound',
		gate: null,
		since: state.time,
		spawned: 0,
		fuel: 'needed',
		fuelLeft: FUEL_TIME,
		stairs: false,
		boardStart: null,
		boarded: 0,
		delayed: false,
		limit: Math.max(150, 270 - n * 20) + pax * 4,
		points: 0
	})
	event(state, 'alert', `Inbound flight ${state.flights.at(-1).code} - assign a gate at the operations computer`)
}

function addScore(state, flight, points) {
	state.score += points
	if (flight) {
		flight.points += points
	}
}

export function progress(state, flight) {
	const bags = state.bags.filter(b => b.flight === flight.id)
	const inspected = bags.filter(b => !['belt', 'scan', 'suspect', 'flagged'].includes(b.status)).length
	const loaded = bags.filter(b => b.status === 'loaded').length
	const waiting = bags.filter(b => b.status === 'flagged').length
	return {
		inspected,
		loaded,
		waiting,
		ready: flight.status === 'parked' && inspected === flight.bagCount && loaded === flight.bagCount &&
			flight.fuel === 'done' && flight.boarded === flight.pax
	}
}

function updateFlight(state, f) {
	const age = state.time - f.since

	if (f.status === 'inbound' && age > ASSIGN_TIME) {
		f.status = 'done'
		state.stats.missed++
		addScore(state, f, -200)
		event(state, 'bad', `${f.code} was diverted: no gate in time (-200)`)
	} else if (f.status === 'taxiing' && age > TAXI_TIME) {
		f.status = 'parked'
		f.since = state.time
		event(state, 'good', `${f.code} parked at ${GATES[f.gate].name}. Passengers are on their way`)
	} else if (f.status === 'departing' && age > DEPART_TIME) {
		f.status = 'done'
		event(state, 'takeoff', `${f.code} is airborne!`)
	} else if (f.status === 'parked') {
		// Each passenger drops their bags on reaching the check-in desk
		while (f.spawned < f.pax && age > f.spawned * PAX_GAP + PAX_WALK) {
			const extra = f.bagCount - f.pax
			const own = f.spawned < extra ? 2 : 1
			for (let i = 0; i < own; i++) {
				const index = state.bags.filter(b => b.flight === f.id).length
				state.bags.push({
					id: ++state.serial,
					flight: f.id,
					status: 'belt',
					since: state.time,
					holder: null,
					bad: f.bad[index],
					items: makeContents(f.bad[index])
				})
			}
			f.spawned++
		}
		if (f.fuel === 'fueling') {
			f.fuelLeft -= state.dt
			if (f.fuelLeft <= 0) {
				f.fuelLeft = 0
				f.fuel = 'full'
				event(state, 'ding', `${f.code} is fuelled. Disconnect the hose`)
			}
		}
		if (f.boardStart !== null && f.boarded < f.pax) {
			f.boarded = Math.max(0, Math.min(f.pax, Math.floor((state.time - f.boardStart - BOARD_WALK) / BOARD_GAP) + 1))
			if (f.boarded === f.pax) {
				addScore(state, f, 100)
				event(state, 'ding', `${f.code}: all passengers on board (+100)`)
			}
		}
		if (!f.delayed && age > f.limit) {
			f.delayed = true
			state.stats.delayed++
			addScore(state, f, -150)
			event(state, 'bad', `${f.code} is delayed (-150)`)
		}
		if (progress(state, f).ready) {
			const bonus = 100 + Math.max(0, Math.round(f.limit - age))
			addScore(state, f, bonus)
			state.stats.done++
			state.stats.turnaround += age
			f.turnaround = Math.round(age)
			f.status = 'departing'
			f.since = state.time
			event(state, 'ready', `${f.code} ready for departure! Turnaround bonus +${bonus}, flight total ${f.points}`)
		}
	}
}

export function tick(state, dt, players) {
	if (state.over) {
		return
	}
	state.time += dt
	state.dt = dt

	const active = state.flights.filter(f => f.status !== 'done')
	const limit = state.count < 2 ? 1 : state.count < 4 ? 2 : 3
	if (state.count < SHIFT_FLIGHTS && active.length < limit && state.time >= state.nextAt) {
		spawnFlight(state)
		state.nextAt = state.time + Math.max(45, 100 - state.count * 12)
	}
	// Don't leave the airport empty
	if (!active.length && state.nextAt > state.time + 10) {
		state.nextAt = state.time + 10
	}
	for (const f of state.flights) {
		updateFlight(state, f)
	}
	if (state.count >= SHIFT_FLIGHTS && state.flights.every(f => f.status === 'done')) {
		state.over = true
	}

	// Release anything held by someone who left
	const here = id => players.some(p => p.id === id)
	for (const vehicle of [state.truck, state.trolley]) {
		if (vehicle.driver && !here(vehicle.driver)) {
			vehicle.driver = null
		}
	}
	for (const bag of state.bags) {
		if (bag.status === 'carried' && !here(bag.holder)) {
			bag.status = 'cleared'
			bag.holder = null
			delete bag.at
		}
	}
}

export function onAction(state, playerId, action, players) {
	// Exactly two players work the airport; anyone else watches
	if (players.findIndex(p => p.id === playerId) > 1) {
		return
	}
	if (action.type === 'newShift') {
		if (state.over) {
			for (const key of Object.keys(state)) {
				delete state[key]
			}
			Object.assign(state, createState())
		}
		return
	}
	if (state.over) {
		return
	}

	const flight = state.flights.find(f => f.id === action.flight)
	const bag = state.bags.find(b => b.id === action.bag)
	const held = state.bags.find(b => b.status === 'carried' && b.holder === playerId)
	const {truck, trolley} = state
	const parked = flight?.status === 'parked'

	switch (action.type) {
	case 'assign': {
		const taken = state.flights.some(f => f.gate === action.gate && f.status !== 'done' && f.status !== 'departing')
		if (flight?.status === 'inbound' && GATES[action.gate] && !taken) {
			flight.gate = action.gate
			flight.status = 'taxiing'
			flight.since = state.time
			event(state, 'good', `${flight.code} is taxiing to ${GATES[action.gate].name}`)
		}
		break
	}
	case 'flag':
		if (bag && (bag.status === 'belt' || bag.status === 'scan')) {
			bag.status = 'suspect'
		} else if (bag?.status === 'suspect') {
			bag.status = 'belt'
		}
		break
	case 'clear':
	case 'send': {
		const owner = state.flights.find(f => f.id === bag?.flight)
		const expected = action.type === 'send' ? 'suspect' : 'belt'
		if (!bag || (bag.status !== expected && !(expected === 'belt' && bag.status === 'scan'))) {
			break
		}
		const correct = bag.bad === (action.type === 'send')
		state.stats.checks++
		if (correct) {
			state.stats.correct++
			addScore(state, owner, bag.bad ? 100 : 40)
		} else {
			addScore(state, owner, bag.bad ? -150 : -50)
		}
		if (action.type === 'send') {
			bag.status = 'flagged'
			event(state, correct ? 'good' : 'bad', correct ? 'Prohibited item spotted (+100). Search the bag at the red table' : 'That bag was safe (-50). Check it at the red table')
		} else if (bag.bad) {
			bag.status = 'flagged'
			event(state, 'bad', 'MISSED a prohibited item (-150)! Security pulled the bag to the red table')
		} else {
			bag.status = 'cleared'
			event(state, 'good', 'Bag cleared (+40)')
		}
		break
	}
	case 'search':
		if (bag?.status === 'flagged') {
			const found = bag.bad
			bag.items = bag.items.filter(item => !BAD_ITEMS.includes(item.kind))
			bag.bad = false
			bag.status = 'cleared'
			event(state, 'good', found ? 'Item confiscated. Bag is now safe' : 'Nothing illegal inside')
		}
		break
	case 'pickup':
		if (!held && trolley.driver !== playerId && truck.driver !== playerId && (bag?.status === 'cleared' || bag?.status === 'trolley')) {
			bag.status = 'carried'
			bag.holder = playerId
		}
		break
	case 'drop':
		if (held) {
			held.status = 'cleared'
			held.holder = null
			held.at = {x: action.x, z: action.z}
		}
		break
	case 'stow':
		if (held && state.bags.filter(b => b.status === 'trolley').length < TROLLEY_SIZE) {
			held.status = 'trolley'
			held.holder = null
		}
		break
	case 'loadHeld':
		if (parked && held?.flight === flight.id) {
			held.status = 'loaded'
			held.holder = null
			loadedCheck(state, flight)
		}
		break
	case 'unload':
		if (parked) {
			const own = state.bags.filter(b => b.status === 'trolley' && b.flight === flight.id)
			own.forEach(b => b.status = 'loaded')
			if (own.length) {
				event(state, 'ding', `Loaded ${own.length} bags onto ${flight.code}`)
				loadedCheck(state, flight)
			}
		}
		break
	case 'drive':
	case 'tow': {
		const vehicle = action.type === 'drive' ? truck : trolley
		const hose = action.type === 'drive' && state.flights.some(f => f.status === 'parked' && ['connected', 'fueling', 'full'].includes(f.fuel))
		if (!vehicle.driver && !held && !hose && truck.driver !== playerId && trolley.driver !== playerId) {
			vehicle.driver = playerId
		}
		break
	}
	case 'release':
		for (const vehicle of [truck, trolley]) {
			if (vehicle.driver === playerId) {
				Object.assign(vehicle, {driver: null, x: action.x, z: action.z, rot: action.rot})
			}
		}
		break
	case 'connect':
		if (parked && flight.fuel === 'needed' && !truck.driver &&
			Math.hypot(truck.x - GATES[flight.gate].fuel.x, truck.z - GATES[flight.gate].fuel.z) < 8 &&
			!state.flights.some(f => f.status === 'parked' && ['connected', 'fueling', 'full'].includes(f.fuel))) {
			flight.fuel = 'connected'
		}
		break
	case 'pump':
		if (parked && flight.fuel === 'connected') {
			flight.fuel = 'fueling'
		}
		break
	case 'disconnect':
		if (parked && flight.fuel === 'full') {
			flight.fuel = 'done'
			addScore(state, flight, 100)
			event(state, 'ding', `${flight.code} refuelling complete (+100)`)
		}
		break
	case 'stairs':
		if (parked) {
			flight.stairs = true
		}
		break
	case 'board':
		if (parked && flight.stairs && flight.spawned === flight.pax && flight.boardStart === null) {
			flight.boardStart = state.time
			event(state, 'good', `Boarding ${flight.code}`)
		}
		break
	}
}

function loadedCheck(state, flight) {
	if (progress(state, flight).loaded === flight.bagCount) {
		addScore(state, flight, 100)
		event(state, 'ding', `${flight.code}: all baggage loaded (+100)`)
	}
}
