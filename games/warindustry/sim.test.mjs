import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createState, onAction, tick} from './sim/index.js'
import {view} from './sim/view.js'
import {createUnit} from './sim/units.js'
import {updateVision} from './sim/vision.js'
import {FIELD, FOREST, LAKE, cellAt} from './sim/grid.js'
import {HQ, MACHINES, STRUCTURES, VEHICLES} from './data.js'

const PLAYERS = [{id: 'a'}, {id: 'b'}]

// The three free machines next to each other
function placeFree(state, id) {
	;['generator', 'extractor', 'light'].forEach((machine, i) => act(state, id, {type: 'build', machine, x: i * 3, y: 0, turned: false}))
}

// An empty field without starting units, so nothing random gets in the way
function setup() {
	const state = createState(['a', 'b'], 1)
	state.units = []
	state.terrain.fill(FIELD)
	state.blocked.fill(0)
	placeFree(state, 'a')
	return state
}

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
	const state = createState(['a', 'b'], 5)
	run(state, 5)
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state)
})

test('vehicles cross real maps without entering lakes', () => {
	for (let seed = 0; seed < 8; seed++) {
		const state = createState(['a', 'b'], seed)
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

test('radio stations and recon planes do not see into forests', () => {
	const state = setup()
	const tank = add(state, 'tank', 1, 20, 0)
	Object.assign(state.sites[0], {x: 0, z: 0, owner: 0, kind: 'radio', status: 'active', hp: 250})
	state.flights.push({id: 'f', owner: 0, x: 20, z: 0, tx: 20, tz: 0, rot: 0, phase: 'over', t: 0})
	updateVision(state)
	assert.ok(tank.seen[0])
	state.terrain.fill(FOREST)
	updateVision(state)
	assert.ok(!tank.seen[0])
})

test('nothing hidden is sent to the other player', () => {
	const state = createState(['a', 'b'], 3)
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
	assert.ok(view(state, 'a').sites.length < 9)
	assert.ok(!('blocked' in view(state, 'a')) && !('players' in view(state, 'a')))
	// The unexplored half of the map stays unknown
	state.time = 0
	assert.equal(view(state, 'a').terrain[70][220], '0')
})

test('an unseen position that changed hands is shown as unknown', () => {
	const state = setup()
	const site = state.sites[4]
	site.found[0] = true
	Object.assign(site, {owner: 1, kind: 'turret', status: 'active', hp: 400})
	updateVision(state)
	const shown = view(state, 'a').sites.find(s => s.id === site.id)
	assert.equal(shown.side, 'unknown')
	assert.equal(shown.kind, undefined)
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
	assert.ok(state.wrecks.length === 0, 'wrecks are gone after a while')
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
	me.materials = 450
	act(state, 'a', {type: 'build', machine: 'extractor', x: 0, y: 4, turned: false})
	act(state, 'a', {type: 'build', machine: 'extractor', x: 3, y: 4, turned: false})
	act(state, 'a', {type: 'build', machine: 'extractor', x: 3, y: 5, turned: false})
	assert.equal(me.machines.length, 5, 'overlapping machines are refused')
	assert.equal(me.materials, 150)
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
	act(state, 'a', {type: 'cancel', id: light.id, item: light.queue[0].id})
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
	for (let i = 0; i < 3; i++) {
		state.players[0].ready.push({id: `t${i}`, type: 'truck'})
		act(state, 'a', {type: 'deploy', id: `t${i}`, point: 'base', site: site.id})
	}
	assert.equal(state.players[0].materials, 200, 'cargo comes from storage')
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
	run(state, 25)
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
	const state = createState(['a', 'b'], 1)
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
	const state = createState(['a', 'b'], 3)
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
	state.time = 0
	const {terrain} = view(state, 'someone')
	assert.ok(terrain[70][15] !== '0' && terrain[70][225] !== '0' && terrain[5][120] === '0')
	assert.ok(!('factories' in view(state, 'a')))
})
