// One player's factory: machines, power, materials and production. The enemy can't touch any of it
import {FACTORY, MACHINES, MODS, RULES, SETTINGS, VEHICLES} from '../data.js'
import {count, makeId} from './combat.js'
import {tell} from './events.js'

const created = (type, x, y, turned = false) => ({
	id: makeId(), type, x, y, turned, built: 0, on: true, powered: false, queue: [], work: 0, paid: false, waiting: 0,
	// rally: where finished vehicles drive on their own.
	// paused: as many as allowed of everything it should make are waiting to be deployed
	rally: null, paused: false
})

export function createFactory() {
	return {
		materials: FACTORY.materials,
		// From the settings of the match. In testing mode they can change for each player
		income: SETTINGS.income.start,
		speed: SETTINGS.speed.start,
		army: SETTINGS.army.start,
		mods: Object.fromEntries(Object.keys(MODS).map(name => [name, false])),
		supply: 0,
		usage: 0,
		ready: [], // finished vehicles waiting to be deployed
		free: [...FACTORY.start], // machines still to be placed for free
		machines: [],
		repeat: [], // vehicles that factories without orders keep making, the next one first
		// For the summary after the match
		stats: {earned: 0, built: {}, lost: {}, destroyed: 0, damage: 0, positions: 0, razed: 0}
	}
}

// Turning a machine swaps its sides
export function footprint(machine) {
	const {w, h} = MACHINES[machine.type]
	return machine.turned ? {w: h, h: w} : {w, h}
}

export function fits(machines, machine) {
	const {x, y} = machine
	const {w, h} = footprint(machine)
	return x >= 0 && y >= 0 && x + w <= FACTORY.cols && y + h <= FACTORY.rows && machines.every(m => {
		const other = footprint(m)
		return x >= m.x + other.w || m.x >= x + w || y >= m.y + other.h || m.y >= y + h
	})
}

// A number, because JSON knows no infinity
export const UNLIMITED = 999

const extra = (me, key) => me.machines.reduce((sum, m) => sum + (m.built >= 1 ? MACHINES[m.type][key] ?? 0 : 0), 0)
export const capacity = me => FACTORY.storage + extra(me, 'storage')
// How many vehicles can be on the battlefield, and how many of a kind can wait to be deployed
export const armyLimit = me => me.mods.limits ? UNLIMITED : me.army + extra(me, 'army')
export const stockLimit = (me, type) => me.mods.limits ? UNLIMITED : VEHICLES[type].stock + extra(me, 'stock')
export const isLimited = (me, type) => !me.mods.limits && me.machines.filter(m => m.type === type).length >= (MACHINES[type].most ?? Infinity)
// Otherwise a motor pool could be sold again as soon as its slots are filled
export const isInUse = (me, machine, army) => machine.built >= 1 && !!MACHINES[machine.type].army && army > armyLimit(me) - MACHINES[machine.type].army

// Free machines don't make the next one more expensive
export function price(me, type) {
	const {cost, costStep = 0} = MACHINES[type]
	return me.mods.materials || me.free.includes(type) ? 0 : cost + costStep * me.machines.filter(m => m.type === type && m.cost).length
}

export const vehiclePrice = (me, type) => me.mods.materials ? 0 : VEHICLES[type].cost
// What a truck takes along from storage
export const loadPrice = (me, type) => me.mods.materials ? 0 : VEHICLES[type].cargo ?? 0

export function place(me, type, x, y, turned) {
	// Gathers where the others of its kind do
	const rally = me.machines.findLast(m => m.type === type)?.rally ?? null
	const machine = {...created(type, x, y, turned), rally, cost: price(me, type)}
	if (me.materials < machine.cost || isLimited(me, type) || !fits(me.machines, machine)) {
		return
	}
	me.materials -= machine.cost
	if (me.free.includes(type)) {
		me.free.splice(me.free.indexOf(type), 1)
		machine.built = 1
	}
	me.machines.push(machine)
}

// Unused work is paid back
const refund = (me, machine) => machine.paid ? vehiclePrice(me, machine.queue[0].type) * (1 - machine.work) : 0

