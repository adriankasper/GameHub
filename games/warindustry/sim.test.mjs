import {test} from 'node:test'
import assert from 'node:assert/strict'
import {begin, createState, onAction, tick} from './sim/index.js'
import {record} from './sim/history.js'
import {view} from './sim/view.js'
import {createUnit} from './sim/units.js'
import {clearSite, explode} from './sim/combat.js'
import {armyLimit, isWorking, stockLimit} from './sim/factory.js'
import {flightPath} from './sim/flights.js'
import {createAI, think} from './sim/ai.js'
import {remember, updateVision} from './sim/vision.js'
import {CELLS, FIELD, FOREST, LAKE, angleTo, cellAt} from './sim/grid.js'
import {MARGIN, readRow} from './sim/land.js'
import {AI, CENTRE, GRAPHS, HQ, MACHINES, NEUTRAL, RULES, SETTINGS, SHIELDS, STRUCTURES, UNFINISHED, VEHICLES} from './data.js'

const PLAYERS = [{id: 'a'}, {id: 'b'}]

// Two players, with the normal settings
function newMatch(seed, settings) {
	const state = createState(['a', 'b'], seed)
	begin(state, null, settings)
	return state
}

// What a view says about one row of the map. below: also the hidden edge beyond the explored land
function rowOf({terrain}, r, below = false) {
	const cells = []
	readRow(terrain[r], (c, known, land) => cells[c] = below ? land : known)
	return cells
}

// The three free machines next to each other
function placeFree(state, id) {
	;['generator', 'extractor', 'light'].forEach((machine, i) => act(state, id, {type: 'build', machine, x: i * 3, y: 0, turned: false}))
}

// An empty field without starting units, so nothing random gets in the way
function setup() {
	const state = newMatch(1)
	state.units = []
	state.terrain.fill(FIELD)
	state.blocked.fill(0)
	freeCentre(state)
	placeFree(state, 'a')
	return state
}

// Without the neutral turret, which would shoot at everything in the middle
const freeCentre = state => clearSite(state.sites.find(s => s.centre))

function add(state, type, owner, x, z) {
	const unit = createUnit(type, owner, x, z)
	unit.cargo = VEHICLES[type].cargo ?? 0
	state.units.push(unit)
	return unit
}

function run(state, seconds, players = PLAYERS) {
	for (let i = 0; i < seconds * 10; i++) {
		tick(state, 0.1, players)
	}
}

const act = (state, id, action) => onAction(state, id, {round: state.round, ...action})
const order = (state, id, units, name, extra) => act(state, id, {type: 'order', ids: units.map(u => u.id), order: name, ...extra})
const near = (unit, x, z, d) => Math.hypot(unit.x - x, unit.z - z) <= d

