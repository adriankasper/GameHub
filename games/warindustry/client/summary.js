// What both sides did in the match, shown when it is over
import {VEHICLES} from '../data.js'

const total = tally => Object.values(tally).reduce((sum, n) => sum + n, 0)
const ROWS = [
	['Materials earned', s => Math.round(s.earned)],
	['Vehicles built', s => total(s.built)],
	['Vehicles lost', s => total(s.lost)],
	['Enemy vehicles destroyed', s => s.destroyed],
	['Damage dealt', s => Math.round(s.damage)],
	['Forward positions built', s => s.positions],
	['Enemy positions destroyed', s => s.razed]
]

// left and right are the statistics of the two sides, names are already safe to show
export function summary([left, right], [leftName, rightName]) {
	const cell = (value, better) => `<td class="${better ? 'best' : ''}">${value.toLocaleString('en')}</td>`
	const rows = ROWS.map(([label, read]) => {
		const [a, b] = [read(left), read(right)]
		// Fewer losses are better, more of everything else
		const sign = label === 'Vehicles lost' ? -1 : 1
		return `<tr>${cell(a, a * sign > b * sign)}<th>${label}</th>${cell(b, b * sign > a * sign)}</tr>`
	})
	const kinds = Object.keys(VEHICLES).filter(type => left.built[type] || right.built[type] || left.lost[type] || right.lost[type])
	const made = (s, type) => `<td>${s.built[type] ?? 0}<small> / ${s.lost[type] ?? 0}</small></td>`
	const vehicles = kinds.map(type => `<tr>${made(left, type)}<th><i class="wi-icon small i-${type}"></i>${VEHICLES[type].name}</th>${made(right, type)}</tr>`)
	return `<table class="wi-summary">
		<thead><tr><td class="wi-me">${leftName}</td><th></th><td class="wi-foe">${rightName}</td></tr></thead>
		<tbody>${rows.join('')}</tbody>
		${kinds.length ? `<tbody><tr class="head"><td></td><th>Vehicles built<small> / lost</small></th><td></td></tr>${vehicles.join('')}</tbody>` : ''}
	</table>`
}