// Depends on what was really paid, so a free machine gives nothing back
export const salvage = machine => Math.floor(machine.cost * FACTORY.demolishRefund)

// Every building earns the same, so what it does decides what to build. Only the middle of the map is worth more
export const siteIncome = centre => RULES.positionIncome + (centre ? RULES.centreBonus : 0)

const positionIncome = (state, player) =>
	state.sites.reduce((sum, s) => sum + (s.owner === player && s.status === 'active' ? siteIncome(s.centre) : 0), 0)

// Materials per second right now
export const income = (state, player) =>
	state.players[player].income * state.players[player].machines.reduce((sum, m) => sum + (m.powered ? MACHINES[m.type].income ?? 0 : 0), positionIncome(state, player))

// How much further something gets that takes so many seconds to make
export const progress = (me, dt, time) => me.mods.instant ? 1 : dt * me.speed / time

export function demolish(me, id) {
	const machine = me.machines.find(m => m.id === id)
	if (machine) {
		me.materials += refund(me, machine) + salvage(machine)
		me.machines.splice(me.machines.indexOf(machine), 1)
		// Others take over what it hadn't begun
		machine.queue.slice(+machine.paid).filter(q => !q.auto).forEach(q => order(me, q.type))
	}
}

export function toggle(me, id) {
	const machine = me.machines.find(m => m.id === id)
	if (machine) {
		machine.on = !machine.on
	}
}

// Trucks and planes need a target, so only fighting vehicles can gather somewhere
export const canRally = type => !!MACHINES[type].makes?.some(v => VEHICLES[v].weapon)

export const canMake = (machine, type) => !!MACHINES[machine.type].makes?.includes(type)

export function repeat(me, type, on) {
	if (Object.hasOwn(VEHICLES, type)) {
		me.repeat = [...me.repeat.filter(t => t !== type), ...(on ? [type] : [])]
	}
}

// Without a point the vehicles wait to be deployed again
export function rally(me, id, point) {
	const machine = me.machines.find(m => m.id === id)
	if (machine && canRally(machine.type)) {
		machine.rally = point
	}
}

export function enqueue(me, id, type) {
	const machine = me.machines.find(m => m.id === id)
	if (machine && canMake(machine, type) && machine.queue.length < FACTORY.queueLimit) {
		machine.queue.push({id: makeId(), type})
	}
}

// For whichever factory has the least to do
export function order(me, type) {
	const load = m => m.queue.reduce((sum, q) => sum + VEHICLES[q.type].time, m.built < 1 || !m.on ? 1e6 : 0) - (m.paid ? m.work * VEHICLES[m.queue[0].type].time : 0)
	const able = me.machines.filter(m => canMake(m, type) && m.queue.length < FACTORY.queueLimit)
	if (able.length) {
		enqueue(me, able.reduce((best, m) => load(m) < load(best) ? m : best).id, type)
	}
}

// Takes back one order: the last one if possible, and what is being made only when nothing else is left
export function cancel(me, type) {
	const value = ({m, q, i}) => (i || !m.paid ? i + 1 : -m.work) - (q.auto ? 10 : 0)
	const items = me.machines.flatMap(m => m.queue.map((q, i) => ({m, q, i}))).filter(({q}) => q.type === type)
	if (!items.length) {
		return
	}
	const {m, q, i} = items.reduce((best, item) => value(item) > value(best) ? item : best)
	if (q.auto) {
		// Otherwise the next one would begin at once
		repeat(me, type, false)
	}
	if (i === 0) {
		me.materials += refund(me, m)
		m.paid = false
		m.work = 0
	}
	m.queue.splice(i, 1)
}

// Those being made count as well, or two factories would go over the limit together
const hasRoom = (me, type) =>
	me.ready.filter(r => r.type === type).length + me.machines.filter(m => m.paid && m.queue[0].type === type).length < stockLimit(me, type)

// An order another factory of its kind can't get to right now
function takeOver(me, machine) {
	for (const m of me.machines.filter(m => m !== machine && m.type === machine.type)) {
		const index = m.queue.findIndex((q, i) => !q.auto && (i > 0 || !m.paid && !m.powered) && hasRoom(me, q.type))
		if (index >= 0) {
			return m.queue.splice(index, 1)[0]
		}
	}
}