test('the state survives JSON', () => {
	const state = newMatch(5)
	run(state, 5)
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('vehicles cross real maps without entering lakes', () => {
	for (let seed = 0; seed < 8; seed++) {
		const state = newMatch(seed)
		const mine = state.units.filter(u => u.owner === 0)
		order(state, 'a', mine, 'retreat', {x: 160, z: 60})
		for (let i = 0; i < 800; i++) {
			run(state, 0.1)
			for (const u of mine) {
				assert.notEqual(state.terrain[cellAt(u.x, u.z)], LAKE)
			}
		}
		assert.ok(mine.some(u => near(u, 160, 60, 12)), `seed ${seed}`)
	}
})

test('a group arrives spread out', () => {
	const state = setup()
	const group = Array.from({length: 12}, (_, i) => add(state, 'tank', 0, -60 + i % 4 * 5, i * 2))
	order(state, 'a', group, 'move', {x: 0, z: 0})
	run(state, 30)
	for (const u of group) {
		assert.ok(near(u, 0, 0, 16))
		assert.ok(group.every(o => o === u || !near(o, u.x, u.z, 3)))
	}
})

test('players only control their own units', () => {
	const state = setup()
	const tank = add(state, 'tank', 1, 0, 0)
	order(state, 'a', [tank], 'move', {x: 50, z: 0})
	order(state, 'x', [tank], 'move', {x: 50, z: 0})
	assert.equal(tank.order, null)
	order(state, 'b', [tank], 'move', {x: NaN, z: 0})
	assert.equal(tank.order, null)
	for (const junk of [null, 5, {}, {type: 'constructor'}, {type: 'order'}, {type: 'build', machine: 'toString', x: 0, y: 0}, {type: 'queue'}, {type: 'deploy'}]) {
		assert.doesNotThrow(() => onAction(state, 'a', junk && typeof junk === 'object' ? {round: 0, ...junk} : junk))
	}
})

test('fog hides enemies, and forests hide them until touching distance', () => {
	const state = setup()
	const jeep = add(state, 'jeep', 0, 0, 0)
	const tank = add(state, 'tank', 1, 60, 0)
	jeep.silent = tank.silent = true
	const sees = () => {
		updateVision(state)
		return view(state, 'a').units.some(u => u.id === tank.id)
	}
	assert.ok(!sees())
	tank.x = 20
	assert.ok(sees())
	state.terrain.fill(FOREST)
	assert.ok(!sees())
	tank.x = 5
	assert.ok(sees())
	// Firing gives it away
	tank.x = 20
	tank.reveal = 1
	assert.ok(sees())
})

test('only a patch of trees bigger than the vehicle hides it', () => {
	const state = setup()
	const tank = add(state, 'tank', 1, 1, 1)
	const scout = add(state, 'jeep', 1, 1, 1)
	add(state, 'tank', 0, 16, 1).silent = true
	const hidden = (...trees) => {
		state.terrain.fill(FIELD)
		trees.forEach(([x, z]) => state.terrain[cellAt(x, z)] = FOREST)
		updateVision(state)
		return [tank, scout].map(u => !u.seen[0])
	}
	const block = (w, h) => Array.from({length: w * h}, (_, i) => [1 + i % w * 2, 1 + Math.floor(i / w) * 2])
	assert.deepEqual(hidden([1, 1]), [false, false], 'a single tree')
	assert.deepEqual(hidden(...block(2, 2)), [false, false])
	assert.deepEqual(hidden(...block(3, 2)), [false, true], 'enough for a scout')
	assert.deepEqual(hidden(...block(3, 3)), [true, true])
	assert.deepEqual(hidden([1, 1], ...block(5, 5).map(([x, z]) => [x + 4, z])), [false, false], 'trees further away do not count')
	assert.deepEqual(hidden(...block(1, 20)), [false, false], 'nor does the end of a thin row')
	assert.deepEqual(hidden(...block(12, 12)), [true, true], 'even the edge of a real forest does')
})

test('recon planes see into forests, radio stations do not', () => {
	const state = setup()
	const tank = add(state, 'tank', 1, 20, 0)
	Object.assign(state.sites[0], {x: 0, z: 0, owner: 0, kind: 'radio', status: 'active', hp: 250})
	state.flights.push({id: 'f', type: 'recon', owner: 0, x: 20, z: 0, tx: 20, tz: 0, rot: 0, phase: 'over', t: 0, fall: null})
	updateVision(state)
	assert.ok(tank.seen[0])
	state.terrain.fill(FOREST)
	updateVision(state)
	assert.ok(tank.seen[0])
	state.flights = []
	updateVision(state)
	assert.ok(!tank.seen[0])
})

test('nothing hidden is sent to the other player', () => {
	const state = newMatch(3)
	const [, mine] = [state.units.filter(u => u.owner === 0), state.units.filter(u => u.owner === 1)]
	act(state, 'b', {type: 'plan', site: 's5', kind: 'radio'})
	state.players[1].ready.push({id: 'secretready', type: 'tank'})
	placeFree(state, 'b')
	run(state, 2)
	const text = JSON.stringify(view(state, 'a'))
	for (const secret of [...mine.map(u => u.id), ...state.players[1].machines.map(m => m.id), 'secretready']) {
		assert.ok(!text.includes(secret))
	}
	assert.equal(view(state, 'a').hqs[1].hp, null)
	assert.equal(view(state, 'a').hqs[1].aim, null)
	assert.equal(typeof view(state, 'a').hqs[0].aim, 'number')
	assert.ok(view(state, 'a').sites.length < 9)
	assert.ok(!('blocked' in view(state, 'a')) && !('players' in view(state, 'a')))
	// The unexplored half of the map stays unknown
	assert.equal(rowOf(view(state, 'a'), 70)[220], 0)
})

test('a position out of sight stays the way it was last seen', () => {
	const state = setup()
	const site = Object.assign(state.sites[0], {x: 0, z: 0, owner: 1, kind: 'turret', status: 'active', hp: 400})
	const seen = () => view(state, 'a').sites.find(s => s.id === site.id)
	const scout = add(state, 'jeep', 0, -20, 0)
	scout.silent = true
	updateVision(state)
	assert.deepEqual([seen().side, seen().kind, seen().seen], ['enemy', 'turret', true])
	scout.x = -120
	Object.assign(site, {kind: 'radio', hp: 100})
	updateVision(state)
	assert.deepEqual([seen().side, seen().kind, seen().hp, seen().seen], ['enemy', 'turret', 400, false])
	assert.ok(!JSON.stringify(view(state, 'a').sites).includes('radio'))
	scout.x = -20
	updateVision(state)
	assert.deepEqual([seen().kind, seen().hp], ['radio', 100])
	// The owner knows when it is destroyed, with nobody left there
	add(state, 'tank', 0, -12, 0)
	Object.assign(site, {hp: 1})
	run(state, 5)
	assert.equal(site.owner, null)
	const lost = view(state, 'b').sites.find(s => s.id === site.id)
	assert.deepEqual([lost.side, lost.kind], ['neutral', null])
	assert.equal(seen().side, 'neutral')
})

test('tanks beat jeeps of the same price, friendly fire does nothing', () => {
	const state = setup()
	add(state, 'tank', 0, 0, 0)
	add(state, 'tank', 0, 0, 8)
	for (let i = 0; i < 7; i++) {
		add(state, 'jeep', 1, 12, i * 3 - 6)
	}
	run(state, 40)
	assert.ok(state.units.length && state.units.every(u => u.owner === 0))
	assert.ok(state.wrecks.length, 'wrecks stay for a while')
	run(state, RULES.wreckTime)
	assert.equal(state.wrecks.length, 0)
})

test('silent units wait until attacked or told to fire', () => {
	const state = setup()
	const tank = add(state, 'tank', 0, 0, 0)
	const truck = add(state, 'truck', 1, 10, 0)
	act(state, 'a', {type: 'mode', ids: [tank.id], silent: true})
	run(state, 5)
	assert.equal(truck.hp, VEHICLES.truck.hp)
	order(state, 'a', [tank], 'focus', {target: truck.id})
	run(state, 8)
	assert.ok(!state.units.includes(truck))
	const jeep = add(state, 'jeep', 1, 10, 0)
	run(state, 6)
	assert.ok(!state.units.includes(jeep), 'it defends itself')
})

test('hidden enemies cannot be targeted', () => {
	const state = setup()
	const tank = add(state, 'tank', 0, 0, 0)
	const enemy = add(state, 'tank', 1, 90, 40)
	updateVision(state)
	order(state, 'a', [tank], 'focus', {target: enemy.id})
	assert.equal(tank.order, null)
})

test('attack stops to fight and then continues, retreat holds fire', () => {
	const state = setup()
	const tank = add(state, 'tank', 0, -40, 0)
	const truck = add(state, 'truck', 1, 0, 0)
	order(state, 'a', [tank], 'attack', {x: 40, z: 0})
	run(state, 40)
	assert.ok(!state.units.includes(truck))
	assert.ok(near(tank, 40, 0, 3))
	const other = add(state, 'truck', 1, 30, 0)
	order(state, 'a', [tank], 'retreat', {x: 0, z: 0})
	run(state, 12)
	assert.equal(other.hp, VEHICLES.truck.hp)
})

test('artillery bombards fog, clears forest and reports nothing', () => {
	const state = setup()
	const gun = add(state, 'artillery', 0, 0, 0)
	const truck = add(state, 'truck', 1, 60, 0)
	state.terrain[cellAt(60, 0)] = FOREST
	order(state, 'a', [gun], 'bombard', {x: 60, z: 0})
	run(state, 60)
	assert.equal(state.terrain[cellAt(60, 0)], FIELD)
	assert.ok(!state.units.includes(truck))
	assert.ok(!JSON.stringify(state.players[0].events).includes('lost'))
	assert.ok(!view(state, 'a').wrecks.length)
})

test('power runs out for the newest machine first', () => {
	const state = setup()
	const me = state.players[0]
	const {cost, costStep} = MACHINES.extractor
	me.materials = 2 * cost + costStep + 75
	act(state, 'a', {type: 'build', machine: 'extractor', x: 0, y: 4, turned: false})
	act(state, 'a', {type: 'build', machine: 'extractor', x: 3, y: 4, turned: false})
	act(state, 'a', {type: 'build', machine: 'extractor', x: 3, y: 5, turned: false})
	assert.equal(me.machines.length, 5, 'overlapping machines are refused')
	assert.equal(me.materials, 75)
	run(state, 16)
	const light = me.machines.find(m => m.type === 'light')
	act(state, 'a', {type: 'queue', id: light.id, vehicle: 'jeep'})
	act(state, 'a', {type: 'queue', id: light.id, vehicle: 'tank'})
	assert.equal(light.queue.length, 1, 'a light factory makes no tanks')
	run(state, 1)
	assert.deepEqual([me.usage, me.supply], [12, 10])
	assert.ok(light.powered && !me.machines.at(-1).powered)
})

test('production charges at the start and refunds the unfinished part', () => {
	const state = setup()
	const me = state.players[0]
	me.machines = me.machines.filter(m => m.type !== 'extractor')
	const light = me.machines.find(m => m.type === 'light')
	act(state, 'a', {type: 'queue', id: light.id, vehicle: 'jeep'})
	assert.equal(me.materials, 300)
	run(state, VEHICLES.jeep.time / 2)
	assert.equal(Math.round(me.materials), 300 - VEHICLES.jeep.cost)
	act(state, 'a', {type: 'cancel', vehicle: 'jeep'})
	assert.ok(Math.abs(me.materials - 300 + VEHICLES.jeep.cost / 2) < 2)
	act(state, 'a', {type: 'queue', id: light.id, vehicle: 'jeep'})
	run(state, 9)
	assert.equal(me.ready.length, 1)
	act(state, 'a', {type: 'deploy', id: me.ready[0].id, point: 'base'})
	assert.equal(state.units.length, 1)
	assert.equal(me.ready.length, 0)
})

test('trucks build a depot, vehicles deploy from it, and it can be destroyed and retaken', () => {
	const state = setup()
	const site = state.sites[1]
	act(state, 'a', {type: 'plan', site: site.id, kind: 'depot'})
	assert.deepEqual(state.players[0].plans, {}, 'it has to be discovered first')
	site.found[0] = site.found[1] = true
	act(state, 'a', {type: 'plan', site: site.id, kind: 'depot'})
	state.players[0].materials = 500
	for (let i = 0; i < 2; i++) {
		state.players[0].ready.push({id: `t${i}`, type: 'truck'})
		act(state, 'a', {type: 'deploy', id: `t${i}`, point: 'base', site: site.id})
	}
	assert.equal(state.players[0].materials, 300, 'cargo comes from storage')
	run(state, 20)
	assert.equal(site.status, 'building')
	assert.equal(state.units.length, 0, 'used trucks are gone')
	run(state, STRUCTURES.depot.time + 1)
	assert.equal(site.status, 'active')
	assert.equal(site.hp, STRUCTURES.depot.hp)
	state.players[0].ready.push({id: 'j', type: 'jeep'})
	act(state, 'a', {type: 'deploy', id: 'j', point: site.id})
	assert.ok(near(state.units[0], site.x, site.z, 14))
	state.units = []
	add(state, 'tank', 1, site.x + 12, site.z)
	run(state, 60)
	assert.equal(site.owner, null)
	state.units = []
	const truck = add(state, 'truck', 1, site.x + 20, site.z)
	order(state, 'b', [truck], 'supply', {site: site.id})
	assert.equal(truck.order, null, 'first it has to be decided what to build')
	act(state, 'b', {type: 'plan', site: site.id, kind: 'turret'})
	order(state, 'b', [truck], 'supply', {site: site.id})
	run(state, 10)
	assert.deepEqual([site.owner, site.kind, site.status], [1, 'turret', 'delivering'])
})

test('a recon plane reveals an area once', () => {
	const state = setup()
	const truck = add(state, 'truck', 1, 0, 0)
	state.players[0].ready.push({id: 'p', type: 'recon'})
	act(state, 'a', {type: 'deploy', id: 'p', x: 0, z: 0})
	run(state, 6)
	assert.ok(truck.seen[0])
	run(state, 20)
	assert.ok(truck.seen[0], 'for a good while')
	run(state, 20)
	assert.ok(!truck.seen[0])
	assert.equal(state.flights.length, 0)
})

test('destroying the HQ wins, and both must agree to a rematch', () => {
	const state = setup()
	const tanks = Array.from({length: 10}, (_, i) => add(state, 'tank', 0, 170, i * 5 - 22))
	order(state, 'a', tanks, 'attack', {x: 188, z: 0})
	run(state, 90)
	assert.equal(state.winner, 0)
	act(state, 'a', {type: 'rematch'})
	assert.equal(state.winner, 0)
	act(state, 'b', {type: 'rematch'})
	assert.deepEqual([state.winner, state.round, state.hqs[1].hp], [null, 1, HQ.hp])
})

test('leaving gives the win to the other player, practice never ends', () => {
	const state = setup()
	run(state, 1, [{id: 'a'}])
	assert.deepEqual([state.winner, state.reason], [0, 'left'])
	const practice = createState(['a'], 1)
	run(practice, 1, [{id: 'a'}])
	assert.equal(practice.winner, null)
})

test('every machine can be afforded and has a place', () => {
	for (const def of Object.values(MACHINES)) {
		assert.ok(def.cost <= 500 && def.w <= 12 && def.h <= 8)
	}
})

test('cheap vehicles do not starve an expensive one', () => {
	const state = setup()
	const me = state.players[0]
	me.materials = 0
	me.machines.push({...me.machines[0], id: 'g2', x: 0, y: 5}, {...me.machines[2], id: 'heavy', type: 'heavy', x: 6, y: 4, queue: []})
	act(state, 'a', {type: 'queue', id: 'heavy', vehicle: 'tank'})
	run(state, 1)
	for (let i = 0; i < 8; i++) {
		act(state, 'a', {type: 'queue', id: me.machines[2].id, vehicle: 'jeep'})
	}
	run(state, VEHICLES.tank.cost / MACHINES.extractor.income + VEHICLES.tank.time + 2)
	assert.ok(me.ready.some(r => r.type === 'tank'))
})

test('the first three machines are free, finished and placed by the player', () => {
	const state = newMatch(1)
	const me = state.players[0]
	assert.equal(me.machines.length, 0)
	act(state, 'a', {type: 'build', machine: 'light', x: 5, y: 4, turned: true})
	assert.deepEqual([me.materials, me.machines[0].built, me.free], [300, 1, ['generator', 'extractor']])
	act(state, 'a', {type: 'build', machine: 'light', x: 0, y: 0, turned: false})
	assert.equal(me.materials, 150, 'the second one is paid')
	act(state, 'a', {type: 'demolish', id: me.machines[0].id})
	assert.equal(me.materials, 150, 'a free machine is not worth anything')
})

test('spectators see both sides', () => {
	const state = newMatch(3)
	placeFree(state, 'a')
	placeFree(state, 'b')
	state.players[1].ready.push({id: 'r', type: 'tank'})
	run(state, 2)
	const seen = view(state, 'someone')
	assert.equal(seen.units.length, state.units.length)
	assert.deepEqual(seen.factories.map(f => f.machines.length), [3, 3])
	assert.equal(seen.factories[1].ready[0].type, 'tank')
	assert.deepEqual(seen.hqs.map(h => h.hp), [HQ.hp, HQ.hp])
	// Both players' land, but nothing that neither has explored
	const land = view(state, 'someone')
	assert.ok(rowOf(land, 70)[15] && rowOf(land, 70)[225] && !rowOf(land, 5)[120])
	assert.ok(!('factories' in view(state, 'a')))
})

test('a late spectator gets all discovered land at once', () => {
	const state = newMatch(1)
	order(state, 'a', state.units.filter(u => u.owner === 0), 'retreat', {x: 0, z: 0})
	run(state, 40)
	const [a, b] = state.players
	const land = view(state, 'late')
	const seen = Object.keys(land.terrain).flatMap(r => rowOf(land, r))
	assert.equal(seen.length, CELLS)
	for (let i = 0; i < CELLS; i++) {
		assert.equal(!!seen[i], !!(a.known[i] || b.known[i]))
	}
})

test('uncovered land keeps its shape: its surroundings are known in advance, and nothing beyond them', () => {
	const state = newMatch(3)
	const jeeps = state.units.filter(u => u.owner === 0)
	order(state, 'a', jeeps, 'retreat', {x: -100, z: 0})
	const {known} = state.players[0]
	// Put together from every view, like a player's browser does
	const land = []
	const roads = new Map()
	for (let step = 0; step < 100; step++) {
		run(state, 0.1)
		const seen = view(state, 'a')
		Object.keys(seen.terrain).forEach(r => land[r] = rowOf(seen, r, true))
		seen.roads.forEach(p => roads.set(p.join(), p))
		for (let r = 0; r < 140; r += 3) {
			for (let c = 0; c < 240; c++) {
				let near = false
				for (let y = Math.max(0, r - MARGIN); y <= Math.min(139, r + MARGIN); y++) {
					for (let x = Math.max(0, c - MARGIN); x <= Math.min(239, c + MARGIN); x++) {
						near ||= !!known[y * 240 + x]
					}
				}
				assert.equal(land[r][c], near ? state.terrain[r * 240 + c] + 1 : 0)
			}
		}
	}
	const reached = p => land[Math.floor((p.at(-1) + 140) / 2)][Math.floor((p.at(-2) + 240) / 2)]
	assert.deepEqual([...roads.keys()].sort(), [...new Set(state.roads.filter(reached).map(p => p.join()))].sort())
	assert.ok(roads.size > 10 && roads.size < state.roads.length / 2)
})

test('uneven timers never leave rows of land out', () => {
	for (const ms of [100, 109.4, 110, 1000]) {
		const state = newMatch(1)
		// Even if every whole map got lost
		for (let i = 0; i < 10; i++) {
			view(state, 'late')
		}
		const rows = new Set()
		for (let i = 0; i < 10; i++) {
			tick(state, ms / 1000, PLAYERS)
			Object.keys(view(state, 'late').terrain).forEach(r => rows.add(r))
		}
		assert.equal(rows.size, 140, `${ms} ms`)
	}
})

test('each further extractor costs more, and demolishing pays back its whole price', () => {
	const state = setup()
	const me = state.players[0]
	const {cost, costStep} = MACHINES.extractor
	const start = 2 * cost + costStep + 75
	me.materials = start
	act(state, 'a', {type: 'build', machine: 'extractor', x: 0, y: 4, turned: false})
	assert.equal(me.materials, start - cost, 'the free one does not count')
	act(state, 'a', {type: 'build', machine: 'extractor', x: 3, y: 4, turned: false})
	assert.equal(me.materials, 75)
	act(state, 'a', {type: 'build', machine: 'extractor', x: 6, y: 4, turned: false})
	assert.equal(me.machines.length, 5, 'the third one is too expensive now')
	act(state, 'a', {type: 'demolish', id: me.machines.at(-1).id})
	assert.equal(me.materials, start - cost)
})

test('every finished forward position earns the same without power, only the centre earns more', () => {
	const state = setup()
	const [me, foe] = state.players
	me.machines = []
	const site = state.sites[1]
	Object.assign(site, {owner: 0, kind: 'turret', status: 'building', hp: 200})
	run(state, 10)
	assert.equal(me.materials, 300, 'not while it is being built')
	site.status = 'active'
	run(state, 10)
	assert.ok(Math.abs(me.materials - 300 - 10) < 0.01)
	assert.equal(foe.materials, 300)
	const centre = state.sites.find(s => s.centre)
	assert.deepEqual([centre.x, centre.z, state.sites.filter(s => s.centre).length], [0, 0, 1])
	for (const [place, kind, income] of [[site, 'turret', 1], [site, 'depot', 1], [site, 'radio', 1], [centre, 'radio', 1 + RULES.centreBonus], [centre, 'turret', 1 + RULES.centreBonus]]) {
		site.owner = centre.owner = null
		Object.assign(place, {owner: 0, kind, status: 'active'})
		assert.equal(view(state, 'a').me.income, income)
	}
	// Never past the storage limit, but a refund that went over it isn't lost
	me.materials = 499.99
	run(state, 1)
	assert.equal(me.materials, 500)
	me.materials = 600
	run(state, 1)
	assert.equal(me.materials, 600)
})

test('shots and explosions are only heard by those who see them', () => {
	const state = setup()
	const heard = player => state.players[player].events.filter(e => e.type === 'shot')
	// The artillery outranges the tank's sight, the jeep spots for it
	const gun = add(state, 'artillery', 0, -60, 0)
	add(state, 'jeep', 0, -25, 0).silent = true
	const tank = add(state, 'tank', 1, 0, 0)
	tank.silent = true
	order(state, 'a', [gun], 'focus', {target: tank.id})
	updateVision(state)
	order(state, 'a', [gun], 'focus', {target: tank.id})
	for (let i = 0; i < 100 && !heard(0).length; i++) {
		tick(state, 0.1, PLAYERS)
	}
	assert.equal(heard(0)[0].by, 'artillery')
	assert.equal(heard(1).length, 0, 'the target never learns about the shot')

	// Bombarding the fog: only the owner notices
	const blind = setup()
	const lone = add(blind, 'artillery', 0, -60, 0)
	order(blind, 'a', [lone], 'bombard', {x: 0, z: 0})
	const booms = player => blind.players[player].events.filter(e => e.type === 'boom')
	for (let i = 0; i < 200 && !booms(0).length; i++) {
		tick(blind, 0.1, PLAYERS)
	}
	assert.equal(booms(0).length, 1)
	assert.equal(booms(1).length, 0)
})

test('a landing shell is heard by everyone who sees the spot', () => {
	const state = setup()
	const gun = add(state, 'artillery', 0, -60, 0)
	add(state, 'truck', 1, 5, 8)
	order(state, 'a', [gun], 'bombard', {x: 0, z: 0})
	const booms = player => state.players[player].events.filter(e => e.type === 'boom')
	for (let i = 0; i < 200 && !booms(1).length; i++) {
		tick(state, 0.1, PLAYERS)
	}
	assert.equal(booms(1).length, 1, 'without seeing the artillery')
	assert.equal(state.players[1].events.filter(e => e.type === 'shot').length, 0)
	assert.equal(booms(0).length, 1, 'the owner has nobody there')
})

test('a hit from out of sight does not tell what fired', () => {
	const state = setup()
	// A tank sees further than a truck
	const tank = add(state, 'tank', 0, 0, 0)
	const truck = add(state, 'truck', 1, 17, 0)
	updateVision(state)
	assert.deepEqual([truck.seen[0], tank.seen[1]], [true, false])
	const shots = player => state.players[player].events.filter(e => e.type === 'shot')
	for (let i = 0; i < 60 && !shots(1).length; i++) {
		tick(state, 0.1, PLAYERS)
	}
	assert.deepEqual([shots(1)[0].from, shots(1)[0].by], [null, null])
	assert.equal(shots(0)[0].by, 'tank')
})

// A lone player who does nothing, against the computer
function alone(level, seconds, check) {
	const state = createState(['a'], 2)
	act(state, 'a', {type: 'start', level})
	for (let i = 0; i < seconds * 10 && state.winner === null; i++) {
		tick(state, 0.1, [PLAYERS[0]])
		check?.(state)
	}
	return state
}

test('a lone player picks the opponent before the match starts', () => {
	const state = createState(['a'], 1)
	run(state, 2, [PLAYERS[0]])
	assert.deepEqual([state.time, view(state, 'a').choosing], [0, true])
	placeFree(state, 'a')
	assert.equal(state.players[0].machines.length, 0)
	for (const level of ['toString', undefined, 5]) {
		act(state, 'a', {type: 'start', level})
		assert.ok(state.choosing)
	}
	act(state, 'a', {type: 'start', level: 'medium'})
	act(state, 'a', {type: 'start', level: 'easy'})
	run(state, 2, [PLAYERS[0]])
	assert.deepEqual([view(state, 'a').choosing, view(state, 'a').ai], [false, 'medium'], 'and cannot change it later')
	assert.ok(state.time > 1)
	state.winner = 0
	act(state, 'a', {type: 'rematch'})
	assert.deepEqual([state.round, state.choosing, state.ai], [1, true, null])
})

test('free materials in testing mode, only for whom they are switched on', () => {
	const state = createState(['a'], 1)
	act(state, 'a', {type: 'start', level: 'medium', settings: {testing: true}})
	act(state, 'a', {type: 'test', do: 'mod', player: 0, mod: 'materials', on: true})
	assert.deepEqual(state.players.map(p => p.mods.materials), [true, false])
	const me = state.players[0]
	placeFree(state, 'a')
	me.materials = 0
	act(state, 'a', {type: 'build', machine: 'heavy', x: 0, y: 3, turned: false})
	act(state, 'a', {type: 'build', machine: 'generator', x: 9, y: 0, turned: false})
	const [heavy, generator] = me.machines.slice(3)
	assert.ok(heavy.built < 1 && generator.built < 1, 'building still takes time')
	me.machines = me.machines.filter(m => m.type !== 'extractor')
	run(state, 26, [PLAYERS[0]])
	act(state, 'a', {type: 'queue', id: heavy.id, vehicle: 'tank'})
	act(state, 'a', {type: 'queue', id: me.machines[1].id, vehicle: 'truck'})
	run(state, 26, [PLAYERS[0]])
	assert.deepEqual(me.ready.map(r => r.type).sort(), ['tank', 'truck'])
	act(state, 'a', {type: 'deploy', id: me.ready.find(r => r.type === 'truck').id, point: 'base'})
	act(state, 'a', {type: 'queue', id: heavy.id, vehicle: 'tank'})
	run(state, 1, [PLAYERS[0]])
	act(state, 'a', {type: 'cancel', vehicle: 'tank'})
	act(state, 'a', {type: 'demolish', id: heavy.id})
	assert.ok(state.units.some(u => u.owner === 0 && u.type === 'truck'))
	assert.equal(me.materials, 0, 'and nothing is paid back')
	assert.ok(view(state, 'a').me.mods.materials && state.players[1].machines.some(m => m.cost))
})

test('the host sets up a match of two, with the same settings for both', () => {
	const state = createState(['a', 'b'], 1, 'b')
	const setup = {income: 2, speed: 3, materials: 1000, army: 7, tank: 2, truck: 99, nonsense: 1}
	run(state, 2)
	assert.deepEqual([state.time, view(state, 'a').chooser, view(state, 'a').choosing], [0, 1, true])
	act(state, 'a', {type: 'start', level: null, settings: setup})
	assert.ok(state.choosing, 'only the host may')
	act(state, 'b', {type: 'start', level: 'hard', settings: setup})
	assert.deepEqual([state.choosing, state.ai], [false, null], 'never a computer opponent')
	assert.deepEqual(state.settings, {income: 2, speed: 3, materials: 1000, army: SETTINGS.army.start, jeep: 2, truck: 3, tank: 2, artillery: 0, testing: false})
	assert.ok(state.players.every(me => me.materials === 1000 && me.income === 2))
	act(state, 'a', {type: 'test', do: 'give', player: 0, amount: 500})
	assert.equal(state.players[0].materials, 1000, 'no testing without testing mode')
	// A host who only watches leaves it to the first player
	assert.equal(view(createState(['a', 'b'], 1, 'c'), 'c').chooser, 0)
	state.winner = 0
	act(state, 'a', {type: 'rematch'})
	act(state, 'b', {type: 'rematch'})
	assert.deepEqual([state.choosing, view(state, 'a').chooser], [true, 1], 'a rematch asks again')
})

test('both sides start with the chosen vehicles', () => {
	const types = (state, owner) => state.units.filter(u => u.owner === owner).map(u => u.type).sort()
	const normal = newMatch(1)
	for (const owner of [0, 1]) {
		assert.deepEqual(types(normal, owner), ['jeep', 'jeep', 'truck', 'truck', 'truck'])
	}
	assert.ok(normal.units.every(u => u.cargo === (u.type === 'truck' ? VEHICLES.truck.cargo : 0)))
	assert.deepEqual(newMatch(1, {jeep: 0, truck: 0}).units, [])
	// Even the most find room next to each other, on every map
	for (let seed = 0; seed < 6; seed++) {
		const {units, blocked} = newMatch(seed, {jeep: 6, truck: 6, tank: 6, artillery: 6})
		assert.equal(units.length, 48)
		for (const u of units) {
			assert.ok(!blocked[cellAt(u.x, u.z)])
			assert.ok(units.every(o => o === u || Math.hypot(o.x - u.x, o.z - u.z) >= VEHICLES[o.type].radius + VEHICLES[u.type].radius), `seed ${seed}, ${u.type}`)
		}
	}
	const waiting = createState(['a', 'b'], 1)
	assert.equal(waiting.units.length, 0, 'nobody is there before the settings are chosen')
})

test('income and speed settings', () => {
	const earned = {}
	for (const income of [1, 3]) {
		const state = newMatch(1, {income, speed: income})
		const me = state.players[0]
		placeFree(state, 'a')
		me.materials = 0
		run(state, 10)
		earned[income] = me.materials
		me.materials = 200
		act(state, 'a', {type: 'queue', id: me.machines[2].id, vehicle: 'jeep'})
		run(state, VEHICLES.jeep.time / 3 + 0.3)
		assert.equal(me.ready.length, income === 3 ? 1 : 0)
	}
	assert.ok(Math.abs(earned[3] - 3 * earned[1]) < 0.01)
})

// Everyone changes their own side
function testMatch() {
	const state = newMatch(1, {testing: true})
	state.units = []
	freeCentre(state)
	state.terrain.fill(FIELD)
	state.blocked.fill(0)
	const test = action => act(state, action.player === 0 ? 'a' : 'b', {type: 'test', ...action})
	return {state, test, mod: (player, mod, on = true) => test({do: 'mod', player, mod, on})}
}

test('testing mode: vehicles, positions and gifts', () => {
	const {state, test} = testMatch()
	for (let i = 0; i < 3; i++) {
		test({do: 'spawn', player: 0, vehicle: 'tank', x: 10, z: 10})
	}
	assert.equal(new Set(state.units.map(u => cellAt(u.x, u.z))).size, 3, 'not into each other')
	assert.ok(state.units.every(u => u.owner === 0 && near(u, 10, 10, 6)))
	test({do: 'spawn', player: 0, vehicle: 'truck', x: 10, z: 10})
	assert.equal(state.units[3].cargo, VEHICLES.truck.cargo)
	test({do: 'spawn', player: 1, vehicle: 'recon', x: 0, z: 0})
	assert.deepEqual([state.flights[0].type, state.flights[0].owner], ['recon', 1])
	const site = state.sites.find(s => s.centre)
	test({do: 'site', player: 1, site: site.id, kind: 'turret'})
	assert.deepEqual([site.owner, site.kind, site.status, site.hp], [1, 'turret', 'active', STRUCTURES.turret.hp])
	test({do: 'site', site: site.id, kind: null})
	assert.deepEqual([site.owner, site.kind], [null, null])
	state.units[0].hp = 1
	test({do: 'heal', player: 0})
	assert.equal(state.units[0].hp, VEHICLES.tank.hp)
	test({do: 'remove', id: state.units[0].id})
	assert.equal(state.units.length, 3)
	const before = state.players[1].materials
	test({do: 'give', player: 1, amount: 250})
	assert.equal(state.players[1].materials, before + 250)
	test({do: 'give', player: 1, amount: -99999})
	assert.equal(state.players[1].materials, 0)
	const copy = JSON.stringify(state)
	for (const wrong of [{do: 'toString'}, {do: 'spawn', player: 5, vehicle: 'tank', x: 0, z: 0}, {do: 'spawn', player: 0, vehicle: 'toString', x: 0, z: 0}, {do: 'spawn', player: 0, vehicle: 'tank', x: null, z: 0},
		{do: 'give', player: 0, amount: 0.5}, {do: 'give', player: 0, amount: '5'}, {do: 'give', player: 0}, {do: 'mod', player: 0, mod: 'constructor', on: true}, {do: 'rate', player: 0, rate: 'income', value: 99}, {do: 'site', player: 0, site: 'x', kind: 'turret'}, {do: 'pace', value: -1}]) {
		test(wrong)
	}
	assert.equal(JSON.stringify(state), copy)
	run(state, 1)
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('testing mode: switches for each player', () => {
	const {state, test, mod} = testMatch()
	const [me, other] = state.players
	placeFree(state, 'a')
	placeFree(state, 'b')
	// No fog, for one side only
	const hidden = add(state, 'jeep', 1, 0, 0)
	for (const x of [-3, -1, 1, 3]) {
		for (const z of [-3, -1, 1, 3]) {
			state.terrain[cellAt(x, z)] = FOREST
		}
	}
	const sees = id => view(state, id).units.some(u => u.id === hidden.id)
	run(state, 0.3)
	assert.ok(!sees('a'))
	const places = view(state, 'a').sites.length
	mod(0, 'sight')
	// Only rows that changed are sent, so they are put together like in the browser
	const terrain = {}
	const lands = () => [...Array(140).keys()].flatMap((_, r) => rowOf({terrain: Object.assign(terrain, r ? {} : view(state, 'a').terrain)}, r))
	const explored = me.known.filter(Boolean).length
	assert.ok(sees('a') && lands().every(Boolean) && view(state, 'a').sites.length === state.sites.length)
	run(state, 1)
	assert.equal(me.known.filter(Boolean).length, explored, 'it explores nothing')
	mod(0, 'sight', false)
	assert.ok(!sees('a') && !lands().every(Boolean))
	assert.equal(view(state, 'a').sites.length, places, 'the dense fog is back')
	// Clearing the dense fog leaves the light one
	const site = Object.assign(state.sites.find(s => !s.found[0]), {owner: 1, kind: 'turret', status: 'active', hp: 400})
	test({do: 'explore', player: 0})
	assert.ok(!sees('a') && lands().every(Boolean) && !other.known.every(Boolean))
	assert.deepEqual(view(state, 'a').testing.players.map(p => p.explored), [true, false])
	const seen = view(state, 'a').sites.find(s => s.id === site.id)
	assert.deepEqual([view(state, 'a').sites.length, seen.kind, seen.seen], [state.sites.length, 'turret', false])
	Object.assign(site, {owner: null, kind: null, status: 'empty', hp: 0})
	// Building at once, without limits
	mod(0, 'instant')
	mod(0, 'materials')
	mod(0, 'limits')
	me.machines = me.machines.filter(m => ['light', 'generator'].includes(m.type))
	const light = me.machines.find(m => m.type === 'light')
	for (let i = 0; i < 8; i++) {
		act(state, 'a', {type: 'queue', id: light.id, vehicle: 'jeep'})
	}
	act(state, 'a', {type: 'build', machine: 'heavy', x: 0, y: 4, turned: false})
	run(state, 1)
	assert.equal(me.ready.length, 8, 'more than the stock allows')
	assert.equal(me.machines.at(-1).built, 1)
	assert.ok(armyLimit(me) > 100 && armyLimit(other) === SETTINGS.army.start)
	// Invincible
	mod(1, 'immortal')
	const tank = add(state, 'tank', 0, 0, 10)
	run(state, 10)
	assert.equal(hidden.hp, VEHICLES.jeep.hp)
	mod(1, 'immortal', false)
	run(state, 10)
	assert.ok(!state.units.includes(hidden) && state.units.includes(tank))
	test({do: 'rate', player: 1, rate: 'income', value: 5})
	assert.deepEqual([me.income, other.income], [1, 5])
	assert.deepEqual(view(state, 'a').testing.players[1].income, 5)
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('testing mode: nobody changes the rules of another person', () => {
	const {state} = testMatch()
	const copy = JSON.stringify(state.players)
	for (const action of [{do: 'mod', mod: 'immortal', on: true}, {do: 'rate', rate: 'income', value: 5}, {do: 'give', amount: 100}, {do: 'heal'}, {do: 'explore'}]) {
		act(state, 'a', {type: 'test', player: 1, ...action})
	}
	assert.equal(JSON.stringify(state.players), copy)
	act(state, 'a', {type: 'test', do: 'spawn', player: 1, vehicle: 'tank', x: 0, z: 0})
	assert.equal(state.units[0].owner, 1, 'but both may place vehicles for both')
	act(state, 'a', {type: 'test', do: 'remove', id: state.units[0].id})
	assert.equal(state.units.length, 0)
	const alone = createState(['a'], 1)
	act(alone, 'a', {type: 'start', level: 'easy', settings: {testing: true}})
	act(alone, 'a', {type: 'test', do: 'mod', player: 1, mod: 'immortal', on: true})
	assert.ok(alone.players[1].mods.immortal, 'a computer has no say')
})

test('the match is recorded for the graphs', () => {
	const state = newMatch(1)
	const numbers = (row, player, name) => row[1 + player][Object.keys(GRAPHS).indexOf(name)]
	placeFree(state, 'a')
	state.players[0].stats.built = {tank: 2}
	run(state, 30)
	assert.equal(view(state, 'a').history, null, 'a secret until the end')
	const {rows} = state.history
	assert.ok(rows.length >= 6 && rows.length <= 8)
	assert.ok(numbers(rows.at(-1), 0, 'income') > 0 && numbers(rows.at(-1), 1, 'income') === 0)
	assert.equal(numbers(rows.at(-1), 0, 'production'), 2 * VEHICLES.tank.cost)
	assert.equal(numbers(rows.at(-1), 1, 'army'), 2 * VEHICLES.jeep.cost + 3 * VEHICLES.truck.cost)
	// Long matches don't get more and more points
	for (let i = 0; i < 1500; i++) {
		state.time += 5
		record(state)
	}
	assert.ok(state.history.rows.length <= 121 && state.history.rows.length > 50)
	state.hqs[1].hp = 0
	state.winner = 0
	record(state)
	assert.equal(numbers(state.history.rows.at(-1), 1, 'hq'), 0)
	assert.ok(view(state, 'a').history.length > 50)
	assert.equal(view(state, 'a').history, null, 'not again right away')
	assert.ok(view(state, 'c').history, 'spectators get it too')
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('testing mode: time and the computer opponent', () => {
	const {state, test} = testMatch()
	const passed = pace => {
		test({do: 'pace', value: pace})
		const {time} = state
		run(state, 5)
		return Math.round(state.time - time)
	}
	assert.deepEqual([0, 1, 4].map(passed), [0, 5, 20])
	const alone = createState(['a'], 1)
	act(alone, 'a', {type: 'start', level: 'hard', settings: {testing: true}})
	act(alone, 'a', {type: 'test', do: 'computer', on: false})
	run(alone, 20, [PLAYERS[0]])
	assert.equal(alone.players[1].machines.length, 0)
	act(alone, 'a', {type: 'test', do: 'computer', on: true})
	run(alone, 5, [PLAYERS[0]])
	assert.ok(alone.players[1].machines.length)
})

test('practice leaves the enemy base empty', () => {
	const state = alone(null, 60)
	assert.deepEqual([state.ai, state.players[1].machines.length, state.winner], [null, 0, null])
})

for (const level of Object.keys(AI)) {
	test(`the ${level} computer builds, attacks and wins against an idle player`, () => {
		let firstHit = null
		const state = alone(level, 1200, s => {
			assert.ok(s.players[1].materials >= 0)
			firstHit ??= s.hqs[0].hp < HQ.hp ? s.time : null
		})
		assert.equal(state.winner, 1)
		assert.ok(firstHit > AI[level].firstAttack)
		assert.ok(state.players[1].machines.length > 4)
		assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
	})
}

test('the computer supplies and holds forward positions', () => {
	const state = alone('medium', 400)
	assert.ok(state.sites.some(s => s.owner === 1 && s.status === 'active'))
})

test('the computer does not react to what it cannot see', () => {
	const state = setup()
	const ai = createAI('hard')
	const tank = add(state, 'tank', 1, 100, 0)
	const hidden = add(state, 'tank', 0, 60, 0)
	const orders = []
	const listen = () => {
		orders.length = 0
		ai.next = 0
		updateVision(state)
		think(state, 1, ai, action => orders.push(action))
		return orders.some(o => o.order === 'attack' && o.ids.includes(tank.id))
	}
	Object.assign(state.sites[7], {x: 100, z: 10, owner: 1, kind: 'depot', status: 'active', hp: 350})
	assert.ok(!listen())
	hidden.x = 85
	assert.ok(listen())
	state.terrain.fill(FOREST)
	assert.ok(!listen())
})

// A computer player with a finished aircraft factory, thinking once
function computer(level = 'hard') {
	const state = setup()
	const ai = createAI(level)
	const sent = []
	const decide = () => {
		ai.next = 0
		sent.length = 0
		think(state, 0, ai, action => {
			sent.push(action)
			act(state, 'a', action)
		})
		return sent
	}
	return {state, ai, me: state.players[0], decide}
}

test('the computer sends recon planes, but not across positions it knows', () => {
	const {state, ai, me, decide} = computer()
	Object.assign(state.sites[0], {x: -80, z: 0, owner: 1, kind: 'turret', status: 'active', hp: 400, seen: [true, false]})
	me.ready.push({id: 'r', type: 'recon'})
	decide()
	assert.equal(me.ready.length, 0)
	const {tx} = state.flights[0]
	assert.ok(tx < -80 - STRUCTURES.turret.weapon.range && tx > -80 - VEHICLES.recon.flight.vision, 'sees it from a safe distance')
	me.ready.push({id: 'r2', type: 'recon'})
	decide()
	assert.equal(me.ready.length, 1, 'waits between flights')
	assert.deepEqual(JSON.parse(JSON.stringify(ai)), ai)
})

test('the computer\'s artillery shells known buildings from afar', () => {
	const {state, ai, decide} = computer()
	Object.assign(state.sites[0], {x: 0, z: 0, owner: 1, kind: 'turret', status: 'active', hp: 400})
	ai.enemySites = [state.sites[0].id]
	const gun = add(state, 'artillery', 0, -60, 0)
	const tank = add(state, 'tank', 0, -60, 10)
	ai.squad = [gun.id, tank.id]
	decide()
	assert.deepEqual([gun.order.type, tank.order.type], ['bombard', 'attack'])
	assert.ok(!decide().some(a => a.order === 'bombard'), 'without starting over each time')
})

test('the computer gives its factories a rally point, builds motor pools and swaps jeeps for tanks in a full army', () => {
	const {state, me, decide} = computer()
	act(state, 'a', {type: 'build', machine: 'generator', x: 0, y: 3, turned: false})
	me.materials = 400
	act(state, 'a', {type: 'build', machine: 'heavy', x: 3, y: 3, turned: false})
	run(state, MACHINES.heavy.time + 1)
	const jeep = add(state, 'jeep', 0, -150, 30)
	for (let i = 1; i < AI.hard.army; i++) {
		add(state, 'tank', 0, -150 + i % 6 * 5, Math.floor(i / 6) * 5)
	}
	me.materials = 500
	decide()
	assert.ok(me.machines.filter(m => MACHINES[m.type].makes).every(m => m.rally))
	assert.ok(me.machines.some(m => m.type === 'pool') && jeep.fuse === null, 'first it makes more room')
	for (let i = 1; i < AI.hard.pools; i++) {
		act(state, 'a', {type: 'build', machine: 'pool', x: 6 + i * 2, y: 3, turned: false})
		me.materials = 500
	}
	decide()
	assert.ok(jeep.fuse !== null)
	assert.ok(state.units.every(u => u === jeep || u.fuse === null))
})

test('nothing about the computer\'s plans is sent to the player', () => {
	const state = alone('hard', 100)
	const text = JSON.stringify(view(state, 'a'))
	assert.ok(!text.includes('squad') && !text.includes('enemySites'))
	for (const machine of state.players[1].machines) {
		assert.ok(!text.includes(machine.id))
	}
})

// Bombs the middle of what stands there. Returns the health that was lost
function bombing(state, things) {
	const before = things.map(t => t.hp)
	state.players[0].ready.push({id: 'b', type: 'bomber'})
	const x = things.reduce((sum, t) => sum + t.x, 0) / things.length
	const z = things.reduce((sum, t) => sum + t.z, 0) / things.length
	act(state, 'a', {type: 'deploy', id: 'b', x, z})
	run(state, 25)
	assert.equal(state.flights.length, 0)
	return things.reduce((sum, t, i) => sum + before[i] - Math.max(0, t.hp), 0)
}

test('bombers hurt groups of tanks, but not buildings', () => {
	const state = setup()
	const tanks = Array.from({length: 9}, (_, i) => add(state, 'tank', 1, -40 + i % 3 * 5, Math.floor(i / 3) * 5))
	const group = bombing(state, tanks)
	assert.ok(group > 900, `${group}`)
	const site = Object.assign(state.sites[5], {x: 0, z: 0, owner: 1, kind: 'turret', status: 'active', hp: 400})
	assert.ok(bombing(state, [site]) < 100)
})

test('bombers fly a smooth loop through their target and back home', () => {
	for (const [x, z] of [[190, 100], [0, -60], [-170, 30], [-198, 0]]) {
		const state = setup()
		const hq = state.hqs[0]
		state.players[0].ready.push({id: 'b', type: 'bomber'})
		act(state, 'a', {type: 'deploy', id: 'b', x, z})
		const path = []
		while (state.flights.length || !path.length) {
			run(state, 0.1)
			path.push(...state.flights.map(f => ({...f})))
			assert.ok(path.length < 400)
		}
		assert.ok(path.some(f => near(f, x, z, 5)) && path.filter(f => f.dropped === 5).every(f => near(f, x, z, 8)), 'bombs fall above the target')
		assert.ok(near(path[0], hq.x, hq.z, 8))
		assert.ok(near(path.at(-1), hq.x, hq.z, 8))
		for (let i = 1; i < path.length; i++) {
			assert.ok(Math.abs(angleTo(path[i - 1].rot, path[i].rot)) < 0.2, 'no sudden turns')
			const moved = Math.atan2(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)
			assert.ok(Math.abs(angleTo(moved, path[i].rot)) < 0.2, 'it flies where it points')
		}
	}
})

test('turrets shoot down planes that cross their range', () => {
	for (const type of ['bomber', 'recon']) {
		// Straight above, near the edge, unfinished, and out of range
		for (const [z, status, hit] of [[0, 'active', true], [18, 'active', true], [0, 'building', false], [60, 'active', false]]) {
			const state = setup()
			const turret = Object.assign(state.sites[1], {x: 0, z, owner: 1, kind: 'turret', status, hp: 400, reload: 1})
			const tank = add(state, 'tank', 1, 0, 0)
			state.players[0].ready.push({id: 'p', type})
			act(state, 'a', {type: 'deploy', id: 'p', x: 0, z: 0})
			// Unfinished ones would be done on the way
			const steps = 120
			let lowest = 16
			for (let i = 0; i < steps; i++) {
				turret.progress = 0
				run(state, 0.1)
				lowest = Math.min(lowest, ...view(state, 'a').flights.map(f => f.y))
			}
			assert.equal(state.players[0].stats.lost[type] ?? 0, hit ? 1 : 0, `${type} ${z} ${status}`)
			assert.equal(state.wrecks.some(w => w.type === type), hit)
			assert.equal(lowest < 8, hit)
			assert.equal(state.players[1].stats.destroyed, hit ? 1 : 0)
			if (hit) {
				assert.equal(state.flights.length, 0)
				// Near the edge of the range the first bombs may already be on their way
				assert.ok(type === 'recon' || z || tank.hp > 0)
			}
		}
	}
})

test('bombers come from the half of the map their target is in, along the path shown before', () => {
	for (const owner of [0, 1]) {
		for (const [x, z] of [[0, 60], [0, -60], [100, 100], [-100, -20], [0, 0], [170 * (owner ? 1 : -1), 30]]) {
			const state = setup()
			const hq = state.hqs[owner]
			const route = flightPath('bomber', owner, hq, {x, z})
			state.players[owner].ready.push({id: 'b', type: 'bomber'})
			act(state, 'ab'[owner], {type: 'deploy', id: 'b', x, z})
			const f = state.flights[0]
			const half = z || (owner ? -1 : 1)
			let widest = 0
			while (f.flown < f.run) {
				run(state, 0.1)
				// How far it is from the straight line to the target, towards the edge of that half
				widest += (f.z - (hq.z + (z - hq.z) * (f.x - hq.x) / (x - hq.x))) * Math.sign(half)
				assert.ok(route.some(p => near(f, p.x, p.z, 12)), 'flies where the line was')
			}
			assert.ok(widest > 0, `${owner} ${x} ${z}`)
		}
	}
})

test('the HQ shoots down planes as well', () => {
	const state = setup()
	state.players[0].ready.push({id: 'b', type: 'bomber'})
	act(state, 'a', {type: 'deploy', id: 'b', x: state.hqs[1].x, z: 0})
	run(state, 25)
	assert.deepEqual([state.players[0].stats.lost, state.hqs[1].hp], [{bomber: 1}, HQ.hp])
})

test('orders given in a row are followed one after another', () => {
	const state = setup()
	const tank = add(state, 'tank', 0, -100, 0)
	const later = (order, extra) => act(state, 'a', {type: 'order', ids: [tank.id], order, queue: true, ...extra})
	later('move', {x: -90, z: 0})
	later('attack', {x: -90, z: 10})
	later('defend', {x: -80, z: 10})
	later('move', {x: -80, z: 0})
	run(state, 0.2)
	assert.deepEqual([tank.order.type, tank.queue.map(o => o.type)], ['move', ['attack', 'defend', 'move']], 'the first one starts at once')
	assert.equal(view(state, 'a').units.find(u => u.id === tank.id).queue.length, 3)
	const places = []
	for (let i = 0; i < 400; i++) {
		run(state, 0.1)
		places.push({x: tank.x, z: tank.z})
	}
	const when = (x, z) => places.findIndex(p => near(p, x, z, 3.5))
	const order = [when(-90, 0), when(-90, 10), when(-80, 10), when(-80, 0)]
	assert.ok(order[0] >= 0 && order.every((n, i) => !i || n > order[i - 1]), order.join())
	assert.deepEqual([tank.order, tank.queue], [null, []])
	later('move', {x: 0, z: 0})
	later('move', {x: 50, z: 0})
	act(state, 'a', {type: 'order', ids: [tank.id], order: 'move', x: -100, z: 0})
	assert.deepEqual(tank.queue, [], 'a normal order replaces them all')
	for (let i = 0; i < 30; i++) {
		later('move', {x: i, z: 0})
	}
	assert.equal(tank.queue.length, RULES.orderQueue)
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('artillery with more orders moves on after a few shots, and one truck after another delivers', () => {
	const state = setup()
	const gun = add(state, 'artillery', 0, -60, 0)
	const both = {type: 'order', ids: [gun.id], queue: true}
	act(state, 'a', {...both, order: 'bombard', x: 0, z: 0})
	run(state, RULES.bombardShots * VEHICLES.artillery.weapon.reload + 10)
	assert.equal(gun.order.type, 'bombard', 'keeps firing while nothing else waits')
	act(state, 'a', {...both, order: 'move', x: -60, z: 10})
	run(state, 1)
	assert.equal(gun.order.type, 'move')
	const site = Object.assign(state.sites[0], {x: -100, z: 20, found: [true, true]})
	act(state, 'a', {type: 'plan', site: site.id, kind: 'radio'})
	const truck = add(state, 'truck', 0, -120, 0)
	act(state, 'a', {type: 'order', ids: [truck.id], order: 'move', x: -110, z: 0})
	act(state, 'a', {type: 'order', ids: [truck.id], order: 'supply', site: site.id, queue: true})
	run(state, 10)
	assert.deepEqual([site.owner, site.kind], [0, 'radio'])
})

test('motor pools make room for more vehicles, and cannot be sold while they are needed', () => {
	const state = setup()
	const me = state.players[0]
	me.mods.materials = true
	const spots = [[0, 3], [2, 3], [4, 3], [6, 3], [8, 3]]
	spots.forEach(([x, y]) => act(state, 'a', {type: 'build', machine: 'pool', x, y, turned: false}))
	const pools = me.machines.filter(m => m.type === 'pool')
	assert.equal(pools.length, MACHINES.pool.most)
	assert.equal(armyLimit(me), SETTINGS.army.start, 'not before they are finished')
	run(state, MACHINES.pool.time + 1)
	assert.equal(view(state, 'a').me.armyLimit, SETTINGS.army.start + 4 * MACHINES.pool.army)
	assert.equal(stockLimit(me, 'jeep'), VEHICLES.jeep.stock + 4 * MACHINES.pool.stock)
	while (state.units.length < armyLimit(me) - 1) {
		add(state, 'jeep', 0, -100, 60)
	}
	for (const id of ['x', 'y']) {
		me.ready.push({id, type: 'jeep'})
		act(state, 'a', {type: 'deploy', id, point: 'base'})
	}
	assert.deepEqual([state.units.length, me.ready.length], [armyLimit(me), 1])
	act(state, 'a', {type: 'demolish', id: pools[0].id})
	assert.ok(me.machines.includes(pools[0]))
	state.units.length -= MACHINES.pool.army
	act(state, 'a', {type: 'demolish', id: pools[0].id})
	assert.ok(!me.machines.includes(pools[0]))
})

test('a bomber shows its target only for a moment', () => {
	const state = setup()
	const tank = add(state, 'tank', 1, 0, 14)
	state.terrain.fill(FOREST)
	state.players[0].ready.push({id: 'b', type: 'bomber'})
	act(state, 'a', {type: 'deploy', id: 'b', x: 0, z: 0})
	let seen = 0
	let landed = 0
	for (let i = 0; i < 300; i++) {
		tank.hp = 300
		run(state, 0.1)
		assert.ok(!tank.seen[0] || state.flights[0].dropped, 'nothing is shown before the first bomb')
		seen += tank.seen[0] ? 0.1 : 0
		landed = state.shells.length ? seen : landed
		const {sight} = view(state, 'a').flights[0] ?? {}
		assert.equal(!!sight, tank.seen[0])
	}
	assert.ok(seen > landed + 1.5 && seen < 5, `${seen}`)
	assert.equal(state.flights.length, 0)
})

test('a truck repairs a damaged position, and is kept if nothing is damaged', () => {
	const state = setup()
	const site = Object.assign(state.sites[1], {x: 0, z: 0, owner: 0, kind: 'turret', status: 'active', hp: 50})
	site.found[0] = true
	const [first, second] = [add(state, 'truck', 0, 12, 0), add(state, 'truck', 0, -12, 0)]
	order(state, 'a', [first], 'supply', {site: site.id})
	run(state, 4)
	assert.equal(site.hp, STRUCTURES.turret.hp)
	order(state, 'a', [second], 'supply', {site: site.id})
	run(state, 4)
	assert.deepEqual(state.units, [second])
})

test('vehicles are repaired near the HQ and depots, but not in a fight', () => {
	const state = setup()
	Object.assign(state.sites[1], {x: 0, z: 0, owner: 0, kind: 'depot', status: 'active', hp: 350})
	const spots = [[state.hqs[0].x + 15, 0], [10, 0], [60, 60]]
	const [home, front, alone, hit] = [...spots, [-10, 0]].map(([x, z]) => add(state, 'tank', 0, x, z))
	for (const u of [home, front, alone, hit]) {
		u.hp = 100
	}
	hit.hitAt = 0
	run(state, 5)
	assert.ok(home.hp > 100 && front.hp > 100)
	assert.deepEqual([alone.hp, hit.hp], [100, 100])
	run(state, 60)
	assert.equal(front.hp, VEHICLES.tank.hp)
})

test('supplies need a decision first, and it is asked for again after a loss', () => {
	const state = setup()
	const me = state.players[0]
	const site = state.sites[1]
	site.found[0] = true
	me.ready.push({id: 't', type: 'truck'}, {id: 't2', type: 'truck'})
	act(state, 'a', {type: 'deploy', id: 't', point: 'base', site: site.id})
	assert.deepEqual([state.units.length, me.ready.length, me.materials], [0, 2, 300])
	assert.equal(view(state, 'a').sites.find(s => s.id === site.id).plan, null)
	act(state, 'a', {type: 'plan', site: site.id, kind: 'radio'})
	act(state, 'a', {type: 'deploy', id: 't', point: 'base', site: site.id})
	run(state, 25)
	assert.deepEqual([site.kind, site.status], ['radio', 'building'], 'one load is enough')
	assert.deepEqual(me.plans, {})
})

test('when the match is over everyone sees everything', () => {
	const state = newMatch(3)
	placeFree(state, 'b')
	run(state, 1)
	assert.equal(view(state, 'a').stats, null)
	assert.ok(!view(state, 'a').factories)
	state.winner = 1
	for (const id of ['a', 'b', 'someone']) {
		const seen = view(state, id)
		assert.ok(Object.keys(seen.terrain).every(r => rowOf(seen, r).every(Boolean)))
		assert.equal(seen.units.length, state.units.length)
		assert.equal(seen.factories[1].machines.length, 3)
		assert.equal(seen.stats.length, 2)
	}
})

test('the match statistics add up', () => {
	const state = setup()
	const [me, foe] = state.players
	const jeep = add(state, 'jeep', 1, 10, 0)
	add(state, 'tank', 0, 0, 0)
	run(state, 10)
	assert.ok(!state.units.includes(jeep))
	assert.deepEqual([me.stats.destroyed, foe.stats.lost, Math.round(me.stats.damage)], [1, {jeep: 1}, VEHICLES.jeep.hp])
	assert.ok(Math.abs(me.stats.earned - 10 * MACHINES.extractor.income) < 0.01)
	const light = me.machines.find(m => m.type === 'light')
	act(state, 'a', {type: 'queue', id: light.id, vehicle: 'jeep'})
	run(state, 9)
	assert.deepEqual(me.stats.built, {jeep: 1})
})

test('vehicles drive to the rally point of their factory on their own', () => {
	const state = setup()
	const me = state.players[0]
	const light = me.machines.find(m => m.type === 'light')
	const generator = me.machines.find(m => m.type === 'generator')
	act(state, 'a', {type: 'rally', id: generator.id, x: 0, z: 0})
	act(state, 'b', {type: 'rally', id: light.id, x: 0, z: 0})
	assert.deepEqual([generator.rally, light.rally], [null, null])
	const queue = vehicle => act(state, 'a', {type: 'queue', id: light.id, vehicle})
	queue('jeep')
	run(state, 9)
	assert.equal(me.ready.length, 1, 'waits without a rally point')
	act(state, 'a', {type: 'rally', id: light.id, x: -150, z: 20})
	run(state, 0.2)
	assert.deepEqual([me.ready.length, state.units.length], [0, 1], 'and leaves once there is one')
	queue('jeep')
	queue('truck')
	run(state, 30)
	assert.deepEqual(me.ready.map(r => r.type), ['truck'])
	assert.ok(state.units.length === 2 && state.units.every(u => near(u, -150, 20, 11) && u.order.type === 'defend'))
	assert.ok(Math.hypot(state.units[0].x - state.units[1].x, state.units[0].z - state.units[1].z) > 6)
	assert.ok(!JSON.stringify(view(state, 'b')).includes('"rally"') || view(state, 'b').me.machines.every(m => !m.rally))
	Object.assign(state.sites[1], {x: 0, z: 30, owner: 0, kind: 'depot', status: 'active', hp: 350})
	act(state, 'a', {type: 'rally', id: light.id, x: 10, z: 40})
	queue('jeep')
	run(state, 8.4)
	assert.ok(near(state.units[2], 0, 30, 15), 'starts from the nearest depot')
	act(state, 'a', {type: 'rally', id: light.id})
	assert.equal(light.rally, null)
	while (state.units.length < SETTINGS.army.start) {
		add(state, 'jeep', 0, -100, 60)
	}
	me.ready.push({id: 'late', type: 'jeep', from: light.id})
	act(state, 'a', {type: 'rally', id: light.id, x: -150, z: 20})
	run(state, 1)
	assert.ok(me.ready.some(r => r.id === 'late'), 'the army is full')
	state.units.pop()
	run(state, 1)
	assert.ok(!me.ready.some(r => r.id === 'late'))
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('a full army does not stop production, only a full stock does', () => {
	const state = setup()
	const me = state.players[0]
	me.mods.materials = true
	const light = me.machines.find(m => m.type === 'light')
	const waiting = type => me.ready.filter(r => r.type === type).length
	act(state, 'a', {type: 'repeat', vehicle: 'jeep', on: true})
	while (state.units.length < SETTINGS.army.start) {
		add(state, 'jeep', 0, -100, 60)
	}
	run(state, VEHICLES.jeep.time * VEHICLES.jeep.stock + 1)
	assert.equal(waiting('jeep'), VEHICLES.jeep.stock)
	run(state, 20)
	assert.equal(waiting('jeep'), VEHICLES.jeep.stock)
	assert.ok(light.paused && !isWorking(me, light))
	// Others are made meanwhile, even with an order for more of the first kind before them
	act(state, 'a', {type: 'queue', vehicle: 'jeep'})
	act(state, 'a', {type: 'queue', vehicle: 'truck'})
	run(state, 1)
	assert.ok(!light.paused && light.queue[0].type === 'truck')
	run(state, VEHICLES.truck.time + 1)
	assert.deepEqual([waiting('jeep'), waiting('truck'), light.queue.map(q => q.type)], [VEHICLES.jeep.stock, 1, ['jeep']])
	assert.ok(light.paused, 'nothing left with room')
	act(state, 'a', {type: 'repeat', vehicle: 'jeep', on: false})
	me.ready.splice(me.ready.findIndex(r => r.type === 'jeep'), 1)
	run(state, 1)
	assert.ok(!light.paused && light.queue[0].type === 'jeep', 'goes on as soon as there is room')
	run(state, 30)
	assert.deepEqual([waiting('jeep'), light.queue], [VEHICLES.jeep.stock, []])
})

test('two factories do not go over a stock limit together', () => {
	const state = setup()
	const me = state.players[0]
	me.mods.materials = true
	act(state, 'a', {type: 'build', machine: 'light', x: 0, y: 3, turned: false})
	run(state, MACHINES.light.time + 1)
	act(state, 'a', {type: 'repeat', vehicle: 'jeep', on: true})
	run(state, 100)
	assert.equal(me.ready.length, VEHICLES.jeep.stock)
})

test('vehicles can blow themselves up, one after another and without harm to others', () => {
	const state = setup()
	const mine = [0, 1, 2].map(i => add(state, 'tank', 0, -100 + i * 5, 0))
	const foe = add(state, 'truck', 1, -95, 4)
	mine.forEach(u => u.silent = true)
	act(state, 'b', {type: 'destruct', ids: mine.map(u => u.id)})
	run(state, 3)
	assert.equal(state.units.length, 4, 'only their owner can do that')
	act(state, 'a', {type: 'destruct', ids: [mine[0].id, mine[1].id, foe.id]})
	run(state, 0.4)
	assert.equal(state.units.length, 3)
	run(state, 3)
	assert.deepEqual(state.units, [mine[2], foe])
	assert.deepEqual([foe.hp, state.wrecks.length], [VEHICLES.truck.hp, 2])
	assert.deepEqual([state.players[0].stats.lost, state.players[1].stats.destroyed], [{tank: 2}, 0])
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

// Something the enemy destroyed, with the land around it explored by its owner
function wreckOf(state, type, owner, x, z) {
	const unit = add(state, type, owner, x, z)
	state.players[owner].known.fill(1)
	unit.hp = 0
	explode(state, unit, true)
	return state.wrecks.at(-1)
}

test('jeeps turn two of their own wrecks into a supply truck', () => {
	const state = setup()
	const jeep = add(state, 'jeep', 0, 0, 0)
	const enemy = wreckOf(state, 'tank', 1, 4, 0)
	wreckOf(state, 'tank', 0, 40, 0)
	const second = wreckOf(state, 'jeep', 0, 20, 10)
	jeep.hp = VEHICLES.jeep.hp / 2
	order(state, 'a', [jeep], 'move', {x: 20, z: 10})
	run(state, 5)
	assert.equal(jeep.scrap, 0, 'only when told to')
	order(state, 'a', [jeep], 'collect', {target: second.id})
	run(state, 1)
	assert.deepEqual([jeep.scrap, jeep.type], [1, 'jeep'])
	assert.equal(view(state, 'a').units[0].scrap, 1)
	run(state, 6)
	assert.deepEqual([jeep.type, jeep.cargo, jeep.scrap, jeep.hp], ['truck', VEHICLES.truck.cargo, 0, VEHICLES.truck.hp / 2])
	assert.deepEqual(state.wrecks, [enemy])
	assert.equal(state.units.length, 1)
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('only as many jeeps collect as can become trucks, and never enemy or self-destroyed wrecks', () => {
	const state = setup()
	const jeeps = [0, 1, 2].map(i => add(state, 'jeep', 0, 0, i * 5))
	const collecting = () => jeeps.filter(u => u.order?.type === 'collect')
	wreckOf(state, 'tank', 1, 30, 0)
	const own = add(state, 'tank', 0, 30, 10)
	act(state, 'a', {type: 'destruct', ids: [own.id]})
	run(state, 2)
	assert.equal(state.wrecks.length, 2)
	order(state, 'a', jeeps, 'collect')
	assert.equal(collecting().length, 0)
	run(state, RULES.scrapTime)
	assert.equal(state.wrecks.length, 1, 'a self-destroyed vehicle is gone much sooner')
	for (let i = 0; i < 3; i++) {
		wreckOf(state, 'jeep', 0, 40, i * 8)
	}
	order(state, 'a', jeeps, 'collect')
	assert.equal(collecting().length, 1, 'three wrecks are enough for one truck')
	wreckOf(state, 'jeep', 0, 40, 30)
	order(state, 'a', jeeps, 'collect')
	assert.equal(collecting().length, 2)
	assert.equal(new Set(collecting().map(u => u.order.wreck)).size, 2)
	run(state, 20)
	assert.deepEqual(jeeps.map(u => u.type).sort(), ['jeep', 'truck', 'truck'])
})

test('wrecks can be seen on explored land and vanish at once', () => {
	const state = setup()
	const wreck = wreckOf(state, 'tank', 0, 0, 0)
	const seen = id => view(state, id).wrecks
	assert.equal(seen('a')[0].left, 1)
	assert.equal(seen('b').length, 0, 'not on land they never saw')
	state.players[1].known.fill(1)
	assert.equal(seen('b').length, 1)
	assert.equal(seen('b')[0].left, undefined, 'only the owner knows how long it lasts')
	run(state, RULES.wreckTime / 2)
	assert.ok(Math.abs(seen('a')[0].left - 0.5) < 0.02)
	run(state, RULES.wreckTime / 2 + 1)
	assert.deepEqual([wreck.left <= 0, seen('a'), seen('b')], [true, [], []])
	state.players[0].known.fill(0)
	const jeep = add(state, 'jeep', 0, -100, 0)
	wreckOf(state, 'tank', 0, 100, 0)
	state.players[0].known.fill(0)
	order(state, 'a', [jeep], 'collect')
	assert.equal(jeep.order, null, 'nobody is sent to a wreck they cannot know about')
})

test('trucks bring their supplies back, even into a full storage', () => {
	const state = setup()
	const me = state.players[0]
	const [hq] = state.hqs
	me.materials = 500
	const truck = add(state, 'truck', 0, hq.x + 40, 20)
	const jeep = add(state, 'jeep', 0, hq.x + 40, 0)
	order(state, 'a', [truck, jeep], 'unload')
	assert.equal(jeep.order, null)
	run(state, 12)
	assert.deepEqual([state.units, me.materials], [[jeep], 500 + VEHICLES.truck.cargo])
	// The nearest place, unless another one was chosen
	const site = state.sites.find(s => s.centre)
	Object.assign(site, {owner: 0, kind: 'depot', status: 'active', hp: STRUCTURES.depot.hp})
	const [near, far] = [0, 1].map(i => add(state, 'truck', 0, site.x + 20, site.z + i * 8))
	order(state, 'a', [near], 'unload')
	order(state, 'a', [far], 'unload', {target: hq.id})
	assert.deepEqual([near.order.x, far.order.x], [site.x, hq.x])
	run(state, 6)
	assert.ok(!state.units.includes(near) && state.units.includes(far))
	assert.equal(me.materials, 500 + 2 * VEHICLES.truck.cargo)
	// A lost depot sends them on to the next place
	order(state, 'a', [far], 'unload', {target: site.id})
	Object.assign(site, {owner: null, kind: null, status: 'empty'})
	run(state, 1)
	assert.equal(far.order.x, hq.x)
})

test('a jeep can be told ahead what to do as a truck', () => {
	const state = setup()
	const [hq] = state.hqs
	const jeep = add(state, 'jeep', 0, hq.x + 40, 0)
	wreckOf(state, 'tank', 0, hq.x + 50, 0)
	wreckOf(state, 'tank', 0, hq.x + 50, 10)
	order(state, 'a', [jeep], 'collect')
	order(state, 'a', [jeep], 'unload', {queue: true})
	const before = state.players[0].materials
	run(state, 20)
	assert.equal(state.units.length, 0)
	assert.ok(state.players[0].materials >= before + VEHICLES.truck.cargo)
})

test('vehicles in a forest look hidden until something their owner knows of sees them', () => {
	const state = setup()
	const tank = add(state, 'tank', 0, 0, 0)
	const look = () => {
		updateVision(state)
		return view(state, 'a').units.find(u => u.id === tank.id).hidden
	}
	assert.equal(look(), false, 'open field')
	for (let x = -8; x <= 8; x++) {
		for (let z = -40; z <= 8; z++) {
			state.terrain[cellAt(x, z)] = FOREST
		}
	}
	assert.equal(look(), true)
	// Firing gives it away for a moment
	tank.reveal = RULES.revealTime
	assert.equal(look(), false)
	run(state, RULES.revealTime + 0.2)
	assert.equal(look(), true)
	// An enemy next to it, then one in the same forest that only the enemy knows about
	const jeep = add(state, 'jeep', 1, 0, VEHICLES.tank.radius + RULES.closeDetect - 0.8)
	assert.deepEqual([look(), tank.seen[1]], [false, true])
	assert.equal(view(state, 'b').units.find(u => u.id === tank.id).hidden, undefined, 'the enemy learns nothing')
	state.units.splice(state.units.indexOf(jeep), 1)
	assert.equal(look(), true)
	// A recon plane counts once its owner's enemy has seen it
	const plane = {id: 'p', type: 'recon', owner: 1, x: 60, z: 0, rot: 0, tx: 30, tz: 0, fall: null, phase: 'over', spotted: false}
	state.flights.push(plane)
	assert.deepEqual([look(), tank.seen[1]], [true, true], 'an unseen plane is not given away')
	plane.x = 15
	assert.equal(look(), false)
	plane.x = 60
	assert.equal(look(), false, 'still known while it circles')
	state.flights = []
	assert.equal(look(), true)
})

test('machines only count as working while they do something', () => {
	const state = setup()
	const me = state.players[0]
	const working = () => me.machines.filter(m => isWorking(me, m)).map(m => m.type)
	run(state, 1)
	assert.deepEqual(working(), ['generator', 'extractor'])
	act(state, 'a', {type: 'queue', id: me.machines[2].id, vehicle: 'jeep'})
	run(state, 1)
	assert.deepEqual(working(), ['generator', 'extractor', 'light'])
	me.machines[2].queue = []
	me.materials = 500
	run(state, 1)
	assert.deepEqual(working(), [], 'nothing to do with a full storage')
})

// An empty field with the neutral turret, some seconds into the match
function guarded(time) {
	const state = setup()
	const centre = state.sites.find(s => s.centre)
	Object.assign(centre, {owner: NEUTRAL, kind: CENTRE.kind, status: 'active', hp: CENTRE.hp, shield: CENTRE.truce})
	for (const player of [0, 1]) {
		remember(centre, player)
	}
	state.time = time
	return {state, centre}
}

test('a neutral turret holds the centre and shoots at both sides', () => {
	const match = newMatch(4)
	const held = match.sites.filter(s => s.owner !== null)
	assert.deepEqual(held.map(s => [s.centre, s.owner, s.kind, s.hp]), [[true, NEUTRAL, 'turret', CENTRE.hp]])
	for (const id of ['a', 'b', 'c']) {
		assert.equal(view(match, id).sites.find(s => s.centre)?.side, 'guard')
	}
	const {state, centre} = guarded(10)
	const jeeps = [add(state, 'jeep', 0, -15, 0), add(state, 'jeep', 1, 15, 0)]
	state.flights.push(...[0, 1].map(owner => ({id: `p${owner}`, type: 'recon', owner, x: 0, z: 10, rot: 0, tx: 0, tz: 0, fall: null, phase: 'over', left: 30, spotted: false})))
	run(state, 15)
	assert.ok(jeeps.every(u => !state.units.includes(u)))
	assert.deepEqual(state.players.map(p => [p.stats.lost.jeep, p.stats.lost.recon, p.stats.destroyed]), [[1, 1, 0], [1, 1, 0]])
	assert.equal(centre.hp, CENTRE.hp)
})

test('the neutral turret is protected at first, then leaves a free position', () => {
	const {state, centre} = guarded(CENTRE.truce - 20)
	const tanks = [-6, -2, 2, 6].map(z => add(state, 'tank', 0, -16, z))
	tanks.forEach(u => u.hp = 9999)
	assert.equal(view(state, 'a').sites.find(s => s.centre).safe, 20)
	order(state, 'a', tanks, 'attack', {x: 0, z: 0})
	run(state, 19)
	assert.equal(centre.hp, CENTRE.hp)
	assert.ok(tanks.every(u => u.reload === 0), 'nobody wastes shots on it')
	// Supplies are refused as long as it stands
	const truck = add(state, 'truck', 0, -60, 0)
	order(state, 'a', [truck], 'supply', {site: centre.id})
	assert.equal(truck.order, null)
	run(state, 25)
	assert.equal(centre.owner, null)
	assert.equal(centre.status, 'empty')
	assert.equal(view(state, 'b').sites.find(s => s.centre).side, 'neutral', 'the other side hears about it')
	act(state, 'a', {type: 'plan', site: centre.id, kind: 'radio'})
	order(state, 'a', [truck], 'supply', {site: centre.id})
	run(state, 20)
	assert.deepEqual([centre.owner, centre.kind], [0, 'radio'])
})

test('vehicles drive around the neutral turret unless they are sent to fight it', () => {
	const {state} = guarded(400)
	const nearest = (name, extra) => {
		state.units = []
		const jeep = add(state, 'jeep', 0, -60, 2)
		order(state, 'a', [jeep], name, extra)
		let best = 99
		for (let i = 0; i < 250; i++) {
			run(state, 0.1)
			best = Math.min(best, Math.hypot(jeep.x, jeep.z))
		}
		return best
	}
	assert.ok(nearest('move', {x: 60, z: 2}) > STRUCTURES.turret.weapon.range)
	assert.ok(nearest('attack', {x: 60, z: 2}) < STRUCTURES.turret.weapon.range)
	assert.ok(nearest('move', {x: 10, z: 2}) < STRUCTURES.turret.weapon.range, 'inside if that is the goal')
})

test('four scouts tear down any construction site in time, three are too slow', () => {
	for (const kind of Object.keys(STRUCTURES)) {
		for (const [scouts, falls] of [[1, false], [3, false], [4, true]]) {
			const state = setup()
			const site = state.sites.find(s => s.centre)
			Object.assign(site, {owner: 1, kind, status: 'building', progress: 0, delivered: STRUCTURES[kind].cost, hp: UNFINISHED.hp})
			// Already in range when the last supplies arrive
			const group = Array.from({length: scouts}, (_, i) => add(state, 'jeep', 0, -10, (i - 1.5) * 4))
			order(state, 'a', group, 'attack', {x: 0, z: 0})
			run(state, STRUCTURES[kind].time - 1)
			assert.equal(site.owner === null, falls, `${kind}, ${scouts} scouts`)
			if (!falls) {
				run(state, 2)
				assert.equal(site.status, 'active')
				assert.ok(site.hp > STRUCTURES[kind].hp - UNFINISHED.hp)
			}
		}
	}
})

test('the computer brings tanks to the centre once it can be damaged, and then builds there', () => {
	const {state, centre} = guarded(CENTRE.truce - 30)
	const ai = createAI('hard')
	const play = seconds => {
		for (let i = 0; i < seconds * 10; i++) {
			run(state, 0.1)
			think(state, 1, ai, action => act(state, 'b', action))
		}
	}
	state.players[1].materials = 500
	placeFree(state, 'b')
	const tanks = Array.from({length: 6}, (_, i) => add(state, 'tank', 1, 172 + i % 2 * 5, (i >> 1) * 5 - 5))
	play(28)
	assert.equal(ai.siege, null)
	assert.ok(tanks.every(u => Math.hypot(u.x, u.z) > 60))
	play(5)
	assert.equal(ai.siege, centre.id)
	play(110)
	assert.equal(centre.owner, 1, `left ${tanks.filter(u => u.hp > 0).length}, turret ${centre.hp}`)
})

test('the computer attacks construction sites it sees', () => {
	const state = setup()
	const site = state.sites.find(s => s.centre)
	Object.assign(site, {owner: 0, kind: 'depot', status: 'building', progress: 0, delivered: 200, hp: UNFINISHED.hp})
	const ai = createAI('medium')
	add(state, 'tank', 1, 26, 0)
	add(state, 'jeep', 1, 18, 0)
	run(state, 0.1)
	site.hp = UNFINISHED.hp
	think(state, 1, ai, action => act(state, 'b', action))
	assert.equal(state.units[0].order?.type, 'attack')
	run(state, 20)
	assert.equal(site.owner, null)
})

test('testing mode puts neutral buildings on any position', () => {
	const {state} = testMatch()
	const [first, second] = state.sites.filter(s => !s.centre)
	const place = (site, player, kind) => act(state, 'a', {type: 'test', do: 'site', site: site.id, player, kind})
	place(first, NEUTRAL, 'turret')
	place(second, NEUTRAL, 'radio')
	assert.deepEqual([first, second].map(s => [s.owner, s.hp, s.shield]), [[NEUTRAL, CENTRE.hp, 0], [NEUTRAL, STRUCTURES.radio.hp, 0]])
	place(second, 3, 'turret')
	assert.equal(second.kind, 'radio', 'there are no other sides')
	const jeeps = [0, 1].map(owner => add(state, 'jeep', owner, first.x + 12, first.z + owner * 5))
	jeeps.forEach(u => u.silent = true)
	run(state, 12)
	assert.ok(jeeps.every(u => !state.units.includes(u)), 'it shoots at both')
	assert.equal(view(state, 'a').sites.find(s => s.id === first.id).side, 'guard')
	// Without a shield it falls to tanks, and only then can anyone build there
	const tanks = [0, 1, 2, 3].map(i => add(state, 'tank', 1, first.x + 16, first.z + i * 4 - 6))
	tanks.forEach(u => u.hp = 9999)
	order(state, 'b', tanks, 'attack', {x: first.x, z: first.z})
	run(state, 25)
	assert.deepEqual([first.owner, first.kind], [null, null])
	place(second, 0, 'depot')
	assert.deepEqual([second.owner, second.hp], [0, STRUCTURES.depot.hp])
})

test('testing mode shields any building, for a while or until it is switched off', () => {
	const {state} = testMatch()
	const site = state.sites.find(s => !s.centre)
	const shield = seconds => act(state, 'b', {type: 'test', do: 'shield', site: site.id, seconds})
	shield(30)
	assert.equal(site.shield, 0, 'nothing there to protect')
	act(state, 'a', {type: 'test', do: 'site', site: site.id, player: 0, kind: 'depot'})
	const full = site.hp
	const tank = add(state, 'tank', 1, site.x + 12, site.z)
	order(state, 'b', [tank], 'attack', {x: site.x, z: site.z})
	shield(12345)
	assert.equal(site.shield, 0, 'only what is on offer')
	shield(30)
	assert.equal(view(state, 'a').sites.find(s => s.id === site.id).safe, 30)
	run(state, 29)
	assert.equal(site.hp, full)
	shield(SHIELDS.at(-1))
	run(state, 10)
	assert.equal(site.hp, full)
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
	assert.ok(near(tank, site.x, site.z, STRUCTURES.depot.radius), 'it drove onto the building meanwhile')
	shield(0)
	assert.equal(view(state, 'a').sites.find(s => s.id === site.id).safe, undefined)
	run(state, 10)
	assert.ok(site.hp < full)
	shield(60)
	act(state, 'a', {type: 'test', do: 'site', site: site.id, kind: null})
	assert.equal(site.shield, 0, 'gone together with the building')
	const normal = newMatch(1)
	const {shield: before, id} = normal.sites.find(s => s.centre)
	act(normal, 'a', {type: 'test', do: 'shield', site: id, seconds: 0})
	assert.equal(normal.sites.find(s => s.centre).shield, before, 'not without testing mode')
})

test('a shield out of sight stays the way it was last seen', () => {
	const state = setup()
	const site = state.sites.find(s => !s.centre)
	Object.assign(site, {owner: 1, kind: 'depot', status: 'active', hp: 350})
	const scout = add(state, 'jeep', 0, site.x + 15, site.z)
	scout.silent = true
	run(state, 0.2)
	state.units = []
	run(state, 0.2)
	site.shield = state.time + 60
	run(state, 0.2)
	const seen = view(state, 'a').sites.find(s => s.id === site.id)
	assert.deepEqual([seen.seen, seen.side, seen.safe], [false, 'enemy', undefined])
	assert.ok(view(state, 'b').sites.find(s => s.id === site.id).safe > 58)
})

// Two heavy factories and enough power for both
function twoFactories() {
	const state = setup()
	const me = state.players[0]
	me.materials = 5000
	const {generator} = Object.fromEntries(me.machines.map(m => [m.type, m]))
	me.machines = [generator, {...generator, id: 'g2'}]
	act(state, 'a', {type: 'build', machine: 'heavy', x: 0, y: 3, turned: false})
	act(state, 'a', {type: 'build', machine: 'heavy', x: 4, y: 3, turned: false})
	const [one, two] = me.machines.slice(2)
	run(state, MACHINES.heavy.time + 1)
	me.materials = 5000
	const queue = vehicle => act(state, 'a', {type: 'queue', vehicle})
	return {state, me, one, two, generator, queue, types: () => [one, two].map(m => m.queue.map(q => q.type))}
}

test('orders go to the factory with the least to do', () => {
	const {state, me, one, two, queue, types} = twoFactories()
	queue('artillery')
	queue('tank')
	queue('tank')
	queue('tank')
	assert.deepEqual(types(), [['artillery', 'tank'], ['tank', 'tank']])
	queue('jeep')
	assert.equal(one.queue.length + two.queue.length, 4, 'nobody here makes jeeps')
	// The last orders are taken back first, what is being made last
	run(state, 5)
	const cancel = vehicle => act(state, 'a', {type: 'cancel', vehicle})
	cancel('tank')
	cancel('tank')
	assert.deepEqual(types(), [['artillery'], ['tank']])
	const before = me.materials
	cancel('tank')
	assert.deepEqual(types(), [['artillery'], []])
	assert.ok(me.materials > before + VEHICLES.tank.cost / 2)
	cancel('tank')
	cancel('constructor')
	assert.deepEqual(types(), [['artillery'], []])
})

test('an idle factory takes over orders that would have to wait', () => {
	const {state, me, one, two, queue, types} = twoFactories()
	act(state, 'a', {type: 'queue', id: one.id, vehicle: 'tank'})
	act(state, 'a', {type: 'queue', id: one.id, vehicle: 'artillery'})
	run(state, 0.2)
	assert.deepEqual(types(), [['tank'], ['artillery']])
	// Also from one that is switched off, and from one that is demolished
	me.machines.forEach(m => m.queue = [])
	one.paid = two.paid = false
	act(state, 'a', {type: 'toggle', id: two.id})
	act(state, 'a', {type: 'queue', id: two.id, vehicle: 'tank'})
	run(state, 0.2)
	assert.deepEqual(types(), [['tank'], []])
	act(state, 'a', {type: 'queue', id: one.id, vehicle: 'tank'})
	act(state, 'a', {type: 'demolish', id: one.id})
	assert.deepEqual(two.queue.map(q => q.type), ['tank'], 'only the one that was not begun')
	// With power for one only, the other doesn't grab it back and forth
	act(state, 'a', {type: 'toggle', id: two.id})
	run(state, VEHICLES.tank.time + 1)
	assert.equal(me.ready.length, 1)
	queue('tank')
	run(state, VEHICLES.tank.time + 1)
	assert.equal(me.ready.length, 2)
})

test('repeated vehicles take turns, and orders go first', () => {
	const {state, me, one, two, queue} = twoFactories()
	const repeat = (vehicle, on) => act(state, 'a', {type: 'repeat', vehicle, on})
	act(state, 'a', {type: 'toggle', id: two.id})
	repeat('tank', true)
	repeat('artillery', true)
	repeat('toString', true)
	assert.deepEqual(view(state, 'a').me.repeat, ['tank', 'artillery'])
	run(state, VEHICLES.tank.time + VEHICLES.artillery.time + VEHICLES.tank.time + 2)
	assert.deepEqual(me.ready.map(r => r.type), ['tank', 'artillery', 'tank'])
	// Too poor for the next one: an order still gets ahead of it
	me.machines.forEach(m => m.queue = [])
	one.paid = false
	one.work = me.materials = 0
	run(state, 0.5)
	assert.ok(one.queue[0].auto && one.waiting)
	queue('tank')
	run(state, 0.2)
	assert.deepEqual(one.queue.map(q => !!q.auto), [false])
	// Taking back the last one also ends the repeating
	me.materials = 5000
	act(state, 'a', {type: 'cancel', vehicle: 'tank'})
	repeat('artillery', false)
	run(state, 0.5)
	assert.ok(one.queue[0].auto && one.paid)
	act(state, 'a', {type: 'cancel', vehicle: 'tank'})
	run(state, 0.5)
	assert.deepEqual([one.queue, me.repeat], [[], []])
})

test('deploying by kind, and new factories gather where the others do', () => {
	const {state, me, one} = twoFactories()
	me.ready.push({id: 'x', type: 'tank'}, {id: 'y', type: 'artillery'}, {id: 'z', type: 'tank'})
	act(state, 'a', {type: 'deploy', vehicle: 'tank', point: 'base'})
	act(state, 'a', {type: 'deploy', vehicle: 'tank', point: 'base'})
	act(state, 'a', {type: 'deploy', vehicle: 'tank', point: 'base'})
	assert.deepEqual([state.units.map(u => u.type), me.ready.map(r => r.id)], [['tank', 'tank'], ['y']])
	me.machines = [me.machines[0], one]
	act(state, 'a', {type: 'rally', id: one.id, x: 5, z: 6})
	act(state, 'a', {type: 'build', machine: 'heavy', x: 4, y: 3, turned: false})
	assert.deepEqual(me.machines.at(-1).rally, {x: 5, z: 6})
})
