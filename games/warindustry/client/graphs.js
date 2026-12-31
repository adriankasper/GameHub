// Both players' numbers over the whole match, one small graph for each. Pointing at one shows that moment in all of them
import {GRAPHS} from '../data.js'

const WIDTH = 340
const HEIGHT = 92
// Room for the numbers at the left and the times below
const LEFT = 36
const BOTTOM = 16
const TOP = 6
const NAMES = Object.keys(GRAPHS)

const clock = time => `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`
const written = (name, value) => `${value.toLocaleString('en')}${GRAPHS[name].unit ?? ''}`

// The next round number, so the lines of the grid have simple values
function roundUp(value) {
	const size = 10 ** Math.floor(Math.log10(value))
	return [1, 2, 3, 4, 5, 6, 8, 10].map(n => n * size).find(n => n >= value - 1e-9)
}

const acrossOf = history => {
	const end = history.at(-1)[0] || 1
	return time => LEFT + time / end * (WIDTH - LEFT - 6)
}

function timeMarks(history) {
	const end = history.at(-1)[0]
	const step = [10, 30, 60, 120, 300, 600, 1200].find(s => end / s <= 5) ?? 3600
	return Array.from({length: Math.floor(end / step) + 1}, (_, i) => i * step)
}

function plot(history, name, mine) {
	const {title, about, most, least = 1, steps} = GRAPHS[name]
	const n = NAMES.indexOf(name)
	const across = acrossOf(history)
	const highest = Math.max(least, ...history.flatMap(([, a, b]) => [a[n], b[n]]))
	// Half a position doesn't exist, so the middle line has to be a whole one
	const top = most ?? (steps ? highest + highest % 2 : roundUp(highest))
	const up = value => HEIGHT - BOTTOM - value / top * (HEIGHT - BOTTOM - TOP)
	const line = side => history.map((row, i) => {
		const [x, y] = [across(row[0]).toFixed(1), up(row[1 + side][n]).toFixed(1)]
		// Positions change at once, not little by little
		return steps && i ? `H${x}V${y}` : `${i ? 'L' : 'M'}${x} ${y}`
	}).join('')
	return `<figure><figcaption title="${about}">${title}<span><i class="own"></i><b data-side="${mine}"></b><i class="foe"></i><b data-side="${1 - mine}"></b></span></figcaption>
		<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" data-graph="${name}" data-top="${top}">
			${[0, top / 2, top].map(value => `<path class="grid" d="M${LEFT} ${up(value)}H${WIDTH - 6}"/><text x="${LEFT - 5}" y="${up(value) + 3.5}" text-anchor="end">${written(name, value)}</text>`).join('')}
			${timeMarks(history).map(time => `<text x="${across(time)}" y="${HEIGHT - 3}" text-anchor="middle">${clock(time)}</text>`).join('')}
			<path class="foe" d="${line(1 - mine)}"/><path class="own" d="${line(mine)}"/>
			<path class="moment"/><circle class="foe" r="4"/><circle class="own" r="4"/>
		</svg></figure>`
}

// names: already safe to put on the page, own side first
export function graphs(history, [own, foe], mine) {
	return `<div class="wi-graphs"><p><span><i class="own"></i>${own}</span><span><i class="foe"></i>${foe}</span><time></time></p>
		<div>${NAMES.map(name => plot(history, name, mine)).join('')}</div></div>`
}

// Fills in the numbers. target: what the mouse is over, otherwise it is the end of the match
export function showMoment(box, history, mine, target = null, clientX = 0) {
	const svg = target?.closest?.('.wi-graphs svg')
	const across = acrossOf(history)
	let row = history.at(-1)
	if (svg) {
		const {left, width} = svg.getBoundingClientRect()
		const x = (clientX - left) / width * WIDTH
		row = history.reduce((a, b) => Math.abs(across(b[0]) - x) < Math.abs(across(a[0]) - x) ? b : a)
	}
	const x = across(row[0])
	box.querySelector('time').textContent = svg ? `At ${clock(row[0])}` : 'At the end'
	for (const graph of box.querySelectorAll('svg')) {
		const {graph: name, top} = graph.dataset
		const n = NAMES.indexOf(name)
		for (const value of graph.parentElement.querySelectorAll('b')) {
			value.textContent = written(name, row[1 + +value.dataset.side][n])
		}
		graph.classList.toggle('pointed', !!svg)
		graph.querySelector('.moment').setAttribute('d', `M${x} ${TOP}V${HEIGHT - BOTTOM}`)
		for (const [className, side] of [['own', mine], ['foe', 1 - mine]]) {
			const dot = graph.querySelector(`circle.${className}`)
			dot.setAttribute('cx', x)
			dot.setAttribute('cy', HEIGHT - BOTTOM - row[1 + side][n] / top * (HEIGHT - BOTTOM - TOP))
		}
	}
}