// Its own orders first, then those of others, then what should be repeated.
// Skips what there is no room for, so a full stock of jeeps doesn't hold up the trucks behind them
function chooseNext(me, m, power) {
	const {makes} = MACHINES[m.type]
	if (m.paid || !makes) {
		m.paused = false
		return
	}
	// Nothing was paid for these yet, so real orders may still go first
	const old = m.queue.find(q => q.auto)
	m.queue = m.queue.filter(q => !q.auto)
	let next = m.queue.findIndex(q => hasRoom(me, q.type))
	if (next < 0 && m.built >= 1 && m.on) {
		const type = me.repeat.find(t => canMake(m, t) && hasRoom(me, t))
		const extra = MACHINES[m.type].power <= power && takeOver(me, m) || type && (old?.type === type ? old : {id: makeId(), type, auto: true})
		next = extra ? m.queue.push(extra) - 1 : -1
	}
	m.paused = next < 0 && (m.queue.length > 0 || me.repeat.some(t => canMake(m, t)))
	if (next > 0) {
		m.queue.unshift(...m.queue.splice(next, 1))
	}
}

function wantsPower(me, machine) {
	const def = MACHINES[machine.type]
	if (machine.built < 1 || !machine.on || !def.power || machine.paused) {
		return false
	}
	return def.income ? me.materials < capacity(me) : machine.queue.length > 0
}

// Whoever has waited longest is served first. Otherwise cheap jeeps would eat up what a tank is saving for
function reservedBefore(me, machine) {
	const others = me.machines.filter(m => m !== machine && m.powered && m.waiting && m.queue.length && (!machine.waiting || m.waiting < machine.waiting))
	return others.reduce((sum, m) => sum + vehiclePrice(me, m.queue[0].type), 0)
}

// A refund may go over the limit, but nothing is earned until it is spent
function earn(me, amount) {
	const earned = Math.min(amount, Math.max(0, capacity(me) - me.materials))
	me.materials += earned
	me.stats.earned += earned
}

// Used by the screen: whether a machine is doing something right now
export function isWorking(me, m) {
	const def = MACHINES[m.type]
	return m.built >= 1 && (def.supply ? me.usage > 0 : !!def.power && m.powered && !m.waiting)
}

export function stepFactory(state, player, dt) {
	const me = state.players[player]
	for (const m of me.machines) {
		if (m.built < 1) {
			m.built = Math.min(1, m.built + progress(me, dt, MACHINES[m.type].time))
		}
	}
	me.supply = me.machines.reduce((sum, m) => sum + (m.built >= 1 ? MACHINES[m.type].supply ?? 0 : 0), 0)
	me.usage = 0
	earn(me, positionIncome(state, player) * me.income * dt)
	let left = me.supply
	// Oldest first, so when power runs out it's the newest machines that stop
	for (const m of me.machines) {
		const def = MACHINES[m.type]
		chooseNext(me, m, left)
		const wants = wantsPower(me, m)
		m.powered = wants && def.power <= left
		me.usage += wants ? def.power : 0
		if (!m.powered) {
			m.waiting = 0
			continue
		}
		left -= def.power
		if (def.income) {
			earn(me, def.income * me.income * dt)
			continue
		}
		const {type} = m.queue[0]
		const vehicle = VEHICLES[type]
		if (!m.paid && me.materials < vehiclePrice(me, type) + reservedBefore(me, m)) {
			m.waiting ||= state.time
			continue
		}
		m.waiting = 0
		if (!m.paid) {
			me.materials -= vehiclePrice(me, type)
			m.paid = true
			if (m.queue[0].auto) {
				// Several kinds take turns
				repeat(me, type, true)
			}
		}
		m.work += progress(me, dt, vehicle.time)
		if (m.work >= 1) {
			me.ready.push({id: m.queue.shift().id, type, from: m.id})
			count(me.stats.built, type)
			m.paid = false
			m.work = 0
			if (!m.rally || !vehicle.weapon) {
				tell(state, player, {type: 'text', tone: 'good', text: `${vehicle.name} is ready to deploy`})
			}
		}
	}
}
